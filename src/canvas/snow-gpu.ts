// Snow's GPU module: two state textures used in turn (a cell is a u32: 0 for none, else 1 plus the steps the flake has
// lain still), the solid grid made from the page, and the compute passes that move the snow with the page and step it
// (snow-step.wgsl). The module is made when snow is first chosen and destroyed when another effect is, and made again
// at a new grid size; the snow is lost then. snow.wgsl draws the state it holds.
import { MAX_BRUSH, SIM_BYTES, SNOW_CELL, packSim, snowGrid, type SnowPlan } from '../effects/snow';
import { snowStepSource } from '../effects/sources';
import {
  cached,
  computePipeline,
  createSolid,
  type Built,
  type SimEnv,
  type SimGpu,
  type SimKit,
  type Solid,
  type ViewSize,
} from './sim-gpu';

/** Slot size of the per-step uniform: the least a dynamic offset may be. */
const SLOT = 256;
/** Steps (and shifts) encoded and submitted together. */
const CHUNK = 128;
/** A flake that has lain still this many steps (half a second) counts as settled. */
const SETTLED = 30;

interface Built_ {
  stepLayout: GPUBindGroupLayout;
  margolus: GPUComputePipeline;
  shift: GPUComputePipeline;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'uint' } }],
  }),
);

export const snowKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const { module, error } = await env.compile(snowStepSource);
    if (error) return { error: `snow's step ${error}` };
    const { device } = env;
    const stepLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: SIM_BYTES },
        },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'uint' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'r32uint' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'uint' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [stepLayout] });
    try {
      const [margolus, shift] = await Promise.all([
        computePipeline(env, module, pipelineLayout, 'margolus'),
        computePipeline(env, module, pipelineLayout, 'shift_cells'),
      ]);
      return { built: { stepLayout, margolus, shift } satisfies Built_ };
    } catch (e) {
      return { error: `snow's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const { stepLayout, margolus, shift } = built as Built_;
    const sim = device.createBuffer({ size: SLOT * CHUNK, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const brush = device.createBuffer({
      size: MAX_BRUSH * 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    let grid = { width: 0, height: 0 };
    let solid: Solid | undefined;
    let states: GPUTexture[] = [];
    // `steps[i]` reads state i and writes the other; `draws[i]` is what the draw reads when state i is the current one.
    let steps: GPUBindGroup[] = [];
    let draws: GPUBindGroup[] = [];
    let current = 0;

    function release(): void {
      for (const t of states) t.destroy();
      solid?.destroy();
      states = [];
      solid = undefined;
    }

    function build(width: number, height: number): void {
      release();
      grid = { width, height };
      solid = createSolid(device, env.solid, 'snow', SNOW_CELL, width, height);
      states = [0, 1].map(() =>
        device.createTexture({
          size: { width, height },
          format: 'r32uint',
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        }),
      );
      const views = states.map((t) => t.createView());
      steps = [0, 1].map((i) =>
        device.createBindGroup({
          layout: stepLayout,
          entries: [
            { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
            { binding: 1, resource: views[i] },
            { binding: 2, resource: views[1 - i] },
            { binding: 3, resource: solid!.view },
            { binding: 4, resource: { buffer: brush } },
          ],
        }),
      );
      draws = [0, 1].map((i) =>
        device.createBindGroup({ layout: layout(device), entries: [{ binding: 0, resource: views[i] }] }),
      );
      current = 0;
    }

    return {
      bind(pass) {
        pass.setBindGroup(2, draws[current]);
      },

      fit(view: ViewSize) {
        const g = snowGrid(view.cssWidth, view.cssHeight, env.maxSide);
        if (g.width !== grid.width || g.height !== grid.height) build(g.width, g.height);
      },

      derive(encoder, pageGroup) {
        solid?.derive(encoder, pageGroup);
      },

      run(plan, pageGroup) {
        void pageGroup;
        if (plan.kind !== 'snow' || !solid) return;
        runPlan(plan);
      },

      /** `{ rects }` in view pixels: for each, the flakes that have lain still for half a second, the most of them stacked in one column, and all the flakes. */
      async read(request) {
        const asked = (request as { rects?: { x: number; y: number; width: number; height: number }[] } | null)?.rects;
        if (!asked || states.length === 0) return null;
        const { width, height } = grid;
        const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
        const buffer = device.createBuffer({
          size: bytesPerRow * height,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture: states[current] }, { buffer, bytesPerRow }, { width, height });
        device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const data = new Uint32Array(buffer.getMappedRange().slice(0));
        buffer.destroy();
        const stride = bytesPerRow / 4;
        const at = (x: number, y: number) => data[y * stride + x];
        let total = 0;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y) !== 0) total++;
        const deepest: number[] = [];
        const settled = asked.map((r) => {
          let n = 0;
          let deep = 0;
          const x1 = Math.min(width, Math.ceil((r.x + r.width) / SNOW_CELL));
          const y1 = Math.min(height, Math.ceil((r.y + r.height) / SNOW_CELL));
          const y0 = Math.max(0, Math.floor(r.y / SNOW_CELL));
          for (let x = Math.max(0, Math.floor(r.x / SNOW_CELL)); x < x1; x++) {
            let run = 0;
            for (let y = y0; y < y1; y++) {
              if (at(x, y) >= SETTLED) {
                n++;
                deep = Math.max(deep, ++run);
              } else run = 0;
            }
          }
          deepest.push(deep);
          return n;
        });
        return { settled, deepest, total };
      },

      destroy() {
        release();
        sim.destroy();
        brush.destroy();
      },
    };

    function runPlan(plan: SnowPlan): void {
      const moves = plan.shift.x !== 0 || plan.shift.y !== 0;
      const items = plan.steps + (moves ? 1 : 0);
      if (items === 0) return;
      const points = new Float32Array(MAX_BRUSH * 4);
      plan.brush.slice(-MAX_BRUSH).forEach((p, i) => {
        points[i * 4] = p.x;
        points[i * 4 + 1] = p.y;
      });
      device.queue.writeBuffer(brush, 0, points);
      const blocks = Math.ceil((Math.floor(grid.width / 2) + 1) / 8);
      const blocksY = Math.ceil((Math.floor(grid.height / 2) + 1) / 8);
      const cellsX = Math.ceil(grid.width / 8);
      const cellsY = Math.ceil(grid.height / 8);

      for (let start = 0; start < items; start += CHUNK) {
        const n = Math.min(CHUNK, items - start);
        const data = new ArrayBuffer(n * SLOT);
        const view = new DataView(data);
        for (let j = 0; j < n; j++) {
          const at = start + j;
          const isShift = moves && at === 0;
          const stepNo = plan.first + at - (moves ? 1 : 0);
          packSim(view, j * SLOT, {
            width: grid.width,
            height: grid.height,
            step: isShift ? 0 : stepNo,
            shift: isShift ? plan.shift : { x: 0, y: 0 },
            // The brush is applied by the first step this frame takes.
            brushes: !isShift && at === (moves ? 1 : 0) ? Math.min(plan.brush.length, MAX_BRUSH) : 0,
            radius: plan.radius,
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        for (let j = 0; j < n; j++) {
          const at = start + j;
          const isShift = moves && at === 0;
          pass.setPipeline(isShift ? shift : margolus);
          pass.setBindGroup(0, steps[current], [j * SLOT]);
          if (isShift) pass.dispatchWorkgroups(cellsX, cellsY);
          else pass.dispatchWorkgroups(blocks, blocksY);
          current = 1 - current;
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
    }
  },
};
