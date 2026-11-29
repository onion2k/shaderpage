// What the simulations' GPU modules (snow-gpu.ts, smoke-gpu.ts, water-gpu.ts, and garden-gpu.ts, which has no compute) share: the interface the renderer
// holds them by, the solid grid each makes from the page, and the compile-and-build helpers. A module is made when its
// effect is first chosen, destroyed when another is chosen or the session ends, and made again at a new grid size
// when the view changes size (the state is lost, as the plan says). Without one interface the renderer would know
// each effect by name.
import type { DissolvePlan } from '../effects/dissolve';
import type { GardenPlan } from '../effects/garden';
import type { InkPlan } from '../effects/ink';
import type { SmokePlan } from '../effects/smoke';
import type { SnowPlan } from '../effects/snow';
import type { WaterPlan } from '../effects/water';
import { withCommon } from '../effects/sources';
import solid from '../effects/solid.wgsl?raw';

export type SimPlan = SnowPlan | SmokePlan | WaterPlan | GardenPlan | InkPlan | DissolvePlan;

/** What a module is told about the view when it is fitted: CSS pixels of the canvas, and its grid in device pixels. */
export interface ViewSize {
  cssWidth: number;
  cssHeight: number;
  width: number;
  height: number;
  /** The Flakes or the Amount setting (for a 1280 by 800 view) of the effect fitted, or undefined for today's number. */
  amount?: number;
}

export interface SimEnv {
  device: GPUDevice;
  pageLayout: GPUBindGroupLayout;
  maxSide: number;
  compile(code: string): Promise<{ module: GPUShaderModule; error: string | null }>;
  /** Made by `ensureSolid`, which every kit's `build` awaits first. */
  solid: SolidPipeline;
}

export interface SimGpu {
  /** Sets the effect's own bind group (group 2) for its draw. */
  bind(pass: GPURenderPassEncoder): void;
  /** Makes the state again if the view's grid changed size. */
  fit(view: ViewSize): void;
  /** The page was uploaded: makes what is read from it, the solid grid, again. */
  derive(encoder: GPUCommandEncoder, pageGroup: GPUBindGroup): void;
  /** Before each draw: renders whatever the effect's own draw reads that is not state (snow's layer of flakes). */
  paint?(encoder: GPUCommandEncoder): void;
  /** Runs a frame's plan: the page's move, then the steps. */
  run(plan: SimPlan, pageGroup: GPUBindGroup): void;
  /** What a test asks of the GPU, read back on request; null where the effect has nothing to read. */
  read(request: unknown): Promise<unknown>;
  destroy(): void;
}

export type Built = { built: unknown } | { error: string };

export interface SimKit {
  /** Group 2 of the effect's render pipeline: what its draw reads of the simulation. */
  layout(device: GPUDevice): GPUBindGroupLayout;
  /** The compute pipelines, made once for the device; the reason where they would not build. */
  build(env: SimEnv): Promise<Built>;
  /** The state, for a view; made when the effect is chosen. */
  make(env: SimEnv, built: unknown): SimGpu;
}

/** One layout for a kit, whichever number of times it is asked for, so that its bind groups and its pipeline agree. */
export function cached(make: (device: GPUDevice) => GPUBindGroupLayout): (device: GPUDevice) => GPUBindGroupLayout {
  const made = new WeakMap<GPUDevice, GPUBindGroupLayout>();
  return (device) => {
    let layout = made.get(device);
    if (!layout) {
      layout = make(device);
      made.set(device, layout);
    }
    return layout;
  };
}

/** A compute pipeline from an entry point of a compiled module, built without a stall. */
export function computePipeline(
  env: SimEnv,
  module: GPUShaderModule,
  layout: GPUPipelineLayout,
  entryPoint: string,
): Promise<GPUComputePipeline> {
  return env.device.createComputePipelineAsync({ layout, compute: { module, entryPoint } });
}

export interface SolidPipeline {
  pipeline: GPUComputePipeline;
  outLayout: GPUBindGroupLayout;
  empty: GPUBindGroup;
}

/** The pipeline that turns the page texture into a solid grid (solid.wgsl). */
export async function buildSolid(
  device: GPUDevice,
  pageLayout: GPUBindGroupLayout,
  compile: SimEnv['compile'],
): Promise<SolidPipeline | string> {
  const { module, error } = await compile(withCommon(solid));
  if (error) return `the solid grid's ${error}`;
  const emptyLayout = device.createBindGroupLayout({ entries: [] });
  const outLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'r32uint' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
    ],
  });
  try {
    const pipeline = await device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [pageLayout, emptyLayout, outLayout] }),
      compute: { module, entryPoint: 'solid_cells' },
    });
    return { pipeline, outLayout, empty: device.createBindGroup({ layout: emptyLayout, entries: [] }) };
  } catch (e) {
    return `the solid grid's pipeline was refused: ${e instanceof Error ? e.message : String(e)}`;
  }
}

const solidMade = new WeakMap<object, Promise<string | null>>();

/**
 * Builds the solid grid's pipeline for this environment, once however many kits ask, and sets `env.solid`. It says why
 * where the GPU would not make it, which is then the reason of each simulating effect and of no other. Made here and
 * not by the renderer, so that a page whose effects have no simulation carries no solid shader.
 */
export function ensureSolid(env: SimEnv): Promise<string | null> {
  let made = solidMade.get(env);
  if (!made) {
    made = buildSolid(env.device, env.pageLayout, (code) => env.compile(code)).then((result) => {
      if (typeof result === 'string') return result;
      env.solid = result;
      return null;
    });
    solidMade.set(env, made);
  }
  return made;
}

/** A grid of cells, one u32 each: 1 where the page has content. */
export interface Solid {
  readonly texture: GPUTexture;
  readonly view: GPUTextureView;
  readonly width: number;
  readonly height: number;
  derive(encoder: GPUCommandEncoder, pageGroup: GPUBindGroup): void;
  destroy(): void;
}

export function createSolid(
  device: GPUDevice,
  pipeline: SolidPipeline,
  cellCss: number,
  width: number,
  height: number,
): Solid {
  const texture = device.createTexture({
    size: { width, height },
    format: 'r32uint',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
  });
  const view = texture.createView();
  const cells = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const data = new ArrayBuffer(16);
  new Float32Array(data, 0, 1)[0] = cellCss;
  new Uint32Array(data, 8, 2).set([width, height]);
  device.queue.writeBuffer(cells, 0, data);
  const group = device.createBindGroup({
    layout: pipeline.outLayout,
    entries: [
      { binding: 0, resource: view },
      { binding: 1, resource: { buffer: cells } },
    ],
  });
  return {
    texture,
    view,
    width,
    height,
    derive(encoder, pageGroup) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline.pipeline);
      pass.setBindGroup(0, pageGroup);
      pass.setBindGroup(1, pipeline.empty);
      pass.setBindGroup(2, group);
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      pass.end();
    },
    destroy() {
      texture.destroy();
      cells.destroy();
    },
  };
}
