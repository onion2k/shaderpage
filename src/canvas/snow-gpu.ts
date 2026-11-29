// Snow's GPU module: the flakes in one storage buffer (one record each, snow-step.wgsl's `Flake`), the solid grid made
// from the page that they land on, the compute passes that move the resting ones with the page and step them all, and the
// layer they are drawn into, a coverage value a pixel, as instanced quads (snow-flakes.wgsl). snow.wgsl lays that layer
// over the ground, behind the page's content. The module is made when snow is first chosen and destroyed when another
// effect is, and made again at a new view size; the snow is lost then.
import {
  FLAKE_BYTES,
  FLAKE_FLOATS,
  FLAKE_OFFSETS,
  MAX_BRUSH,
  SIM_BYTES,
  SNOW_CELL,
  SNOW_STEP,
  flakesFor,
  initialFlakes,
  packSim,
  snowGrid,
  type SnowPlan,
} from '../effects/snow';
import snowFlakesSource from '../effects/snow-flakes.wgsl?raw';
import snowStepSource from '../effects/snow-step.wgsl?raw';
import {
  cached,
  computePipeline,
  ensureSolid,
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
/** Steps encoded and submitted together. */
const CHUNK = 128;
/** The layer's format: coverage, coverage times shade, and the glints (snow-flakes.wgsl). */
const LAYER_FORMAT: GPUTextureFormat = 'rgba8unorm';

interface BuiltSnow {
  stepLayout: GPUBindGroupLayout;
  update: GPUComputePipeline;
  shift: GPUComputePipeline;
  flakeLayout: GPUBindGroupLayout;
  flakes: GPURenderPipeline;
  glints: GPURenderPipeline;
}

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }],
  }),
);

export const snowKit: SimKit = {
  layout,

  async build(env): Promise<Built> {
    const noSolid = await ensureSolid(env);
    if (noSolid) return { error: noSolid };
    const stepped = await env.compile(snowStepSource);
    if (stepped.error) return { error: `snow's step ${stepped.error}` };
    const drawn = await env.compile(snowFlakesSource);
    if (drawn.error) return { error: `snow's flakes ${drawn.error}` };
    const { device } = env;
    const stepLayout = device.createBindGroupLayout({
      entries: [
        {
          binding: 0,
          visibility: GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: SIM_BYTES },
        },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'uint' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
      ],
    });
    const flakeLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
        { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
        { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
      ],
    });
    try {
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [stepLayout] });
      const flakeLayoutPipeline = device.createPipelineLayout({ bindGroupLayouts: [flakeLayout] });
      const [update, shift, flakes, glints] = await Promise.all([
        computePipeline(env, stepped.module, pipelineLayout, 'update'),
        computePipeline(env, stepped.module, pipelineLayout, 'shift_flakes'),
        device.createRenderPipelineAsync({
          layout: flakeLayoutPipeline,
          vertex: { module: drawn.module, entryPoint: 'flake_vs' },
          fragment: {
            module: drawn.module,
            entryPoint: 'flake_fs',
            targets: [
              {
                format: LAYER_FORMAT,
                // One flake over what is there: coverage adds as `a + under * (1 - a)`.
                blend: {
                  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                },
              },
            ],
          },
        }),
        // The glints are added into the layer's blue and touch nothing else.
        device.createRenderPipelineAsync({
          layout: flakeLayoutPipeline,
          vertex: { module: drawn.module, entryPoint: 'glint_vs' },
          fragment: {
            module: drawn.module,
            entryPoint: 'glint_fs',
            targets: [
              {
                format: LAYER_FORMAT,
                writeMask: GPUColorWrite.BLUE,
                blend: {
                  color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
                  alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
                },
              },
            ],
          },
        }),
      ]);
      return { built: { stepLayout, update, shift, flakeLayout, flakes, glints } satisfies BuiltSnow };
    } catch (e) {
      return { error: `snow's pipeline was refused: ${e instanceof Error ? e.message : String(e)}` };
    }
  },

  make(env: SimEnv, built): SimGpu {
    const { device } = env;
    const { stepLayout, update, shift, flakeLayout, flakes: flakePipeline, glints } = built as BuiltSnow;
    const sim = device.createBuffer({ size: SLOT * CHUNK, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const brush = device.createBuffer({
      size: MAX_BRUSH * 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const extent = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // The Size and Glints settings the flakes are drawn with (snow-flakes.wgsl's `look`), as the last plan had them.
    const look = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(look, 0, new Float32Array([1, 1, 0, 0]));

    let key = '';
    let css = { width: 0, height: 0 };
    let count = 0;
    let solid: Solid | undefined;
    let parts: GPUBuffer | undefined;
    let layer: GPUTexture | undefined;
    let step: GPUBindGroup | undefined;
    let drawFlakes: GPUBindGroup | undefined;
    let draw: GPUBindGroup | undefined;

    function release(): void {
      solid?.destroy();
      parts?.destroy();
      layer?.destroy();
      solid = parts = layer = undefined;
      step = drawFlakes = draw = undefined;
    }

    function build(view: ViewSize): void {
      release();
      css = { width: view.cssWidth, height: view.cssHeight };
      count = flakesFor(view.cssWidth, view.cssHeight, view.amount);
      const grid = snowGrid(view.cssWidth, view.cssHeight, env.maxSide);
      solid = createSolid(device, env.solid, SNOW_CELL, grid.width, grid.height);
      parts = device.createBuffer({
        size: count * FLAKE_BYTES,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
      });
      device.queue.writeBuffer(parts, 0, initialFlakes(count, view.cssWidth, view.cssHeight));
      layer = device.createTexture({
        size: { width: Math.max(1, view.width), height: Math.max(1, view.height) },
        format: LAYER_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      device.queue.writeBuffer(extent, 0, new Float32Array([view.cssWidth, view.cssHeight, 0, 0]));
      step = device.createBindGroup({
        layout: stepLayout,
        entries: [
          { binding: 0, resource: { buffer: sim, size: SIM_BYTES } },
          { binding: 1, resource: { buffer: parts } },
          { binding: 2, resource: solid.view },
          { binding: 3, resource: { buffer: brush } },
        ],
      });
      drawFlakes = device.createBindGroup({
        layout: flakeLayout,
        entries: [
          { binding: 0, resource: { buffer: parts } },
          { binding: 1, resource: { buffer: extent } },
          { binding: 2, resource: { buffer: look } },
        ],
      });
      draw = device.createBindGroup({
        layout: layout(device),
        entries: [{ binding: 0, resource: layer.createView() }],
      });
    }

    function runPlan(plan: SnowPlan): void {
      if (!step || count === 0) return;
      device.queue.writeBuffer(look, 0, new Float32Array([plan.size, plan.glints, 0, 0]));
      const moves = plan.shift.x !== 0 || plan.shift.y !== 0;
      const items = plan.steps + (moves ? 1 : 0);
      if (items === 0) return;
      // The glints go on and off with the snow's own clock, so that a stepped test sees the same glints every run.
      device.queue.writeBuffer(
        extent,
        0,
        new Float32Array([css.width, css.height, (plan.first + plan.steps) * SNOW_STEP, 0]),
      );
      const points = new Float32Array(MAX_BRUSH * 4);
      plan.brush.slice(-MAX_BRUSH).forEach((p, i) => {
        points[i * 4] = p.x;
        points[i * 4 + 1] = p.y;
      });
      device.queue.writeBuffer(brush, 0, points);
      const groups = Math.ceil(count / 64);

      for (let start = 0; start < items; start += CHUNK) {
        const n = Math.min(CHUNK, items - start);
        const data = new ArrayBuffer(n * SLOT);
        const view = new DataView(data);
        for (let j = 0; j < n; j++) {
          const at = start + j;
          const isShift = moves && at === 0;
          const stepNo = plan.first + at - (moves ? 1 : 0);
          packSim(view, j * SLOT, {
            width: css.width,
            height: css.height,
            count,
            step: isShift ? 0 : stepNo,
            shift: isShift ? plan.shift : { x: 0, y: 0 },
            // The brush is applied by the first step this frame takes.
            brushes: !isShift && at === (moves ? 1 : 0) ? Math.min(plan.brush.length, MAX_BRUSH) : 0,
            radius: plan.radius,
            gust: plan.gust,
            size: plan.size,
            wind: plan.wind,
            pointer: plan.pointer,
          });
        }
        device.queue.writeBuffer(sim, 0, data);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        for (let j = 0; j < n; j++) {
          const isShift = moves && start + j === 0;
          pass.setPipeline(isShift ? shift : update);
          pass.setBindGroup(0, step, [j * SLOT]);
          pass.dispatchWorkgroups(groups);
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
        const next = `${view.cssWidth}x${view.cssHeight}x${view.width}x${view.height}x${view.amount ?? ''}`;
        if (next !== key) {
          key = next;
          build(view);
        }
      },

      derive(encoder, pageGroup) {
        solid?.derive(encoder, pageGroup);
      },

      paint(encoder) {
        if (!layer || !drawFlakes) return;
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view: layer.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 0 } },
          ],
        });
        pass.setPipeline(flakePipeline);
        pass.setBindGroup(0, drawFlakes);
        pass.draw(6, count);
        // The glints, after every flake: two facets to a flake, those not lit drawn off the view.
        pass.setPipeline(glints);
        pass.draw(6, count * 2);
        pass.end();
      },

      run(plan) {
        if (plan.kind === 'snow') runPlan(plan);
      },

      /**
       * `{ rects }` in view CSS pixels: every flake as `{ x, y, r, mode, timer, vx, vy }` (mode 0 falling, 1 resting, 2 fading; the velocity of a falling one, CSS px a second),
       * the number of flakes, and for each rectangle how many have their centre in it, resting (or fading) and falling.
       */
      async read(request) {
        const asked = (request as { rects?: { x: number; y: number; width: number; height: number }[] } | null)?.rects;
        if (!asked || !parts) return null;
        const size = count * FLAKE_BYTES;
        const out = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        const encoder = device.createCommandEncoder();
        encoder.copyBufferToBuffer(parts, 0, out, 0, size);
        device.queue.submit([encoder.finish()]);
        await out.mapAsync(GPUMapMode.READ);
        const raw = out.getMappedRange().slice(0);
        out.destroy();
        const floats = new Float32Array(raw);
        const words = new Uint32Array(raw);
        const flakes = [] as { x: number; y: number; r: number; mode: number; timer: number; vx: number; vy: number }[];
        for (let i = 0; i < count; i++) {
          const at = i * FLAKE_FLOATS;
          flakes.push({
            x: floats[at + FLAKE_OFFSETS.x],
            y: floats[at + FLAKE_OFFSETS.y],
            r: floats[at + FLAKE_OFFSETS.radius],
            mode: words[at + FLAKE_OFFSETS.mode],
            timer: floats[at + FLAKE_OFFSETS.timer],
            vx: floats[at + FLAKE_OFFSETS.vx],
            vy: floats[at + FLAKE_OFFSETS.vy],
          });
        }
        const rects = asked.map((r) => {
          let resting = 0;
          let falling = 0;
          for (const f of flakes) {
            if (f.x < r.x || f.x >= r.x + r.width || f.y < r.y || f.y >= r.y + r.height) continue;
            if (f.mode === 0) falling++;
            else resting++;
          }
          return { resting, falling };
        });
        return { total: count, rects, flakes };
      },

      destroy() {
        release();
        sim.destroy();
        brush.destroy();
        extent.destroy();
        look.destroy();
      },
    };
  },
};
