// Snow's script side (plans/shader-effects.md, part 6, criterion 8; rebuilt as soft flakes at Chris's asking, 2026-11-28):
// the flakes a view holds and how they start, the fixed steps a clock reading holds, the page's move in CSS pixels
// with the remainder carried, and the brush's path. The rules the flakes are stepped by are in snow-step.wgsl and are
// held by smoke/effects.spec.ts; this holds the numbers they are handed and that the two files agree.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BRUSH_RADIUS,
  FADE_SECONDS,
  FLAKES,
  FLAKES_MAX,
  FLAKES_MIN,
  FLAKES_VIEW,
  FLAKE_BYTES,
  FLAKE_FLOATS,
  FLAKE_OFFSETS,
  LAND_BAND,
  LAND_CHANCE,
  MAX_BRUSH,
  RADIUS_RANGE,
  REST_RANGE,
  SCROLL_UNIT,
  SIM_BYTES,
  SIM_OFFSETS,
  SNOW_CELL,
  SNOW_STEP,
  SPEED_RANGE,
  createSnow,
  flakesFor,
  initialFlakes,
  packSim,
  snowGrid,
} from '../src/effects/snow';
import { structLayout } from './wgsl-layout';

describe('the numbers Chris’s snow is given', () => {
  it('has 1,500 flakes of radius 2 to 4 CSS px, falling 40 to 100 px a second, resting 6 to 12 s and fading for 1 s', () => {
    expect(FLAKES).toBe(1500);
    expect(RADIUS_RANGE).toEqual({ min: 2, max: 4 });
    expect(SPEED_RANGE).toEqual({ min: 40, max: 100 });
    expect(REST_RANGE).toEqual({ min: 6, max: 12 });
    expect(FADE_SECONDS).toBe(1);
  });

  it('lands a flake within 3 px of a surface, with an even chance a step, and brushes 24 px', () => {
    expect(LAND_BAND).toBe(3);
    expect(LAND_CHANCE).toBe(0.5);
    expect(BRUSH_RADIUS).toBe(24);
  });

  it('steps sixty times a second, over a solid grid of 1 CSS px cells', () => {
    expect(SNOW_STEP).toBeCloseTo(1 / 60, 12);
    expect(SNOW_CELL).toBe(1);
  });
});

describe('flakesFor', () => {
  it('is 1,500 at 1280 by 800, as water’s pool is 16,000', () => {
    expect(flakesFor(FLAKES_VIEW.width, FLAKES_VIEW.height)).toBe(1500);
    expect(flakesFor(1280, 800)).toBe(1500);
  });

  it('follows the view’s area', () => {
    expect(flakesFor(2560, 1600)).toBe(6000);
    expect(flakesFor(1280, 400)).toBe(750);
    expect(flakesFor(640, 800)).toBe(750);
  });

  it('is never fewer than FLAKES_MIN nor more than FLAKES_MAX', () => {
    expect(flakesFor(100, 100)).toBe(FLAKES_MIN);
    expect(flakesFor(0, 0)).toBe(FLAKES_MIN);
    expect(flakesFor(20000, 20000)).toBe(FLAKES_MAX);
  });
});

describe('snowGrid', () => {
  it('is the solid grid: the view in cells of 1 CSS px, rounded up', () => {
    expect(snowGrid(1280, 800, 8192)).toEqual({ width: 1280, height: 800 });
    expect(snowGrid(1280.5, 800.2, 8192)).toEqual({ width: 1281, height: 801 });
    expect(snowGrid(320, 640, 8192)).toEqual({ width: 320, height: 640 });
  });

  it('is clamped to the GPU’s largest texture, as the canvas grid is', () => {
    expect(snowGrid(20000, 800, 4096)).toEqual({ width: 4096, height: 800 });
    expect(snowGrid(1280, 20000, 4096)).toEqual({ width: 1280, height: 4096 });
  });

  it('is never empty', () => {
    expect(snowGrid(0, 0, 8192)).toEqual({ width: 1, height: 1 });
  });
});

describe('initialFlakes', () => {
  const view = { width: 1280, height: 800 };
  const flakes = initialFlakes(1500, view.width, view.height);
  const at = (i: number, field: keyof typeof FLAKE_OFFSETS) => flakes[i * FLAKE_FLOATS + FLAKE_OFFSETS[field]];

  it('is one record of FLAKE_FLOATS floats a flake', () => {
    expect(flakes).toHaveLength(1500 * FLAKE_FLOATS);
    expect(FLAKE_BYTES).toBe(FLAKE_FLOATS * 4);
  });

  it('gives each flake a radius of 2 to 4, a fall of 40 to 100 a second, a place in the view, and starts it falling', () => {
    for (let i = 0; i < 1500; i++) {
      expect(at(i, 'radius')).toBeGreaterThanOrEqual(RADIUS_RANGE.min);
      expect(at(i, 'radius')).toBeLessThanOrEqual(RADIUS_RANGE.max);
      expect(at(i, 'speed')).toBeGreaterThanOrEqual(SPEED_RANGE.min);
      expect(at(i, 'speed')).toBeLessThanOrEqual(SPEED_RANGE.max);
      expect(at(i, 'x')).toBeGreaterThanOrEqual(0);
      expect(at(i, 'x')).toBeLessThan(view.width);
      expect(at(i, 'y')).toBeGreaterThanOrEqual(0);
      expect(at(i, 'y')).toBeLessThan(view.height);
      expect(flakes[i * FLAKE_FLOATS + FLAKE_OFFSETS.mode]).toBe(0);
    }
  });

  it('makes each flake its own size, so that the sizes run across the whole range', () => {
    const radii = Array.from({ length: 1500 }, (_, i) => at(i, 'radius'));
    expect(new Set(radii).size).toBeGreaterThan(1000);
    expect(Math.min(...radii)).toBeLessThan(2.1);
    expect(Math.max(...radii)).toBeGreaterThan(3.9);
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    expect(mean).toBeGreaterThan(2.9);
    expect(mean).toBeLessThan(3.1);
  });

  it('spreads the flakes over the view, so that the snow is already falling when it is first drawn', () => {
    const rows = new Array<number>(8).fill(0);
    for (let i = 0; i < 1500; i++) rows[Math.floor((at(i, 'y') / view.height) * 8)]++;
    for (const n of rows) expect(n).toBeGreaterThan(120);
  });

  it('is the same every time: chance is a hash of the flake’s index, never Math.random', () => {
    expect(initialFlakes(1500, 1280, 800)).toEqual(flakes);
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

  it('carries the part of a step that a reading left over, so a run of short frames loses none', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    let steps = 0;
    for (let i = 1; i <= 100; i++) steps += snow.plan(i * 0.01, { x: 0, y: 0 }, 100).steps;
    expect(steps).toBe(60);
  });

  it('holds the steps to the limit it is given, so a hidden tab does not catch up', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 6);
    expect(snow.plan(60, { x: 0, y: 0 }, 6).steps).toBe(6);
  });

  it('starts again from step 0 when reset', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.plan(1, { x: 0, y: 0 }, 100);
    snow.reset(0, 0);
    snow.plan(5, { x: 0, y: 0 }, 100);
    expect(snow.plan(5.5, { x: 0, y: 0 }, 100).first).toBe(0);
  });

  it('moves the resting flakes with the page: 200 px of scroll is 200 CSS px up, exactly', () => {
    const snow = createSnow();
    snow.reset(0, 300);
    snow.plan(0, { x: 0, y: 300 }, 100);
    expect(snow.plan(0.1, { x: 0, y: 500 }, 100).shift).toEqual({ x: 0, y: -200 });
    // Nothing more until the page moves again.
    expect(snow.plan(0.2, { x: 0, y: 500 }, 100).shift).toEqual({ x: 0, y: 0 });
  });

  it('carries the part of a unit that a scroll left, so scrolling a pixel at a time loses none', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    let moved = 0;
    let top = 0;
    for (let i = 1; i <= 100; i++) {
      top = i * 0.3;
      moved += snow.plan(i / 100, { x: 0, y: top }, 100).shift.y;
    }
    // Every bit of the 30 px is accounted for, to within the one unit that is still being carried.
    expect(Math.abs(moved + top)).toBeLessThan(SCROLL_UNIT);
    expect(moved).toBeLessThan(0);
  });

  it('says nothing of a brush where there was none', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([]);
  });
});

describe('the brush', () => {
  it('is in CSS pixels, 24 to the radius, and is handed over once', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 60 });
    const plan = snow.plan(0.1, { x: 0, y: 0 }, 100);
    expect(plan.radius).toBe(BRUSH_RADIUS);
    expect(plan.brush).toEqual([{ x: 100, y: 60 }]);
    expect(snow.plan(0.2, { x: 0, y: 0 }, 100).brush).toEqual([]);
  });

  it('covers the whole path of a quick sweep, with no point more than a radius from the next', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 200 });
    snow.brush({ x: 900, y: 200 });
    const { brush, radius } = snow.plan(0.1, { x: 0, y: 0 }, 100);
    let last = { x: 100, y: 200 };
    for (const p of brush.slice(1)) {
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThanOrEqual(radius + 1e-9);
      last = p;
    }
    expect(brush[brush.length - 1]).toEqual({ x: 900, y: 200 });
  });

  it('does not join the last place of the pointer to the next after it has left the page', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 200 });
    snow.leave();
    snow.brush({ x: 900, y: 200 });
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([
      { x: 100, y: 200 },
      { x: 900, y: 200 },
    ]);
  });

  it('keeps a brush that came while no step was due, for the next frame that has one', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 20, y: 20 });
    // Under one step has passed, so nothing runs and the brush is not spent.
    expect(snow.plan(0.001, { x: 0, y: 0 }, 100).steps).toBe(0);
    expect(snow.plan(0.001, { x: 0, y: 0 }, 100).brush).toEqual([{ x: 20, y: 20 }]);
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).brush).toEqual([{ x: 20, y: 20 }]);
  });

  it('holds at most MAX_BRUSH points to a frame, keeping the newest', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    for (let i = 0; i < MAX_BRUSH * 3; i++) snow.brush({ x: 1000 + i * 30, y: 20 });
    const { brush } = snow.plan(0.1, { x: 0, y: 0 }, 100);
    expect(brush).toHaveLength(MAX_BRUSH);
    expect(brush[brush.length - 1].x).toBe(1000 + (MAX_BRUSH * 3 - 1) * 30);
  });
});

describe('the shaders and the script agree (criterion 13: each compute pass’s struct)', () => {
  const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
  const step = read('snow-step.wgsl');
  const flakesWgsl = read('snow-flakes.wgsl');
  const constant = (text: string, name: string): number => {
    const found = new RegExp(`const\\s+${name}\\s*(?::\\s*\\w+)?\\s*=\\s*([-0-9.]+)\\s*;`).exec(text);
    if (!found) throw new Error(`no const ${name}`);
    return Number(found[1]);
  };
  const sim = structLayout(step, 'Sim');

  it('holds as many brush points as the shader’s array does', () => {
    expect(step).toMatch(new RegExp(`array<vec4f,\\s*${MAX_BRUSH}>`));
  });

  it('has each field of Sim where the script writes it', () => {
    for (const name of Object.keys(SIM_OFFSETS) as (keyof typeof SIM_OFFSETS)[]) {
      expect(sim.fields[name].offset, name).toBe(SIM_OFFSETS[name]);
    }
    expect(Object.keys(sim.fields)).toHaveLength(Object.keys(SIM_OFFSETS).length);
    expect(sim.size).toBe(SIM_BYTES);
  });

  it('packs a step where the struct says: the view, the count, the step, the shift, the brush', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      width: 1280,
      height: 800,
      count: 1500,
      step: 7,
      shift: { x: -3, y: -200 },
      brushes: 5,
      radius: 24,
    });
    expect(view.getFloat32(sim.fields.view.offset, true)).toBe(1280);
    expect(view.getFloat32(sim.fields.view.offset + 4, true)).toBe(800);
    expect(view.getUint32(sim.fields.count.offset, true)).toBe(1500);
    expect(view.getUint32(sim.fields.step.offset, true)).toBe(7);
    expect(view.getFloat32(sim.fields.shift.offset, true)).toBe(-3);
    expect(view.getFloat32(sim.fields.shift.offset + 4, true)).toBe(-200);
    expect(view.getUint32(sim.fields.brushes.offset, true)).toBe(5);
    expect(view.getFloat32(sim.fields.radius.offset, true)).toBe(24);
  });

  it('has the same Flake record in the step and in the draw, where the script writes it', () => {
    const a = structLayout(step, 'Flake');
    const b = structLayout(flakesWgsl, 'Flake');
    expect(b).toEqual(a);
    for (const name of ['pos', 'kick', 'timer', 'life', 'mode', 'gen', 'radius', 'speed', 'phase']) {
      const offset = a.fields[name].offset / 4;
      const key = name === 'pos' ? 'x' : name === 'kick' ? 'kickX' : name;
      expect(FLAKE_OFFSETS[key as keyof typeof FLAKE_OFFSETS], name).toBe(offset);
    }
    expect(a.size).toBe(FLAKE_BYTES);
  });

  it('has the rules’ numbers where the script says them', () => {
    expect(constant(step, 'LAND_BAND')).toBe(LAND_BAND);
    expect(constant(step, 'LAND_CHANCE')).toBe(LAND_CHANCE);
    expect(constant(step, 'FADE_SECONDS')).toBe(FADE_SECONDS);
    expect(constant(step, 'REST_MIN')).toBe(REST_RANGE.min);
    expect(constant(step, 'REST_MAX')).toBe(REST_RANGE.max);
    expect(constant(step, 'CELL')).toBe(SNOW_CELL);
    expect(constant(step, 'DT')).toBeCloseTo(SNOW_STEP, 6);
    expect(constant(flakesWgsl, 'FADE_SECONDS')).toBe(FADE_SECONDS);
  });

  it('draws each flake as an instanced quad into a layer, and every chance is a hash of the flake and the step', () => {
    expect(flakesWgsl).toMatch(/@vertex\s+fn\s+flake_vs/);
    expect(flakesWgsl).toMatch(/@fragment\s+fn\s+flake_fs/);
    expect(step).toMatch(/chance\(/);
    expect(step).not.toMatch(/random\s*\(/i);
  });

  it('has none of the falling-sand grid left: no Margolus step, no body-text one-cell rule', () => {
    expect(step).not.toMatch(/margolus|parity|shallow|melt/i);
    expect(read('solid.wgsl')).not.toMatch(/shallow|KIND_TEXT|MODE_SNOW/);
    expect(read('snow.wgsl')).not.toMatch(/occupied|cover\(/);
  });
});
