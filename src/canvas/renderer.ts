// The GPU side: adapter, device, one pipeline for each effect (built the first time it is wanted), the texture the
// page is copied into, the halo made from it, and the one draw. It counts nothing and decides nothing: when to upload
// and when to draw is the caller's, and a failure is thrown for the caller to turn into a reason. An effect that
// fails to build is not thrown but handed back as that effect's reason, and the one before it keeps drawing. Without
// it split from main.ts the page's wiring could not be read apart from the GPU's calls, and the shaders' compile
// check would have nowhere to live.
import { DEFAULT_EFFECT, type EffectId } from '../effects/catalog';
import type { Colour } from '../effects/colour';
import { BANDS_MAX, type GroundRect } from '../effects/ground-map';
import { groundMapSource, haloSource } from '../effects/sources';
import { GROUND, UNIFORM_FLOATS } from '../effects/uniforms';
import type { EffectModule } from '../fx/module';
import { createGroundMap, type GroundMap } from './ground-map';
import type { SimEnv, SimGpu, SimPlan } from './sim-gpu';

export class RendererError extends Error {
  override name = 'RendererError';
}

export interface Renderer {
  readonly device: GPUDevice;
  /** The GPU's largest texture side, for sizing the grid. */
  readonly maxSide: number;
  /** Settles, with the device's own message, if the device is lost for any reason but `destroy()` below. */
  readonly lost: Promise<string>;
  /** The effect now drawn: it changes only when `use` is carried out. */
  readonly effect: EffectId;
  /** Hands the renderer the canvas it draws on. Throws if the canvas will not give a WebGPU context. */
  attach(canvas: HTMLCanvasElement): void;
  /**
   * Builds an effect's pipeline if it has not been, and says why it could not: null when it is ready. Nothing is
   * thrown for a shader that will not build, and the effect now drawn is untouched.
   */
  prepare(id: EffectId): Promise<string | null>;
  /**
   * Makes a prepared effect the one drawn, at the next upload, so that the texture it draws and the effect that reads
   * it always agree (the page is painted with or without its ground, by effect). Resolves once it is. A second call
   * before then takes the first one's place, and the first resolves at once.
   */
  use(id: EffectId): Promise<void>;
  /**
   * Copies the element, as the browser last painted it, into the texture and tells the browser where it sits, then
   * makes the ground texture (the base ground, the bands in view over it) and the halo from it if the effect drawn needs
   * one. The uniforms are the ones the halo reads (ground, scale, size). Where no ground is given, the texture is the
   * ground colour in the uniforms, which the brochure's is.
   */
  upload(element: Element, uniforms: Float32Array, ground?: { base: Colour; rects: readonly GroundRect[] }): boolean;
  /** Runs a frame of the simulation of the effect drawn: the page's move, then the steps. Nothing where there is none. */
  simulate(plan: SimPlan): void;
  /** What a test asks of the simulation's state, read back from the GPU; null where the effect has none. */
  read(request: unknown): Promise<unknown>;
  /**
   * The Flakes or Amount setting of a simulating effect, for a 1280 by 800 view: the next upload makes that simulation
   * again at the new count (it starts over, as a resize does). Undefined is today's number.
   */
  setAmount(id: EffectId, amount: number | undefined): void;
  /** Draws the texture through the effect's shader with these uniforms. False where there is nothing yet to draw. */
  draw(uniforms: Float32Array): boolean;
  /** The ground texture as last drawn, four bytes a pixel in rows of `width`; for tests. */
  readGround(): Promise<{ width: number; height: number; data: Uint8Array } | null>;
  /** The distance field as last made, one byte a texel at half the canvas's size, rows of `width`; for tests. */
  readHalo(which?: 'all' | 'text'): Promise<{ width: number; height: number; data: Uint8Array } | null>;
  destroy(): void;
}

export interface RendererOptions {
  /** The effects this renderer can draw, each with its shader and its kit: it imports none of its own. */
  modules: readonly EffectModule[];
  /** The effect every page starts with, which must be among the modules. Ripples where none is said. */
  first?: EffectId;
  /** Shader text by effect, in place of the real files: for a test to make one fail. */
  sources?: Partial<Record<EffectId, string>>;
}

export async function createRenderer(options: RendererOptions): Promise<Renderer> {
  const modules = new Map(options.modules.map((m) => [m.info.id, m]));
  const firstEffect = options.first ?? DEFAULT_EFFECT;
  const brightens = (id: EffectId): boolean => modules.get(id)?.info.brightens ?? false;
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new RendererError('there is no GPU adapter');
  const device = await adapter.requestDevice();
  const format = navigator.gpu.getPreferredCanvasFormat();

  let closing = false;
  const lost = new Promise<string>((resolve) => {
    void device.lost.then((info) => {
      if (!closing) resolve(info.message || `the device was lost (${info.reason})`);
    });
  });

  /** Compiles a module and says what is wrong with it, or nothing. */
  async function compile(code: string): Promise<{ module: GPUShaderModule; error: string | null }> {
    const module = device.createShaderModule({ code });
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === 'error');
    return {
      module,
      error:
        errors.length > 0
          ? `the shader did not compile: ${errors.map((m) => `line ${m.lineNum}: ${m.message}`).join('; ')}`
          : null,
    };
  }

  try {
    // Group 0: the page, its sampler and the uniforms. Group 1: the halo. One layout for every effect.
    const pageLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        {
          binding: 2,
          visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE,
          buffer: { type: 'uniform' },
        },
        // The ground's colour at each pixel (src/canvas/ground-map.ts).
        { binding: 3, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.COMPUTE, texture: { sampleType: 'float' } },
      ],
    });
    // Two fields, each CSS pixels to the nearest solid pixel: from every solid pixel (binding 0, which light is blocked
    // by), and from text on the ground alone, leaving out the pale slabs (binding 2, which the near-content cap reads).
    const haloLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } },
      ],
    });
    const effectLayout = device.createPipelineLayout({ bindGroupLayouts: [pageLayout, haloLayout] });
    // The jump-flood passes: the page, and the seeds each one reads (group 1, binding 1; binding 0 is the effects' field).
    const seedLayout = device.createBindGroupLayout({
      entries: [{ binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'unfilterable-float' } }],
    });
    const haloPassLayout = device.createPipelineLayout({ bindGroupLayouts: [pageLayout, seedLayout] });

    // A shockwave near an edge reaches for pixels past it. Mirrored, those are the page's own edge again; clamped,
    // the last column was smeared into a stripe wherever it held a grid line.
    const sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'mirror-repeat',
      addressModeV: 'mirror-repeat',
    });
    const uniformBuffer = device.createBuffer({
      size: UNIFORM_FLOATS * Float32Array.BYTES_PER_ELEMENT,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // The halo's two passes, built now: an effect that needs the halo has nothing to draw without them.
    const made = await compile(haloSource());
    if (made.error) throw new RendererError(`the halo ${made.error}`);
    device.pushErrorScope('validation');
    const haloPass = (entryPoint: string, format: GPUTextureFormat) =>
      device.createRenderPipeline({
        layout: haloPassLayout,
        vertex: { module: made.module, entryPoint: 'vs' },
        fragment: { module: made.module, entryPoint, targets: [{ format }] },
      });
    const seedPipeline = haloPass('fs_seed', 'rg32float');
    const seedTextPipeline = haloPass('fs_seed_text', 'rg32float');
    const jumpPipeline = haloPass('fs_jump', 'rg32float');
    const distPipeline = haloPass('fs_dist', 'r8unorm');
    const invalidHalo = await device.popErrorScope();
    if (invalidHalo) throw new RendererError(`the halo pipeline was refused: ${invalidHalo.message}`);

    const groundModule = await compile(groundMapSource());
    if (groundModule.error) throw new RendererError(`the ground map ${groundModule.error}`);
    device.pushErrorScope('validation');
    const groundMap: GroundMap = createGroundMap(device, groundModule.module, BANDS_MAX);
    const invalidGround = await device.popErrorScope();
    if (invalidGround) throw new RendererError(`the ground map pipeline was refused: ${invalidGround.message}`);

    const pipelines = new Map<EffectId, Promise<GPURenderPipeline | string>>();
    const ready = new Map<EffectId, GPURenderPipeline>();
    /** What each simulating effect's kit built (its compute pipelines), by effect. */
    const kitBuilt = new Map<EffectId, unknown>();

    // The solid grid every simulation reads is built once, by the first kit that asks (sim-gpu.ts's `ensureSolid`). A
    // GPU that will not make it has no simulating effects: each one is then disabled with the reason, and the others
    // are untouched.
    const env: Partial<SimEnv> = { device, pageLayout, maxSide: device.limits.maxTextureDimension2D, compile };

    function build(id: EffectId): Promise<GPURenderPipeline | string> {
      return (async () => {
        const effect = modules.get(id);
        if (!effect) return `there is no ${id} effect in this page`;
        const { module, error } = await compile(options.sources?.[id] ?? effect.source());
        if (error) return error;
        const kit = effect.kit;
        // The async build refuses with its own error, so no error scope is held open across the wait: builds that
        // overlap would otherwise swap each other's errors.
        try {
          const layout = kit
            ? device.createPipelineLayout({ bindGroupLayouts: [pageLayout, haloLayout, kit.layout(device)] })
            : effectLayout;
          const pipeline = await device.createRenderPipelineAsync({
            layout,
            vertex: { module, entryPoint: 'vs' },
            fragment: { module, entryPoint: 'fs', targets: [{ format }] },
          });
          if (kit) {
            const made = await kit.build(env as SimEnv);
            if ('error' in made) return made.error;
            kitBuilt.set(id, made.built);
          }
          return pipeline;
        } catch (e) {
          return `the pipeline was refused: ${e instanceof Error ? e.message : String(e)}`;
        }
      })();
    }

    async function prepare(id: EffectId): Promise<string | null> {
      let building = pipelines.get(id);
      if (!building) {
        building = build(id);
        pipelines.set(id, building);
      }
      const result = await building;
      if (typeof result === 'string') return result;
      ready.set(id, result);
      return null;
    }

    // The first effect is the one every page starts with; a failure of it is a failure to start.
    const first = await prepare(firstEffect);
    if (first) throw new RendererError(`the ${firstEffect} effect failed: ${first}`);

    let current: EffectId = firstEffect;
    let pending: { id: EffectId; resolve: () => void } | undefined;
    let canvas: HTMLCanvasElement | undefined;
    let context: GPUCanvasContext | undefined;
    let texture: GPUTexture | undefined;
    let seedA: GPUTexture | undefined;
    let seedB: GPUTexture | undefined;
    let seedC: GPUTexture | undefined;
    let seedD: GPUTexture | undefined;
    let haloTexture: GPUTexture | undefined;
    let haloText: GPUTexture | undefined;
    let pageGroup: GPUBindGroup | undefined;
    let seedGroupA: GPUBindGroup | undefined;
    let seedGroupB: GPUBindGroup | undefined;
    let seedGroupC: GPUBindGroup | undefined;
    let seedGroupD: GPUBindGroup | undefined;
    let haloGroup: GPUBindGroup | undefined;
    /** The simulation of the effect drawn, if it has one: made when the effect is first drawn, destroyed when it stops. */
    let gpu: SimGpu | undefined;
    let gpuFor: EffectId | undefined;
    const amounts = new Map<EffectId, number>();

    function ensureTexture(width: number, height: number): void {
      if (texture && texture.width === width && texture.height === height) return;
      texture?.destroy();
      seedA?.destroy();
      seedB?.destroy();
      seedC?.destroy();
      seedD?.destroy();
      haloTexture?.destroy();
      haloText?.destroy();
      const groundTexture = groundMap.ensure(width, height);
      texture = device.createTexture({
        size: { width, height },
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      // The distance field is made at half the size, which the effects read through the sampler's filtering.
      const half = { width: Math.ceil(width / 2), height: Math.ceil(height / 2) };
      const target = (format: GPUTextureFormat, extra: number) =>
        device.createTexture({
          size: half,
          format,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | extra,
        });
      seedA = target('rg32float', 0);
      seedB = target('rg32float', 0);
      seedC = target('rg32float', 0);
      seedD = target('rg32float', 0);
      haloTexture = target('r8unorm', GPUTextureUsage.COPY_SRC);
      haloText = target('r8unorm', GPUTextureUsage.COPY_SRC);
      pageGroup = device.createBindGroup({
        layout: pageLayout,
        entries: [
          { binding: 0, resource: texture.createView() },
          { binding: 1, resource: sampler },
          { binding: 2, resource: { buffer: uniformBuffer } },
          { binding: 3, resource: groundTexture.createView() },
        ],
      });
      const seeds = (t: GPUTexture) =>
        device.createBindGroup({ layout: seedLayout, entries: [{ binding: 1, resource: t.createView() }] });
      seedGroupA = seeds(seedA);
      seedGroupB = seeds(seedB);
      seedGroupC = seeds(seedC);
      seedGroupD = seeds(seedD);
      haloGroup = device.createBindGroup({
        layout: haloLayout,
        entries: [
          { binding: 0, resource: haloTexture.createView() },
          { binding: 2, resource: haloText.createView() },
        ],
      });
    }

    function write(uniforms: Float32Array): void {
      if (uniforms.length !== UNIFORM_FLOATS) {
        throw new RendererError(`the uniform buffer holds ${UNIFORM_FLOATS} floats, not ${uniforms.length}`);
      }
      device.queue.writeBuffer(uniformBuffer, 0, uniforms.buffer, uniforms.byteOffset, uniforms.byteLength);
    }

    /**
     * The distance field, by jump flooding: mark the content, then a pass for each step from half the longest side
     * down to 1, then turn the nearest marks into distances. One command buffer.
     */
    function makeHalo(): void {
      if (!pageGroup || !seedA || !seedB || !seedC || !seedD) return;
      if (!seedGroupA || !seedGroupB || !seedGroupC || !seedGroupD || !haloTexture || !haloText) return;
      const encoder = device.createCommandEncoder();
      const run = (pipeline: GPURenderPipeline, seeds: GPUBindGroup, to: GPUTexture, instance = 0) => {
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            { view: to.createView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } },
          ],
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, pageGroup);
        pass.setBindGroup(1, seeds);
        // The step goes in as the first instance, which the vertex shader hands on.
        pass.draw(3, 1, 0, instance);
        pass.end();
      };
      // One field by jump flooding between two textures. The first pass reads no seeds, but the layout wants a group:
      // the other texture's is bound and not read.
      const field = (
        seed: GPURenderPipeline,
        a: GPUTexture,
        b: GPUTexture,
        groupA: GPUBindGroup,
        groupB: GPUBindGroup,
        out: GPUTexture,
      ) => {
        run(seed, groupB, a);
        let from = 0;
        const longest = Math.max(a.width, a.height);
        for (let step = 2 ** Math.ceil(Math.log2(longest)) / 2; step >= 1; step /= 2) {
          run(jumpPipeline, from === 0 ? groupA : groupB, from === 0 ? b : a, step);
          from = 1 - from;
        }
        run(distPipeline, from === 0 ? groupA : groupB, out);
      };
      field(seedPipeline, seedA, seedB, seedGroupA, seedGroupB, haloTexture);
      field(seedTextPipeline, seedC, seedD, seedGroupC, seedGroupD, haloText);
      device.queue.submit([encoder.finish()]);
    }

    return {
      device,
      maxSide: device.limits.maxTextureDimension2D,
      lost,
      get effect() {
        return current;
      },

      attach(target) {
        const got = target.getContext('webgpu');
        if (!got) throw new RendererError('the canvas gave no WebGPU context');
        got.configure({ device, format, alphaMode: 'opaque' });
        canvas = target;
        context = got;
      },

      prepare,

      use(id) {
        if (!ready.has(id)) return Promise.reject(new RendererError(`the ${id} effect was not prepared`));
        pending?.resolve();
        return new Promise<void>((resolve) => {
          pending = { id, resolve };
        });
      },

      upload(element, uniforms, ground) {
        if (!canvas) throw new RendererError('upload before attach');
        const { width, height } = canvas;
        if (width < 1 || height < 1) return false;
        ensureTexture(width, height);
        if (!texture) return false;
        device.queue.drawElementImageToTexture({ source: element }, { texture, size: { width, height } });
        // Without this the browser would not know where the drawn page sits, and clicks, focus and the
        // accessibility tree would be aimed at where the canvas thinks the element is, which is nowhere.
        canvas.updateElementGeometry(element, { canvasTransform: new DOMMatrix() });
        if (pending) {
          current = pending.id;
          pending.resolve();
          pending = undefined;
        }
        // The simulation belongs to the effect drawn: the one before it is let go, and this one is made on first use.
        if (gpuFor !== current) {
          gpu?.destroy();
          gpu = undefined;
          gpuFor = current;
          const kit = modules.get(current)?.kit;
          if (kit) gpu = kit.make(env as SimEnv, kitBuilt.get(current));
        }
        gpu?.fit({
          cssWidth: canvas.clientWidth,
          cssHeight: canvas.clientHeight,
          width,
          height,
          amount: amounts.get(current),
        });
        // The ground first, since the halo's seeds and the simulations' grids will read it. Where none is given it is the
        // one colour of the uniforms (the page's own).
        groundMap.draw(
          ground ?? {
            base: { r: uniforms[GROUND], g: uniforms[GROUND + 1], b: uniforms[GROUND + 2], a: 1 },
            rects: [],
          },
          width / Math.max(1, canvas.clientWidth),
        );
        if (brightens(current) || gpu) write(uniforms);
        if (brightens(current)) makeHalo();
        if (gpu && pageGroup) {
          const encoder = device.createCommandEncoder();
          gpu.derive(encoder, pageGroup);
          device.queue.submit([encoder.finish()]);
        }
        return true;
      },

      setAmount(id, amount) {
        if (amount === undefined) amounts.delete(id);
        else amounts.set(id, amount);
      },

      simulate(plan) {
        if (gpu && pageGroup) gpu.run(plan, pageGroup);
      },

      read(request) {
        return gpu ? gpu.read(request) : Promise.resolve(null);
      },

      draw(uniforms) {
        const pipeline = ready.get(current);
        if (!context || !pageGroup || !haloGroup || !pipeline) return false;
        write(uniforms);
        const encoder = device.createCommandEncoder();
        gpu?.paint?.(encoder);
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: context.getCurrentTexture().createView(),
              loadOp: 'clear',
              storeOp: 'store',
              clearValue: { r: 0, g: 0, b: 0, a: 1 },
            },
          ],
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, pageGroup);
        pass.setBindGroup(1, haloGroup);
        gpu?.bind(pass);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
        return true;
      },

      readGround: () => groundMap.read(),

      async readHalo(which = 'all') {
        const field = which === 'text' ? haloText : haloTexture;
        if (!field) return null;
        const { width, height } = field;
        const bytesPerRow = Math.ceil(width / 256) * 256;
        const buffer = device.createBuffer({
          size: bytesPerRow * height,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture: field }, { buffer, bytesPerRow }, { width, height });
        device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const padded = new Uint8Array(buffer.getMappedRange());
        const data = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) data.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width), y * width);
        buffer.destroy();
        return { width, height, data };
      },

      destroy() {
        closing = true;
        pending?.resolve();
        pending = undefined;
        gpu?.destroy();
        gpu = undefined;
        gpuFor = undefined;
        texture?.destroy();
        seedA?.destroy();
        seedB?.destroy();
        seedC?.destroy();
        seedD?.destroy();
        haloTexture?.destroy();
        haloText?.destroy();
        texture = seedA = seedB = seedC = seedD = haloTexture = haloText = undefined;
        pageGroup = seedGroupA = seedGroupB = seedGroupC = seedGroupD = haloGroup = undefined;
        groundMap.destroy();
        uniformBuffer.destroy();
        context?.unconfigure();
        context = undefined;
        device.destroy();
      },
    };
  } catch (error) {
    closing = true;
    device.destroy();
    throw error;
  }
}
