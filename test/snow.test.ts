// Snow's script side (plans/shader-effects.md, part 6, criterion 8): the grid in cells, the steps a clock reading
// holds, the scroll as whole cells with the remainder carried, and the brush's path in cells. The rules the grid is
// stepped by are in snow-step.wgsl and are held by smoke/effects.spec.ts; this holds the numbers they are handed.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BRUSH_RADIUS,
  MAX_BRUSH,
  MELT_STEPS,
  SIM_BYTES,
  SIM_OFFSETS,
  SNOW_CELL,
  SNOW_MELT,
  SNOW_STEP,
  createSnow,
  packSim,
  snowGrid,
} from '../src/effects/snow';
import { structLayout } from './wgsl-layout';

describe('the numbers the plan gives snow', () => {
  it('has cells of 2 CSS px, a brush of 24 CSS px and a melt of 25 s after settling', () => {
    expect(SNOW_CELL).toBe(2);
    expect(BRUSH_RADIUS).toBe(24);
    expect(SNOW_MELT).toBe(25);
    expect(MELT_STEPS * SNOW_STEP).toBeCloseTo(25, 6);
    expect(MELT_STEPS).toBe(1500);
  });
});

describe('snowGrid', () => {
  it('is the view in cells of 2 CSS px, rounded up', () => {
    expect(snowGrid(1280, 800, 8192)).toEqual({ width: 640, height: 400 });
    expect(snowGrid(1281, 801, 8192)).toEqual({ width: 641, height: 401 });
    expect(snowGrid(320, 640, 8192)).toEqual({ width: 160, height: 320 });
  });

  it('is clamped to the GPU’s largest texture, as the canvas grid is', () => {
    expect(snowGrid(20000, 800, 4096)).toEqual({ width: 4096, height: 400 });
    expect(snowGrid(1280, 20000, 4096)).toEqual({ width: 640, height: 4096 });
  });

  it('is never empty', () => {
    expect(snowGrid(0, 0, 8192)).toEqual({ width: 1, height: 1 });
  });
});

describe('the plan for a frame', () => {
  it('takes no step at the first reading, and whole steps after it', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    expect(snow.plan(10, { x: 0, y: 0 }, 100).steps).toBe(0);
    const plan = snow.plan(10.5, { x: 0, y: 0 }, 100);
    expect(plan.kind).toBe('snow');
    expect(plan.steps).toBe(30);
    expect(plan.first).toBe(0);
    expect(snow.plan(11, { x: 0, y: 0 }, 100).first).toBe(30);
  });

  it('holds the steps to the limit it is given, so a hidden tab does not catch up', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 6);
    expect(snow.plan(60, { x: 0, y: 0 }, 6).steps).toBe(6);
  });

  it('moves the settled snow with the page: 200 px of scroll is 100 cells up, within a cell', () => {
    const snow = createSnow();
    snow.reset(0, 300);
    snow.plan(0, { x: 0, y: 300 }, 100);
    expect(snow.plan(0.1, { x: 0, y: 500 }, 100).shift).toEqual({ x: 0, y: -100 });
    // Nothing more until the page moves again.
    expect(snow.plan(0.2, { x: 0, y: 500 }, 100).shift).toEqual({ x: 0, y: 0 });
  });

  it('carries the part of a cell that a scroll left, so scrolling a pixel at a time loses none', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    let cells = 0;
    for (let top = 1; top <= 101; top++) cells += snow.plan(top / 100, { x: 0, y: top }, 100).shift.y;
    expect(cells).toBe(-50);
  });

  it('says nothing of a brush where there was none', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([]);
  });
});

describe('the brush', () => {
  it('is in cells, 12 of them to the radius, and is handed over once', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 60 });
    const plan = snow.plan(0.1, { x: 0, y: 0 }, 100);
    expect(plan.radius).toBe(BRUSH_RADIUS / SNOW_CELL);
    expect(plan.brush).toEqual([{ x: 50, y: 30 }]);
    expect(snow.plan(0.2, { x: 0, y: 0 }, 100).brush).toEqual([]);
  });

  it('covers the whole path of a quick sweep, with no point more than a radius from the next', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 200 });
    snow.brush({ x: 900, y: 200 });
    const { brush, radius } = snow.plan(0.1, { x: 0, y: 0 }, 100);
    let last = { x: 50, y: 100 };
    for (const p of brush.slice(1)) {
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThanOrEqual(radius + 1e-9);
      last = p;
    }
    expect(brush[brush.length - 1]).toEqual({ x: 450, y: 100 });
  });

  it('does not join the last place of the pointer to the next after it has left the page', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 200 });
    snow.leave();
    snow.brush({ x: 900, y: 200 });
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([
      { x: 50, y: 100 },
      { x: 450, y: 100 },
    ]);
  });

  it('keeps a brush that came while no step was due, for the next frame that has one', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 20, y: 20 });
    // Under one step has passed, so nothing runs and the brush is not spent.
    expect(snow.plan(0.001, { x: 0, y: 0 }, 100).steps).toBe(0);
    expect(snow.plan(0.001, { x: 0, y: 0 }, 100).brush).toEqual([{ x: 10, y: 10 }]);
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([{ x: 10, y: 10 }]);
  });

  it('holds at most MAX_BRUSH points to a frame, keeping the newest', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    for (let i = 0; i < MAX_BRUSH * 3; i++) snow.brush({ x: 1000 + i * 30, y: 20 });
    const { brush } = snow.plan(0.1, { x: 0, y: 0 }, 100);
    expect(brush).toHaveLength(MAX_BRUSH);
    expect(brush[brush.length - 1].x).toBe((1000 + (MAX_BRUSH * 3 - 1) * 30) / 2);
  });
});

describe('the shader and the script agree (criterion 13: each compute pass’s struct)', () => {
  const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
  const wgsl = read('snow-step.wgsl');
  const layout = structLayout(wgsl, 'Sim');

  it('holds as many brush points as the shader’s array does', () => {
    expect(wgsl).toMatch(new RegExp(`array<vec4f,\\s*${MAX_BRUSH}>`));
  });

  it('has each field of Sim where the script writes it', () => {
    expect(layout.fields.grid.offset).toBe(SIM_OFFSETS.grid);
    expect(layout.fields.step.offset).toBe(SIM_OFFSETS.step);
    expect(layout.fields.parity.offset).toBe(SIM_OFFSETS.parity);
    expect(layout.fields.shift.offset).toBe(SIM_OFFSETS.shift);
    expect(layout.fields.brushes.offset).toBe(SIM_OFFSETS.brushes);
    expect(layout.fields.melt.offset).toBe(SIM_OFFSETS.melt);
    expect(layout.fields.radius.offset).toBe(SIM_OFFSETS.radius);
    expect(layout.fields.spawn.offset).toBe(SIM_OFFSETS.spawn);
    expect(Object.keys(layout.fields)).toHaveLength(Object.keys(SIM_OFFSETS).length);
    expect(layout.size).toBe(SIM_BYTES);
  });

  it('packs a step where the struct says: the grid, the step and its parity, the shift, the brush and the melt', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, { width: 640, height: 400, step: 7, shift: { x: -3, y: -100 }, brushes: 5, radius: 12 });
    expect(view.getUint32(layout.fields.grid.offset, true)).toBe(640);
    expect(view.getUint32(layout.fields.grid.offset + 4, true)).toBe(400);
    expect(view.getUint32(layout.fields.step.offset, true)).toBe(7);
    expect(view.getUint32(layout.fields.parity.offset, true)).toBe(1);
    expect(view.getInt32(layout.fields.shift.offset, true)).toBe(-3);
    expect(view.getInt32(layout.fields.shift.offset + 4, true)).toBe(-100);
    expect(view.getUint32(layout.fields.brushes.offset, true)).toBe(5);
    expect(view.getUint32(layout.fields.melt.offset, true)).toBe(MELT_STEPS);
    expect(view.getFloat32(layout.fields.radius.offset, true)).toBe(12);
    expect(view.getFloat32(layout.fields.spawn.offset, true)).toBeGreaterThan(0);
  });

  it('draws in cells of the size the script uses, and every chance is a hash of place and step', () => {
    expect(read('snow.wgsl')).toMatch(new RegExp(`const\\s+CELL\\s*(:\\s*f32)?\\s*=\\s*${SNOW_CELL}\\.0\\s*;`));
    expect(wgsl).toMatch(/chance\(/);
    expect(wgsl).not.toMatch(/random/i);
  });
});
