// Water's GPU module: the fixed pool of particles in one storage buffer, the counts and the density grid, the solid grid
// made from the page (the mask), and the compute passes of water-step.wgsl (splat, smooth, update, then the page's
// move, and the census a test asks for). The module is made when water is first chosen and destroyed when another
// effect is, and made again at a new grid size, when the water is lost and the pool is poured again from the start.
// water.wgsl draws the density grid it holds. The passes are Aquaclysm's, cut down: see water-step.wgsl.
import {
  GRAVITY,
  VISCOSITY,
  CELL,
  CENSUS_RECTS,
  REST,
  SIM_BYTES,
  SUBSTEPS,
  initialParticles,
  packSim,
  poolFor,
  waterGrid,
  type Census,
  type WaterPlan,
} from '../effects/water';
import waterStepSource from '../effects/water-step.wgsl?raw';
import {
  cached,
  computePipeline,
  createSolid,
  ensureSolid,
  type Built,
  type SimEnv,
  type SimGpu,
  type SimKit,
  type Solid,
  type ViewSize,
} from './sim-gpu';

/** The Flow and Thickness settings as the Sim struct holds them. */
const lookOf = (plan: WaterPlan) => ({ gravity: GRAVITY * plan.flow, visc: plan.thickness });

const SLOT = 256;
/** Steps encoded and submitted together: this many times the substeps is the slots a chunk uses. */
const CHUNK_STEPS = 20;
const PASSES = ['splat', 'blur', 'update', 'shift_particles', 'census'] as const;
type Pass = (typeof PASSES)[number];

interface BuiltWater {
  stepLayout: GPUBindGroupLayout;
  pipelines: Record<Pass, GPUComputePipeline>;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
    ],
  }),
);

export const waterKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const noSolid = await ensureSolid(env);
    if (noSolid) return { error: noSolid };
    const { module, error } = await env.compile(waterStepSource);
    if (error) return { error: `water's step ${error}` };
    const { device } = env;
    const compute = GPUShaderStage.COMPUTE;
    const stepLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: compute,
          buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: SIM_BYTES },
        },
        { binding: 1, visibility: compute, buffer: { type: 'storage' } },
        { binding: 2, visibility: compute, buffer: { type: 'storage' } },
        { binding: 3, visibility: compute, buffer: { type: 'storage' } },
        { binding: 4, visibility: compute, texture: { sampleType: 'uint' } },
        { binding: 5, visibility: compute, buffer: { type: 'uniform' } },
        { binding: 6, visibility: compute, buffer: { type: 'storage' } },
        { binding: 7, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [stepLayout] });
    try {
      const made = await Promise.all(PASSES.map((p) => computePipeline(env, module, pipelineLayout, p)));
      const pipelines = Object.fromEntries(PASSES.map((p, i) => [p, made[i]])) as Record<Pass, GPUComputePipeline>;
      return { built: { stepLayout, pipelines } satisfies BuiltWater };
    } catch (e) {
      return { error: `water's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const { stepLayout, pipelines } = built as BuiltWater;
    const sim = device.createBuffer({
      size: SLOT * CHUNK_STEPS * SUBSTEPS,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const inlets = device.createBuffer({ size: 6 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const rects = device.createBuffer({
      size: CENSUS_RECTS * 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const tally = device.createBuffer({
      size: 64,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    const view = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // The pool is made with the grid, for the view's area: a new view size is a new pool, poured again from the start.
    let parts: GPUBuffer | undefined;
    let count = 0;

    let grid = { width: 0, height: 0 };
    let solid: Solid | undefined;
    let acc: GPUBuffer | undefined;
    let density: GPUBuffer | undefined;
    let step: GPUBindGroup | undefined;
    let draw: GPUBindGroup | undefined;
    let pourFrame = 0;

    function release(): void {
      solid?.destroy();
      acc?.destroy();
      density?.destroy();
      parts?.destroy();
      solid = acc = density = parts = undefined;
      step = draw = undefined;
    }

    function build(width: number, height: number, pool: number): void {
      release();
      grid = { width, height };
      count = pool;
      parts = device.createBuffer({
        size: pool * 24,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      });
      device.queue.writeBuffer(parts, 0, initialParticles(pool));
      solid = createSolid(device, env.solid, CELL, width, height);
      acc = device.createBuffer({
        size: width * height * 3 * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      density = device.createBuffer({ size: width * height * 16, usage: GPUBufferUsage.STORAGE });
      const data = new ArrayBuffer(16);
      new Uint32Array(data, 0, 2).set([width, height]);
      new Float32Array(data, 8, 1)[0] = REST;
      device.queue.writeBuffer(view, 0, data);
      step = device.createBindGroup({
        layout: stepLayout,
        entries: [
          { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
          { binding: 1, resource: { buffer: parts } },
          { binding: 2, resource: { buffer: acc } },
          { binding: 3, resource: { buffer: density } },
          { binding: 4, resource: solid.view },
          { binding: 5, resource: { buffer: inlets } },
          { binding: 6, resource: { buffer: tally } },
          { binding: 7, resource: { buffer: rects } },
        ],
      });
      draw = device.createBindGroup({
        layout: layout(device),
        entries: [
          { binding: 0, resource: { buffer: density } },
          { binding: 1, resource: { buffer: view } },
        ],
      });
    }

    function runPlan(plan: WaterPlan): void {
      if (!step || !acc) return;
      const moves = plan.shift.x !== 0 || plan.shift.y !== 0;
      if (plan.steps === 0 && !moves) return;
      const groupsOf = Math.ceil(count / 64);
      const cellsX = Math.ceil(grid.width / 8);
      const cellsY = Math.ceil(grid.height / 8);
      const pouring = plan.pour !== null;

      const inletData = new Float32Array(6 * 4);
      plan.streams.slice(0, 2).forEach((s, i) => {
        inletData.set([s.x, s.y, s.width, s.height], i * 8);
        inletData.set([s.vx, s.vy, 0, 0], i * 8 + 4);
      });
      if (plan.pour) {
        inletData.set([plan.pour.x - 4, plan.pour.y - 4, 8, 8], 16);
        inletData.set([0, 70, 0, 0], 20);
      }
      device.queue.writeBuffer(inlets, 0, inletData);

      if (moves) {
        const data = new ArrayBuffer(SLOT);
        packSim(new DataView(data), 0, {
          width: grid.width,
          height: grid.height,
          count,
          frame: 0,
          shift: plan.shift,
          pour: pouring,
          ...lookOf(plan),
        });
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipelines.shift_particles);
        pass.setBindGroup(0, step, [0]);
        pass.dispatchWorkgroups(groupsOf);
        pass.end();
        device.queue.submit([encoder.finish()]);
      }

      for (let start = 0; start < plan.steps; start += CHUNK_STEPS) {
        const n = Math.min(CHUNK_STEPS, plan.steps - start);
        const data = new ArrayBuffer(n * SUBSTEPS * SLOT);
        const dv = new DataView(data);
        for (let s = 0; s < n * SUBSTEPS; s++) {
          packSim(dv, s * SLOT, {
            width: grid.width,
            height: grid.height,
            count,
            frame: (plan.first + start) * SUBSTEPS + s,
            shift: { x: 0, y: 0 },
            pour: pouring,
            ...lookOf(plan),
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        for (let s = 0; s < n * SUBSTEPS; s++) {
          encoder.clearBuffer(acc);
          const pass = encoder.beginComputePass();
          pass.setBindGroup(0, step, [s * SLOT]);
          pass.setPipeline(pipelines.splat);
          pass.dispatchWorkgroups(groupsOf);
          pass.setPipeline(pipelines.blur);
          pass.dispatchWorkgroups(cellsX, cellsY);
          pass.setPipeline(pipelines.update);
          pass.dispatchWorkgroups(groupsOf);
          pass.end();
        }
        device.queue.submit([encoder.finish()]);
      }
      pourFrame += plan.steps;
    }

    return {
      bind(pass) {
        if (draw) pass.setBindGroup(2, draw);
      },

      fit(v: ViewSize) {
        const g = waterGrid(v.cssWidth, v.cssHeight, env.maxSide);
        const pool = poolFor(v.cssWidth, v.cssHeight, v.amount);
        if (g.width !== grid.width || g.height !== grid.height || pool !== count) build(g.width, g.height, pool);
      },

      derive(encoder, pageGroup) {
        solid?.derive(encoder, pageGroup);
      },

      run(plan) {
        if (plan.kind === 'water') runPlan(plan);
      },

      /** `{ rects }` in view pixels: the pool counted on the GPU, and the particles in each rectangle. */
      async read(request) {
        const asked = (request as { rects?: { x: number; y: number; width: number; height: number }[] } | null)?.rects;
        if (!asked || !step) return null;
        const data = new ArrayBuffer(SLOT);
        packSim(new DataView(data), 0, {
          width: grid.width,
          height: grid.height,
          count,
          frame: pourFrame,
          shift: { x: 0, y: 0 },
          pour: false,
          gravity: GRAVITY,
          visc: VISCOSITY,
        });
        device.queue.writeBuffer(sim, 0, data);
        const boxes = new Float32Array(CENSUS_RECTS * 4);
        asked.slice(0, CENSUS_RECTS).forEach((r, i) => boxes.set([r.x, r.y, r.width, r.height], i * 4));
        device.queue.writeBuffer(rects, 0, boxes);
        device.queue.writeBuffer(tally, 0, new Uint32Array(16));
        const out = device.createBuffer({ size: 64, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipelines.census);
        pass.setBindGroup(0, step, [0]);
        pass.dispatchWorkgroups(Math.ceil(count / 64));
        pass.end();
        encoder.copyBufferToBuffer(tally, 0, out, 0, 64);
        device.queue.submit([encoder.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const t = new Uint32Array(out.getMappedRange().slice(0));
        out.destroy();
        const census: Census = {
          total: t[0],
          live: t[1],
          waiting: t[2],
          inSolid: t[3],
          rects: asked.slice(0, CENSUS_RECTS).map((_, i) => ({ count: t[4 + i * 2], slow: t[5 + i * 2] })),
        };
        return census;
      },

      destroy() {
        release();
        for (const b of [sim, inlets, rects, tally, view]) b.destroy();
      },
    };
  },
};
