// Ink bleed's GPU module: two of each field (the ink, the paper) to step from one into the other, a scratch the bleed
// passes write their unused paper to, the source made from the page on each upload (ink-source.wgsl), and the compute
// passes of ink-step.wgsl. The module is made when Ink bleed is chosen and destroyed when another effect is, and made
// again at a new grid size, when the ink is lost, as the other simulations' state is. ink.wgsl draws whichever pair holds
// the state after the last step.
import { INK_CELL, INK_STEP, MAX_WETS, SIM_BYTES, SUBSTEPS, inkGrid, packSim, type InkPlan } from '../effects/ink';
import inkSourceSource from '../effects/ink-source.wgsl?raw';
import inkStepSource from '../effects/ink-step.wgsl?raw';
import { withCommon } from '../effects/sources';
import { cached, computePipeline, type Built, type SimEnv, type SimGpu, type SimKit, type ViewSize } from './sim-gpu';

const SLOT = 256;
const CHUNK = 64;
const FORMAT: GPUTextureFormat = 'rgba32float';

const PASSES = ['wet_paper', 'bleed', 'shift_cells'] as const;
type Pass = (typeof PASSES)[number];

interface BuiltInk {
  stepLayout: GPUBindGroupLayout;
  pipelines: Record<Pass, GPUComputePipeline>;
  source: GPUComputePipeline;
  sourceOut: GPUBindGroupLayout;
  empty: GPUBindGroup;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } },
    ],
  }),
);

/** What a test is told of the ink over a box of the view: the amount, and how much is in solid cells anywhere. */
export interface InkReport {
  sum: number;
  max: number;
  cells: number;
  mean: number;
  /** The ink in solid cells, over the whole view: the rules keep it at 0. */
  inSolid: number;
  /** The wetness over the box, summed. */
  wet: number;
}

export const inkKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const stepped = await env.compile(inkStepSource);
    if (stepped.error) return { error: `ink's step ${stepped.error}` };
    const sourced = await env.compile(withCommon(inkSourceSource));
    if (sourced.error) return { error: `ink's source ${sourced.error}` };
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
        { binding: 3, visibility: compute, texture: { sampleType: 'unfilterable-float' } },
        { binding: 4, visibility: compute, storageTexture: { access: 'write-only', format: FORMAT } },
        { binding: 5, visibility: compute, storageTexture: { access: 'write-only', format: FORMAT } },
        { binding: 6, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    const emptyLayout = device.createBindGroupLayout({ entries: [] });
    const sourceOut = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: compute, storageTexture: { access: 'write-only', format: FORMAT } },
        { binding: 1, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    try {
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [stepLayout] });
      const made = await Promise.all(PASSES.map((p) => computePipeline(env, stepped.module, pipelineLayout, p)));
      const source = await computePipeline(
        env,
        sourced.module,
        device.createPipelineLayout({ bindGroupLayouts: [env.pageLayout, emptyLayout, sourceOut] }),
        'source_cells',
      );
      const pipelines = Object.fromEntries(PASSES.map((p, i) => [p, made[i]])) as Record<Pass, GPUComputePipeline>;
      return {
        built: {
          stepLayout,
          pipelines,
          source,
          sourceOut,
          empty: device.createBindGroup({ layout: emptyLayout, entries: [] }),
        } satisfies BuiltInk,
      };
    } catch (e) {
      return { error: `ink's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const { stepLayout, pipelines, source: sourcePipeline, sourceOut, empty } = built as BuiltInk;
    const sim = device.createBuffer({ size: SLOT * CHUNK, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const wets = device.createBuffer({ size: MAX_WETS * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const cellsBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    let grid = { width: 0, height: 0 };
    /** The ink twice, the paper twice, the scratch, the source. */
    let textures: GPUTexture[] = [];
    let views: GPUTextureView[] = [];
    let groups = new Map<string, GPUBindGroup>();
    let draws: GPUBindGroup[] = [];
    let sourceGroup: GPUBindGroup | undefined;
    /** Which pair (0 or 1) holds the state. */
    let cur = 0;
    const INK = [0, 1];
    const PAPER = [2, 3];
    const SCRATCH = 4;
    const SOURCE = 5;

    function release(): void {
      for (const t of textures) t.destroy();
      textures = [];
      views = [];
      groups = new Map();
      draws = [];
      sourceGroup = undefined;
    }

    function build(width: number, height: number): void {
      release();
      grid = { width, height };
      cur = 0;
      textures = Array.from({ length: 6 }, () =>
        device.createTexture({
          size: { width, height },
          format: FORMAT,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
        }),
      );
      views = textures.map((t) => t.createView());
      draws = [0, 1].map((k) =>
        device.createBindGroup({
          layout: layout(device),
          entries: [
            { binding: 0, resource: views[INK[k]] },
            { binding: 1, resource: views[PAPER[k]] },
          ],
        }),
      );
      const data = new ArrayBuffer(16);
      new Float32Array(data, 0, 1)[0] = INK_CELL;
      new Uint32Array(data, 8, 2).set([width, height]);
      device.queue.writeBuffer(cellsBuffer, 0, data);
      sourceGroup = device.createBindGroup({
        layout: sourceOut,
        entries: [
          { binding: 0, resource: views[SOURCE] },
          { binding: 1, resource: { buffer: cellsBuffer } },
        ],
      });
    }

    function group(inkIn: number, paperIn: number, inkOut: number, paperOut: number): GPUBindGroup {
      const key = `${inkIn}-${paperIn}-${inkOut}-${paperOut}`;
      let g = groups.get(key);
      if (!g) {
        g = device.createBindGroup({
          layout: stepLayout,
          entries: [
            { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
            { binding: 1, resource: views[inkIn] },
            { binding: 2, resource: views[paperIn] },
            { binding: 3, resource: views[SOURCE] },
            { binding: 4, resource: views[inkOut] },
            { binding: 5, resource: views[paperOut] },
            { binding: 6, resource: { buffer: wets } },
          ],
        });
        groups.set(key, g);
      }
      return g;
    }

    function runPlan(plan: InkPlan): void {
      const moves = plan.shift.x !== 0 || plan.shift.y !== 0;
      if (plan.steps === 0 && !moves) return;
      const cx = Math.ceil(grid.width / 8);
      const cy = Math.ceil(grid.height / 8);
      const wetData = new Float32Array(MAX_WETS * 4);
      plan.wets.slice(0, MAX_WETS).forEach((w, i) => wetData.set([w.x, w.y, w.r, 0], i * 4));
      device.queue.writeBuffer(wets, 0, wetData);
      const base = {
        width: grid.width,
        height: grid.height,
        origin: plan.origin,
        spread: plan.spread,
        dries: plan.dries,
        fades: plan.fades,
      };

      if (moves) {
        const data = new ArrayBuffer(SLOT);
        packSim(new DataView(data), 0, { ...base, shift: plan.shift, wets: 0, time: plan.now });
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        const other = 1 - cur;
        pass.setPipeline(pipelines.shift_cells);
        pass.setBindGroup(0, group(INK[cur], PAPER[cur], INK[other], PAPER[other]), [0]);
        pass.dispatchWorkgroups(cx, cy);
        pass.end();
        device.queue.submit([encoder.finish()]);
        cur = other;
      }

      for (let start = 0; start < plan.steps; start += CHUNK) {
        const n = Math.min(CHUNK, plan.steps - start);
        const data = new ArrayBuffer(n * SLOT);
        const view = new DataView(data);
        for (let j = 0; j < n; j++) {
          const k = start + j;
          packSim(view, j * SLOT, {
            ...base,
            shift: { x: 0, y: 0 },
            // What the brush did is laid down by the first step of the frame.
            wets: k === 0 ? Math.min(plan.wets.length, MAX_WETS) : 0,
            time: plan.now - (plan.steps - 1 - k) * INK_STEP,
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        for (let j = 0; j < n; j++) {
          const at = j * SLOT;
          const other = 1 - cur;
          pass.setPipeline(pipelines.wet_paper);
          pass.setBindGroup(0, group(INK[cur], PAPER[cur], INK[other], PAPER[other]), [at]);
          pass.dispatchWorkgroups(cx, cy);
          // The paper is now in `other`; the ink goes back and forth between the two, ending in `other`.
          pass.setPipeline(pipelines.bleed);
          for (let s = 0; s < SUBSTEPS; s++) {
            const from = s % 2 === 0 ? other : cur;
            pass.setBindGroup(0, group(INK[from], PAPER[other], INK[1 - from], SCRATCH), [at]);
            pass.dispatchWorkgroups(cx, cy);
          }
          cur = other;
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
    }

    async function readTexture(index: number): Promise<{ data: Float32Array; stride: number }> {
      const { width, height } = grid;
      const bytesPerRow = Math.ceil((width * 16) / 256) * 256;
      const buffer = device.createBuffer({
        size: bytesPerRow * height,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture: textures[index] }, { buffer, bytesPerRow }, { width, height });
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const data = new Float32Array(buffer.getMappedRange().slice(0));
      buffer.destroy();
      return { data, stride: bytesPerRow / 4 };
    }

    return {
      bind(pass) {
        // Before the first fit there is no grid and no group to bind.
        if (draws.length > 0) pass.setBindGroup(2, draws[cur]);
      },

      fit(view: ViewSize) {
        const g = inkGrid(view.cssWidth, view.cssHeight, env.maxSide);
        if (g.width !== grid.width || g.height !== grid.height) build(g.width, g.height);
      },

      derive(encoder, pageGroup) {
        if (!sourceGroup) return;
        const pass = encoder.beginComputePass();
        pass.setPipeline(sourcePipeline);
        pass.setBindGroup(0, pageGroup);
        pass.setBindGroup(1, empty);
        pass.setBindGroup(2, sourceGroup);
        pass.dispatchWorkgroups(Math.ceil(grid.width / 8), Math.ceil(grid.height / 8));
        pass.end();
      },

      run(plan) {
        if (plan.kind === 'ink' && textures.length > 0) runPlan(plan);
      },

      /** `{ ink: box }` in CSS pixels of the view: the ink over it, and the ink in solid cells over the whole view. */
      async read(request) {
        const box = (request as { ink?: { x: number; y: number; width: number; height: number } } | null)?.ink;
        if (!box || textures.length === 0) return null;
        const ink = await readTexture(INK[cur]);
        const paper = await readTexture(PAPER[cur]);
        const source = await readTexture(SOURCE);
        const { width, height } = grid;
        let inSolid = 0;
        for (let y = 0; y < height; y++)
          for (let x = 0; x < width; x++) {
            const i = y * source.stride + x * 4;
            if (source.data[i + 3] > 0.5) inSolid += ink.data[i + 3];
          }
        const x0 = Math.max(0, Math.floor(box.x / INK_CELL));
        const x1 = Math.min(width, Math.ceil((box.x + box.width) / INK_CELL));
        const y0 = Math.max(0, Math.floor(box.y / INK_CELL));
        const y1 = Math.min(height, Math.ceil((box.y + box.height) / INK_CELL));
        let sum = 0;
        let max = 0;
        let wet = 0;
        let cells = 0;
        for (let y = y0; y < y1; y++)
          for (let x = x0; x < x1; x++) {
            const i = y * ink.stride + x * 4;
            sum += ink.data[i + 3];
            max = Math.max(max, ink.data[i + 3]);
            wet += paper.data[i];
            cells++;
          }
        const report: InkReport = { sum, max, cells, mean: cells === 0 ? 0 : sum / cells, inSolid, wet };
        return report;
      },

      destroy() {
        release();
        sim.destroy();
        wets.destroy();
        cellsBuffer.destroy();
      },
    };
  },
};
