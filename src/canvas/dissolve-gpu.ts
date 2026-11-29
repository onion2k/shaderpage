// Dissolve's GPU module: the grains in one storage buffer (a record a cell of the view, as a ring by page row), the
// claims in another (one a cell), the source made from the page on each upload (dissolve-source.wgsl), the compute
// passes of dissolve-step.wgsl, and the layer the loose grains are drawn into (dissolve-grains.wgsl) for dissolve.wgsl to
// lay over the page. Made when Dissolve is chosen, destroyed when another effect is, and made again at a new view size,
// when every grain is home again.
import {
  dissolveGrid,
  GRAIN_BYTES,
  GRAIN_OFFSETS,
  HOME,
  LOOSE,
  MAX_BREAKS,
  MAX_BURSTS,
  packSim,
  RESTING,
  RETURNING,
  ringRow,
  SIM_BYTES,
  type DissolveGrid,
  type DissolvePlan,
} from '../effects/dissolve';
import dissolveGrainsSource from '../effects/dissolve-grains.wgsl?raw';
import dissolveSourceSource from '../effects/dissolve-source.wgsl?raw';
import dissolveStepSource from '../effects/dissolve-step.wgsl?raw';
import { withCommon } from '../effects/sources';
import { cached, computePipeline, type Built, type SimEnv, type SimGpu, type SimKit, type ViewSize } from './sim-gpu';

const SLOT = 256;
const CHUNK = 64;
const DRAW_BYTES = 32;
const LAYER_FORMAT: GPUTextureFormat = 'rgba8unorm';
const SOURCE_FORMAT: GPUTextureFormat = 'rgba32float';

const PASSES = ['recycle', 'breakup', 'clear', 'reserve', 'claim', 'step_grains'] as const;
type Pass = (typeof PASSES)[number];

interface BuiltDissolve {
  stepLayout: GPUBindGroupLayout;
  pipelines: Record<Pass, GPUComputePipeline>;
  source: GPUComputePipeline;
  sourceOut: GPUBindGroupLayout;
  empty: GPUBindGroup;
  grainLayout: GPUBindGroupLayout;
  grains: GPURenderPipeline;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
    ],
  }),
);

/** What a test is told of the grains: how many are in each state, and what holds between them. */
export interface GrainReport {
  /** Cells of content in the view: grains that could break. */
  content: number;
  home: number;
  loose: number;
  resting: number;
  returning: number;
  /** The most grains, loose or resting, in one cell of the view. */
  most: number;
  /** Loose or resting grains in a cell of content that is still at home. */
  inSolid: number;
  /** Resting grains with something under them: content at home, another grain, or the bottom of the view. */
  supported: number;
  /** The mean distance of the loose and resting grains from their homes, CSS px. */
  away: number;
}

export const dissolveKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const stepped = await env.compile(dissolveStepSource);
    if (stepped.error) return { error: `dissolve's step ${stepped.error}` };
    const sourced = await env.compile(withCommon(dissolveSourceSource));
    if (sourced.error) return { error: `dissolve's source ${sourced.error}` };
    const drawn = await env.compile(dissolveGrainsSource);
    if (drawn.error) return { error: `dissolve's grains ${drawn.error}` };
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
        { binding: 3, visibility: compute, texture: { sampleType: 'unfilterable-float' } },
        { binding: 4, visibility: compute, buffer: { type: 'uniform' } },
        { binding: 5, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    const emptyLayout = device.createBindGroupLayout({ entries: [] });
    const sourceOut = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: compute, storageTexture: { access: 'write-only', format: SOURCE_FORMAT } },
        { binding: 1, visibility: compute, buffer: { type: 'uniform' } },
      ],
    });
    const grainLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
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
      // No blending: a square drawn later covers one drawn earlier, in the instances' own order.
      const grains = await device.createRenderPipelineAsync({
        layout: device.createPipelineLayout({ bindGroupLayouts: [grainLayout] }),
        vertex: { module: drawn.module, entryPoint: 'grain_vs' },
        fragment: { module: drawn.module, entryPoint: 'grain_fs', targets: [{ format: LAYER_FORMAT }] },
      });
      const pipelines = Object.fromEntries(PASSES.map((p, i) => [p, made[i]])) as Record<Pass, GPUComputePipeline>;
      return {
        built: {
          stepLayout,
          pipelines,
          source,
          sourceOut,
          empty: device.createBindGroup({ layout: emptyLayout, entries: [] }),
          grainLayout,
          grains,
        } satisfies BuiltDissolve,
      };
    } catch (e) {
      return { error: `dissolve's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const b = built as BuiltDissolve;
    const sim = device.createBuffer({ size: SLOT * CHUNK, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const breaks = device.createBuffer({
      size: MAX_BREAKS * 32,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const bursts = device.createBuffer({
      size: MAX_BURSTS * 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const drawBuffer = device.createBuffer({
      size: DRAW_BYTES,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const cellsBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    let grid: DissolveGrid = { cell: 2, cols: 0, rows: 0 };
    let records: GPUBuffer | undefined;
    let claims: GPUBuffer | undefined;
    let source: GPUTexture | undefined;
    let layer: GPUTexture | undefined;
    let stepGroup: GPUBindGroup | undefined;
    let sourceGroup: GPUBindGroup | undefined;
    let grainGroup: GPUBindGroup | undefined;
    let drawGroup: GPUBindGroup | undefined;
    let size = { width: 0, height: 0, scale: 1 };
    let page = { x: 0, y: 0 };

    const count = () => grid.cols * grid.rows;

    function writeDraw(): void {
      const data = new ArrayBuffer(DRAW_BYTES);
      const f = new Float32Array(data);
      const u = new Uint32Array(data);
      f.set([size.width, size.height, page.x, page.y, grid.cell, size.scale]);
      u[6] = grid.cols;
      u[7] = grid.rows;
      device.queue.writeBuffer(drawBuffer, 0, data);
    }

    function release(): void {
      records?.destroy();
      claims?.destroy();
      source?.destroy();
      records = claims = source = undefined;
      stepGroup = sourceGroup = grainGroup = drawGroup = undefined;
    }

    function rebind(): void {
      if (!records || !claims || !source || !layer) return;
      stepGroup = device.createBindGroup({
        layout: b.stepLayout,
        entries: [
          { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
          { binding: 1, resource: { buffer: records } },
          { binding: 2, resource: { buffer: claims } },
          { binding: 3, resource: source.createView() },
          { binding: 4, resource: { buffer: breaks } },
          { binding: 5, resource: { buffer: bursts } },
        ],
      });
      sourceGroup = device.createBindGroup({
        layout: b.sourceOut,
        entries: [
          { binding: 0, resource: source.createView() },
          { binding: 1, resource: { buffer: cellsBuffer } },
        ],
      });
      grainGroup = device.createBindGroup({
        layout: b.grainLayout,
        entries: [
          { binding: 0, resource: { buffer: records } },
          { binding: 1, resource: { buffer: drawBuffer } },
        ],
      });
      drawGroup = device.createBindGroup({
        layout: layout(device),
        entries: [
          { binding: 0, resource: { buffer: records } },
          { binding: 1, resource: { buffer: drawBuffer } },
          { binding: 2, resource: layer.createView() },
        ],
      });
    }

    function buildGrid(next: DissolveGrid): void {
      release();
      grid = next;
      // A fresh buffer is all zeros: every record at home, holding row 0, which `recycle` puts right on the first step.
      records = device.createBuffer({
        size: count() * GRAIN_BYTES,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
      });
      claims = device.createBuffer({ size: count() * 4, usage: GPUBufferUsage.STORAGE });
      source = device.createTexture({
        size: { width: grid.cols, height: grid.rows },
        format: SOURCE_FORMAT,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
      });
      const data = new ArrayBuffer(16);
      new Float32Array(data, 0, 1)[0] = grid.cell;
      new Uint32Array(data, 8, 2).set([grid.cols, grid.rows]);
      device.queue.writeBuffer(cellsBuffer, 0, data);
      rebind();
    }

    function runPlan(plan: DissolvePlan): void {
      page = plan.page;
      writeDraw();
      if (plan.steps === 0 || !stepGroup) return;
      const breakData = new Float32Array(MAX_BREAKS * 8);
      plan.breaks.slice(0, MAX_BREAKS).forEach((k, i) => breakData.set([k.x, k.y, k.r, 0, k.vx, k.vy, 0, 0], i * 8));
      device.queue.writeBuffer(breaks, 0, breakData);
      const burstData = new Float32Array(MAX_BURSTS * 4);
      plan.bursts.slice(0, MAX_BURSTS).forEach((k, i) => burstData.set([k.x, k.y, k.r, 0], i * 4));
      device.queue.writeBuffer(bursts, 0, burstData);
      const top = Math.floor(plan.page.y / grid.cell);
      const groups = Math.ceil(count() / 64);
      for (let start = 0; start < plan.steps; start += CHUNK) {
        const n = Math.min(CHUNK, plan.steps - start);
        const data = new ArrayBuffer(n * SLOT);
        const view = new DataView(data);
        for (let j = 0; j < n; j++) {
          const k = start + j;
          packSim(view, j * SLOT, {
            cols: grid.cols,
            rows: grid.rows,
            cell: grid.cell,
            top,
            page: plan.page,
            breaks: k === 0 ? Math.min(plan.breaks.length, MAX_BREAKS) : 0,
            bursts: k === 0 ? Math.min(plan.bursts.length, MAX_BURSTS) : 0,
            reform: plan.reform,
            first: k === 0,
            gravity: plan.gravity,
            step: plan.first + k,
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        for (let j = 0; j < n; j++) {
          for (const name of PASSES) {
            pass.setPipeline(b.pipelines[name]);
            pass.setBindGroup(0, stepGroup, [j * SLOT]);
            pass.dispatchWorkgroups(groups);
          }
        }
        pass.end();
        device.queue.submit([encoder.finish()]);
      }
    }

    async function readBack(): Promise<GrainReport | null> {
      if (!records || !source) return null;
      const n = count();
      const recordCopy = device.createBuffer({
        size: n * GRAIN_BYTES,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const bytesPerRow = Math.ceil((grid.cols * 16) / 256) * 256;
      const sourceCopy = device.createBuffer({
        size: bytesPerRow * grid.rows,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(records, 0, recordCopy, 0, n * GRAIN_BYTES);
      encoder.copyTextureToBuffer(
        { texture: source },
        { buffer: sourceCopy, bytesPerRow },
        { width: grid.cols, height: grid.rows },
      );
      device.queue.submit([encoder.finish()]);
      await Promise.all([recordCopy.mapAsync(GPUMapMode.READ), sourceCopy.mapAsync(GPUMapMode.READ)]);
      const view = new DataView(recordCopy.getMappedRange().slice(0));
      const src = new Float32Array(sourceCopy.getMappedRange().slice(0));
      recordCopy.destroy();
      sourceCopy.destroy();
      const { cols, rows, cell } = grid;
      const top = Math.floor(page.y / cell);
      const solid = (x: number, y: number) => src[y * (bytesPerRow / 4) + x * 4 + 3] > 0.5;
      const state = (i: number) => view.getUint32(i * GRAIN_BYTES + GRAIN_OFFSETS.state, true);
      const row = (i: number) => view.getInt32(i * GRAIN_BYTES + GRAIN_OFFSETS.row, true);
      const recordOf = (x: number, y: number) => ringRow(top + y, rows) * cols + x;
      const atHome = (x: number, y: number) => {
        const i = recordOf(x, y);
        return state(i) === HOME || row(i) !== top + y;
      };
      const report: GrainReport = {
        content: 0,
        home: 0,
        loose: 0,
        resting: 0,
        returning: 0,
        most: 0,
        inSolid: 0,
        supported: 0,
        away: 0,
      };
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (solid(x, y)) report.content++;
      const held = new Map<number, number>();
      const cellOf = (i: number) => {
        const px = view.getFloat32(i * GRAIN_BYTES + GRAIN_OFFSETS.pos, true);
        const py = view.getFloat32(i * GRAIN_BYTES + GRAIN_OFFSETS.pos + 4, true);
        // Positions are in cells: the cell is `floor`, exactly as the shader takes it.
        return { x: Math.floor(px), y: Math.floor(py) - top };
      };
      for (let i = 0; i < n; i++) {
        const s = state(i);
        if (s === HOME) report.home++;
        else if (s === LOOSE) report.loose++;
        else if (s === RESTING) report.resting++;
        else if (s === RETURNING) report.returning++;
        if (s !== LOOSE && s !== RESTING) continue;
        const c = cellOf(i);
        const key = c.y * cols + c.x;
        const hx = (i % cols) + 0.5;
        const hy = row(i) + 0.5;
        const px = view.getFloat32(i * GRAIN_BYTES + GRAIN_OFFSETS.pos, true);
        const py = view.getFloat32(i * GRAIN_BYTES + GRAIN_OFFSETS.pos + 4, true);
        report.away += Math.hypot(px - hx, py - hy) * cell;
        held.set(key, (held.get(key) ?? 0) + 1);
        if (c.x >= 0 && c.y >= 0 && c.x < cols && c.y < rows && solid(c.x, c.y) && atHome(c.x, c.y)) report.inSolid++;
      }
      for (const v of held.values()) report.most = Math.max(report.most, v);
      if (report.loose + report.resting > 0) report.away /= report.loose + report.resting;
      for (let i = 0; i < n; i++) {
        if (state(i) !== RESTING) continue;
        const c = cellOf(i);
        const below = { x: c.x, y: c.y + 1 };
        const out = below.y >= rows || below.x < 0 || below.x >= cols || below.y < 0;
        if (
          out ||
          (solid(below.x, below.y) && atHome(below.x, below.y)) ||
          (held.get(below.y * cols + below.x) ?? 0) > 0
        )
          report.supported++;
      }
      return report;
    }

    return {
      bind(pass) {
        if (drawGroup) pass.setBindGroup(2, drawGroup);
      },

      fit(view: ViewSize) {
        const next = dissolveGrid(view.cssWidth, view.cssHeight);
        const scale = view.width / Math.max(1, view.cssWidth);
        if (!layer || view.width !== size.width || view.height !== size.height) {
          layer?.destroy();
          layer = device.createTexture({
            size: { width: Math.max(1, view.width), height: Math.max(1, view.height) },
            format: LAYER_FORMAT,
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          });
          size = { width: view.width, height: view.height, scale };
          if (next.cols === grid.cols && next.rows === grid.rows && next.cell === grid.cell) rebind();
        }
        if (next.cols !== grid.cols || next.rows !== grid.rows || next.cell !== grid.cell) buildGrid(next);
        writeDraw();
      },

      derive(encoder, pageGroup) {
        if (!sourceGroup) return;
        const pass = encoder.beginComputePass();
        pass.setPipeline(b.source);
        pass.setBindGroup(0, pageGroup);
        pass.setBindGroup(1, b.empty);
        pass.setBindGroup(2, sourceGroup);
        pass.dispatchWorkgroups(Math.ceil(grid.cols / 8), Math.ceil(grid.rows / 8));
        pass.end();
      },

      paint(encoder) {
        if (!layer || !grainGroup) return;
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view: layer.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } },
          ],
        });
        pass.setPipeline(b.grains);
        pass.setBindGroup(0, grainGroup);
        pass.draw(6, count());
        pass.end();
      },

      run(plan) {
        if (plan.kind === 'dissolve') runPlan(plan);
      },

      /** `{ grains: true }`: the grains read back from the GPU, counted (see GrainReport). */
      read(request) {
        if (!(request as { grains?: boolean } | null)?.grains) return Promise.resolve(null);
        return readBack();
      },

      destroy() {
        release();
        layer?.destroy();
        layer = undefined;
        sim.destroy();
        breaks.destroy();
        bursts.destroy();
        drawBuffer.destroy();
        cellsBuffer.destroy();
      },
    };
  },
};
