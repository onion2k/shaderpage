// The garden's GPU module: one texture, a byte a cell, of how far each place of the page has grown (src/effects/garden.ts
// keeps the grid; this only copies it). It has no compute pass: garden.wgsl draws the moss, the sprouts and the flowers
// from the texture alone. The rows that changed are written each frame; a module made afresh (the effect chosen again,
// effects turned on again, the view resized) writes the whole grid first, so that what grew is drawn at once.
import { GARDEN_CELL, type GardenPlan } from '../effects/garden';
import { cached, type SimGpu, type SimKit } from './sim-gpu';

const layout = cached((device) =>
  device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }],
  }),
);

/** A rectangle of the page, CSS pixels. */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a test is told of each rectangle: the most and the mean growth in it, 0..1. */
export interface GardenReport {
  cols: number;
  rows: number;
  rects: { max: number; mean: number }[];
}

export const gardenKit: SimKit = {
  layout,

  build() {
    return Promise.resolve({ built: null });
  },

  make(env): SimGpu {
    const { device } = env;
    let texture: GPUTexture | undefined;
    let group: GPUBindGroup | undefined;
    let cols = 0;
    let rows = 0;
    let latest: GardenPlan | undefined;

    /** Makes the texture for a grid of this size; says whether it was made. */
    function ensure(width: number, height: number): boolean {
      if (texture && width === cols && height === rows) return false;
      texture?.destroy();
      cols = width;
      rows = height;
      texture = device.createTexture({
        size: { width, height },
        format: 'r8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      group = device.createBindGroup({
        layout: layout(device),
        entries: [{ binding: 0, resource: texture.createView() }],
      });
      return true;
    }
    ensure(1, 1);

    return {
      bind(pass) {
        if (group) pass.setBindGroup(2, group);
      },
      fit() {},
      derive() {},
      run(plan) {
        if (plan.kind !== 'garden') return;
        const fresh = ensure(plan.cols, plan.rows) || !latest;
        latest = plan;
        const [from, to] = fresh ? [0, plan.rows] : (plan.dirty ?? [0, 0]);
        if (!texture || to <= from) return;
        device.queue.writeTexture(
          { texture, origin: { x: 0, y: from } },
          plan.cells,
          { offset: from * plan.cols, bytesPerRow: plan.cols, rowsPerImage: to - from },
          { width: plan.cols, height: to - from },
        );
      },
      /** `{ garden: rects }` in page CSS pixels: the growth in each, from the grid last written. */
      read(request) {
        const rects = (request as { garden?: Rect[] }).garden;
        if (!rects || !latest) return Promise.resolve(null);
        const plan = latest;
        const report: GardenReport = {
          cols: plan.cols,
          rows: plan.rows,
          rects: rects.map((r) => {
            const x0 = Math.max(0, Math.floor(r.x / GARDEN_CELL));
            const x1 = Math.min(plan.cols, Math.ceil((r.x + r.width) / GARDEN_CELL));
            const y0 = Math.max(0, Math.floor(r.y / GARDEN_CELL));
            const y1 = Math.min(plan.rows, Math.ceil((r.y + r.height) / GARDEN_CELL));
            let max = 0;
            let sum = 0;
            let n = 0;
            for (let y = y0; y < y1; y++)
              for (let x = x0; x < x1; x++) {
                const v = plan.cells[y * plan.cols + x] / 255;
                max = Math.max(max, v);
                sum += v;
                n++;
              }
            return { max, mean: n > 0 ? sum / n : 0 };
          }),
        };
        return Promise.resolve(report);
      },
      destroy() {
        texture?.destroy();
        texture = undefined;
        group = undefined;
      },
    };
  },
};
