// Smoke's GPU module: the fluid's textures (velocity, smoke and heat in one; the curl, the divergence and two of
// pressure), the solid grid made from the page, and the compute passes of smoke-step.wgsl, one step after another. The
// module is made when smoke is first chosen and destroyed when another effect is, and made again at a new grid size,
// when the smoke is lost. smoke.wgsl draws the fluid it holds, which is always in the first texture after a step.
import {
  JACOBI,
  MAX_GUSTS,
  MAX_STIR,
  SIM_BYTES,
  SMOKE_CELL,
  packSim,
  smokeGrid,
  type SmokePlan,
} from '../effects/smoke';
import { MAX_FUEL } from '../effects/boxes';
import smokeStepSource from '../effects/smoke-step.wgsl?raw';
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

const SLOT = 256;
const CHUNK = 64;

/** The fluid's textures, by index: the fluid, a scratch of the same, the curl, the divergence and two of pressure. */
const X = 0;
const Y = 1;
const CURL = 2;
const DIV = 3;
const P0 = 4;
const P1 = 5;

const PASSES = ['inject', 'curl', 'confine', 'div', 'jacobi', 'project', 'advect', 'shift_cells'] as const;
type Pass = (typeof PASSES)[number];

interface BuiltSmoke {
  stepLayout: GPUBindGroupLayout;
  pipelines: Record<Pass, GPUComputePipeline>;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }],
  }),
);

export const smokeKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const noSolid = await ensureSolid(env);
    if (noSolid) return { error: noSolid };
    const { module, error } = await env.compile(smokeStepSource);
    if (error) return { error: `smoke's step ${error}` };
    const { device } = env;
    const compute = GPUShaderStage.COMPUTE;
    const stepLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: compute,
          buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: SIM_BYTES },
        },
        { binding: 1, visibility: compute, texture: { sampleType: 'unfilterable-float' } },
        { binding: 2, visibility: compute, texture: { sampleType: 'unfilterable-float' } },
        { binding: 3, visibility: compute, texture: { sampleType: 'uint' } },
        { binding: 4, visibility: compute, storageTexture: { access: 'write-only', format: 'rgba32float' } },
        { binding: 5, visibility: compute, buffer: { type: 'uniform' } },
        { binding: 6, visibility: compute, buffer: { type: 'uniform' } },
        { binding: 7, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [stepLayout] });
    try {
      const made = await Promise.all(PASSES.map((p) => computePipeline(env, module, pipelineLayout, p)));
      const pipelines = Object.fromEntries(PASSES.map((p, i) => [p, made[i]])) as Record<Pass, GPUComputePipeline>;
      return { built: { stepLayout, pipelines } satisfies BuiltSmoke };
    } catch (e) {
      return { error: `smoke's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const { stepLayout, pipelines } = built as BuiltSmoke;
    const sim = device.createBuffer({ size: SLOT * CHUNK, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const fuel = device.createBuffer({ size: MAX_FUEL * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const stir = device.createBuffer({ size: MAX_STIR * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const gust = device.createBuffer({ size: MAX_GUSTS * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    let grid = { width: 0, height: 0 };
    let solid: Solid | undefined;
    let textures: GPUTexture[] = [];
    let views: GPUTextureView[] = [];
    let groups = new Map<string, GPUBindGroup>();
    let draw: GPUBindGroup | undefined;

    function release(): void {
      for (const t of textures) t.destroy();
      solid?.destroy();
      textures = [];
      views = [];
      solid = undefined;
      groups = new Map();
    }

    function build(width: number, height: number): void {
      release();
      grid = { width, height };
      solid = createSolid(device, env.solid, SMOKE_CELL, width, height);
      textures = Array.from({ length: 6 }, () =>
        device.createTexture({
          size: { width, height },
          format: 'rgba32float',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        }),
      );
      views = textures.map((t) => t.createView());
      draw = device.createBindGroup({ layout: layout(device), entries: [{ binding: 0, resource: views[X] }] });
    }

    /** The bind group that reads textures a and b and writes o. */
    function group(a: number, b: number, o: number): GPUBindGroup {
      const key = `${a}-${b}-${o}`;
      let g = groups.get(key);
      if (!g && solid) {
        g = device.createBindGroup({
          layout: stepLayout,
          entries: [
            { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
            { binding: 1, resource: views[a] },
            { binding: 2, resource: views[b] },
            { binding: 3, resource: solid.view },
            { binding: 4, resource: views[o] },
            { binding: 5, resource: { buffer: fuel } },
            { binding: 6, resource: { buffer: stir } },
            { binding: 7, resource: { buffer: gust } },
          ],
        });
        groups.set(key, g);
      }
      if (!g) throw new Error('smoke has no grid to bind');
      return g;
    }

    function runPlan(plan: SmokePlan): void {
      const moves = plan.shift.x !== 0 || plan.shift.y !== 0;
      if (plan.steps === 0 && !moves) return;
      const cx = Math.ceil(grid.width / 8);
      const cy = Math.ceil(grid.height / 8);
      const inputs = (buffer: GPUBuffer, rows: number, fill: (f: Float32Array, i: number) => void, count: number) => {
        const data = new Float32Array(rows * 4);
        for (let i = 0; i < Math.min(count, rows); i++) fill(data, i);
        device.queue.writeBuffer(buffer, 0, data);
      };
      inputs(
        fuel,
        MAX_FUEL,
        (f, i) => f.set([plan.fuel[i].x1, plan.fuel[i].y1, plan.fuel[i].x2, plan.fuel[i].y2], i * 4),
        plan.fuel.length,
      );
      inputs(
        stir,
        MAX_STIR,
        (f, i) => f.set([plan.stir[i].x, plan.stir[i].y, plan.stir[i].vx, plan.stir[i].vy], i * 4),
        plan.stir.length,
      );
      inputs(
        gust,
        MAX_GUSTS,
        (f, i) => f.set([plan.gusts[i].x, plan.gusts[i].y, plan.gusts[i].power, 0], i * 4),
        plan.gusts.length,
      );

      const base = {
        width: grid.width,
        height: grid.height,
        fuels: plan.fuel.length,
        power: plan.power,
        rise: plan.rise,
        held: plan.held,
      };
      if (moves) {
        const data = new ArrayBuffer(2 * SLOT);
        const view = new DataView(data);
        packSim(view, 0, { ...base, step: 0, shift: plan.shift, stirs: 0, gusts: 0 });
        packSim(view, SLOT, { ...base, step: 0, shift: { x: 0, y: 0 }, stirs: 0, gusts: 0 });
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(pipelines.shift_cells);
        pass.setBindGroup(0, group(X, X, Y), [0]);
        pass.dispatchWorkgroups(cx, cy);
        pass.setBindGroup(0, group(Y, Y, X), [SLOT]);
        pass.dispatchWorkgroups(cx, cy);
        pass.end();
        device.queue.submit([encoder.finish()]);
      }

      for (let start = 0; start < plan.steps; start += CHUNK) {
        const n = Math.min(CHUNK, plan.steps - start);
        const data = new ArrayBuffer(n * SLOT);
        const view = new DataView(data);
        for (let j = 0; j < n; j++) {
          const first = start + j === 0;
          packSim(view, j * SLOT, {
            ...base,
            step: plan.first + start + j,
            shift: { x: 0, y: 0 },
            // What the pointer did is put in by the first step of the frame.
            stirs: first ? Math.min(plan.stir.length, MAX_STIR) : 0,
            gusts: first ? Math.min(plan.gusts.length, MAX_GUSTS) : 0,
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        const go = (name: Pass, a: number, b: number, o: number, offset: number) => {
          pass.setPipeline(pipelines[name]);
          pass.setBindGroup(0, group(a, b, o), [offset]);
          pass.dispatchWorkgroups(cx, cy);
        };
        for (let j = 0; j < n; j++) {
          const at = j * SLOT;
          go('inject', X, X, Y, at);
          go('curl', Y, Y, CURL, at);
          go('confine', Y, CURL, X, at);
          go('div', X, X, DIV, at);
          for (let i = 0; i < JACOBI; i++) go('jacobi', i % 2 === 0 ? P0 : P1, DIV, i % 2 === 0 ? P1 : P0, at);
          go('project', X, P0, Y, at);
          go('advect', Y, Y, X, at);
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
    }

    return {
      bind(pass) {
        if (draw) pass.setBindGroup(2, draw);
      },

      fit(view: ViewSize) {
        const g = smokeGrid(view.cssWidth, view.cssHeight, env.maxSide);
        if (g.width !== grid.width || g.height !== grid.height) build(g.width, g.height);
      },

      derive(encoder, pageGroup) {
        solid?.derive(encoder, pageGroup);
      },

      run(plan) {
        if (plan.kind === 'smoke' && solid) runPlan(plan);
      },

      /** `{ box }` in CSS pixels of the view: the smoke's density over it, read back from the GPU. */
      async read(request) {
        const box = (request as { box?: { x: number; y: number; width: number; height: number } } | null)?.box;
        if (!box || textures.length === 0) return null;
        const { width, height } = grid;
        const bytesPerRow = Math.ceil((width * 16) / 256) * 256;
        const buffer = device.createBuffer({
          size: bytesPerRow * height,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture: textures[X] }, { buffer, bytesPerRow }, { width, height });
        device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const data = new Float32Array(buffer.getMappedRange().slice(0));
        buffer.destroy();
        const x0 = Math.max(0, Math.floor(box.x / SMOKE_CELL));
        const x1 = Math.min(width, Math.ceil((box.x + box.width) / SMOKE_CELL));
        const y0 = Math.max(0, Math.floor(box.y / SMOKE_CELL));
        const y1 = Math.min(height, Math.ceil((box.y + box.height) / SMOKE_CELL));
        let sum = 0;
        let max = 0;
        let cells = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const d = data[y * (bytesPerRow / 4) + x * 4 + 2];
            sum += d;
            max = Math.max(max, d);
            cells++;
          }
        }
        return { sum, max, cells, mean: cells === 0 ? 0 : sum / cells };
      },

      destroy() {
        release();
        sim.destroy();
        fuel.destroy();
        stir.destroy();
        gust.destroy();
      },
    };
  },
};
