// The GPU side: adapter, device, the pipeline made from page.wgsl, the texture the page is copied into, and the one
// draw. It counts nothing and decides nothing: when to upload and when to draw is the caller's, and a failure is
// thrown for the caller to turn into a reason. Without it split from main.ts the page's wiring could not be read
// apart from the GPU's calls, and the shader's compile check would have nowhere to live.
import shaderSource from '../effects/page.wgsl?raw';
import { UNIFORM_FLOATS } from '../effects/uniforms';

export class RendererError extends Error {
  override name = 'RendererError';
}

export interface Renderer {
  readonly device: GPUDevice;
  /** The GPU's largest texture side, for sizing the grid. */
  readonly maxSide: number;
  /** Settles, with the device's own message, if the device is lost for any reason but `destroy()` below. */
  readonly lost: Promise<string>;
  /** Hands the renderer the canvas it draws on. Throws if the canvas will not give a WebGPU context. */
  attach(canvas: HTMLCanvasElement): void;
  /** Copies the element, as the browser last painted it, into the texture and tells the browser where it sits. */
  upload(element: Element): boolean;
  /** Draws the texture through the shader with these uniforms. False where there is nothing yet to draw. */
  draw(uniforms: Float32Array): boolean;
  destroy(): void;
}

export async function createRenderer(): Promise<Renderer> {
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

  try {
    const module = device.createShaderModule({ code: shaderSource });
    const info = await module.getCompilationInfo();
    const errors = info.messages.filter((m) => m.type === 'error');
    if (errors.length > 0) {
      throw new RendererError(
        `the shader did not compile: ${errors.map((m) => `line ${m.lineNum}: ${m.message}`).join('; ')}`,
      );
    }

    device.pushErrorScope('validation');
    const pipeline = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    });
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
    const invalid = await device.popErrorScope();
    if (invalid) throw new RendererError(`the pipeline was refused: ${invalid.message}`);

    let canvas: HTMLCanvasElement | undefined;
    let context: GPUCanvasContext | undefined;
    let texture: GPUTexture | undefined;
    let bindGroup: GPUBindGroup | undefined;

    function ensureTexture(width: number, height: number): void {
      if (texture && texture.width === width && texture.height === height) return;
      texture?.destroy();
      texture = device.createTexture({
        size: { width, height },
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: texture.createView() },
          { binding: 1, resource: sampler },
          { binding: 2, resource: { buffer: uniformBuffer } },
        ],
      });
    }

    return {
      device,
      maxSide: device.limits.maxTextureDimension2D,
      lost,

      attach(target) {
        const got = target.getContext('webgpu');
        if (!got) throw new RendererError('the canvas gave no WebGPU context');
        got.configure({ device, format, alphaMode: 'opaque' });
        canvas = target;
        context = got;
      },

      upload(element) {
        if (!canvas) throw new RendererError('upload before attach');
        const { width, height } = canvas;
        if (width < 1 || height < 1) return false;
        ensureTexture(width, height);
        if (!texture) return false;
        device.queue.drawElementImageToTexture({ source: element }, { texture, size: { width, height } });
        // Without this the browser would not know where the drawn page sits, and clicks, focus and the
        // accessibility tree would be aimed at where the canvas thinks the element is, which is nowhere.
        canvas.updateElementGeometry(element, { canvasTransform: new DOMMatrix() });
        return true;
      },

      draw(uniforms) {
        if (!context || !bindGroup) return false;
        if (uniforms.length !== UNIFORM_FLOATS) {
          throw new RendererError(`the uniform buffer holds ${UNIFORM_FLOATS} floats, not ${uniforms.length}`);
        }
        device.queue.writeBuffer(uniformBuffer, 0, uniforms.buffer, uniforms.byteOffset, uniforms.byteLength);
        const encoder = device.createCommandEncoder();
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
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
        return true;
      },

      destroy() {
        closing = true;
        texture?.destroy();
        texture = undefined;
        bindGroup = undefined;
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
