// The ground texture (plans/ground-map.md): `rgba8unorm`, the canvas's size, holding the ground's colour at each pixel:
// cleared to the base ground, then each band in view drawn over it as a rectangle in its colour, in the order given.
// Made on each upload before the halo passes, and bound at group 0, binding 3 of every effect's layout. It imports no
// effect and decides nothing: the rectangles are `src/effects/ground-map.ts`'s, the texture is remade when the canvas's size
// is. A page with no bands has the base ground everywhere.
import type { Colour } from '../effects/colour';
import type { GroundRect } from '../effects/ground-map';

/** What the pass is given on each upload: the ground, and the bands in the view over it. */
export interface GroundInput {
  base: Colour;
  rects: readonly GroundRect[];
}

export interface GroundMap {
  /** The texture, made again where the canvas's size differs from the last. */
  ensure(width: number, height: number): GPUTexture;
  /**
   * Draws the ground into the texture: clear, then the rectangles (CSS pixels, so `scale` device pixels each) in
   * order, each to whole device pixels. One command buffer.
   */
  draw(input: GroundInput, scale: number): void;
  /** The texture as last drawn, four bytes a pixel in rows of `width`; for tests. */
  read(): Promise<{ width: number; height: number; data: Uint8Array } | null>;
  destroy(): void;
}

/** Floats an instance holds: the rectangle in clip space, then the colour. */
const INSTANCE_FLOATS = 8;
const TARGET: GPUTextureFormat = 'rgba8unorm';

export function createGroundMap(device: GPUDevice, module: GPUShaderModule, maxRects: number): GroundMap {
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'vs',
      buffers: [
        {
          arrayStride: INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT,
          stepMode: 'instance',
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x4' },
            { shaderLocation: 1, offset: 16, format: 'float32x4' },
          ],
        },
      ],
    },
    fragment: { module, entryPoint: 'fs', targets: [{ format: TARGET }] },
  });
  const instances = device.createBuffer({
    size: Math.max(1, maxRects) * INSTANCE_FLOATS * Float32Array.BYTES_PER_ELEMENT,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
  });
  const staging = new Float32Array(Math.max(1, maxRects) * INSTANCE_FLOATS);
  let texture: GPUTexture | undefined;

  return {
    ensure(width, height) {
      if (texture && texture.width === width && texture.height === height) return texture;
      texture?.destroy();
      texture = device.createTexture({
        size: { width, height },
        format: TARGET,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
      });
      return texture;
    },

    draw({ base, rects }, scale) {
      if (!texture) return;
      const { width, height } = texture;
      let count = 0;
      for (const r of rects) {
        if (count >= maxRects) break;
        // Whole device pixels, clipped to the texture: a band's edge falls on a pixel boundary, never across one.
        const x0 = Math.max(0, Math.round(r.x * scale));
        const y0 = Math.max(0, Math.round(r.y * scale));
        const x1 = Math.min(width, Math.round((r.x + r.width) * scale));
        const y1 = Math.min(height, Math.round((r.y + r.height) * scale));
        if (x1 <= x0 || y1 <= y0) continue;
        const o = count * INSTANCE_FLOATS;
        staging[o] = (x0 / width) * 2 - 1;
        staging[o + 1] = 1 - (y0 / height) * 2;
        staging[o + 2] = (x1 / width) * 2 - 1;
        staging[o + 3] = 1 - (y1 / height) * 2;
        staging[o + 4] = r.colour.r;
        staging[o + 5] = r.colour.g;
        staging[o + 6] = r.colour.b;
        staging[o + 7] = 1;
        count++;
      }
      if (count > 0) device.queue.writeBuffer(instances, 0, staging.buffer, 0, count * INSTANCE_FLOATS * 4);
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: texture.createView(),
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: { r: base.r, g: base.g, b: base.b, a: 1 },
          },
        ],
      });
      if (count > 0) {
        pass.setPipeline(pipeline);
        pass.setVertexBuffer(0, instances);
        pass.draw(6, count);
      }
      pass.end();
      device.queue.submit([encoder.finish()]);
    },

    async read() {
      if (!texture) return null;
      const { width, height } = texture;
      const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
      const buffer = device.createBuffer({
        size: bytesPerRow * height,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      const encoder = device.createCommandEncoder();
      encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, { width, height });
      device.queue.submit([encoder.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      const padded = new Uint8Array(buffer.getMappedRange());
      const data = new Uint8Array(width * height * 4);
      for (let y = 0; y < height; y++) {
        data.set(padded.subarray(y * bytesPerRow, y * bytesPerRow + width * 4), y * width * 4);
      }
      buffer.destroy();
      return { width, height, data };
    },

    destroy() {
      texture?.destroy();
      texture = undefined;
      instances.destroy();
    },
  };
}
