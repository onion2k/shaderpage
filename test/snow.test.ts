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
  GUST_FIRST,
  GUST_JITTER,
  GUST_LENGTH,
  GUST_PEAK,
  GUST_SLOT,
  LAND_BAND,
  LAND_CHANCE,
  LIFT_FROM,
  LIFT_FULL,
  MAX_BRUSH,
  MAX_WIND,
  POINTER_REACH,
  CALM_WIND,
  RADIUS_RANGE,
  REST_RANGE,
  SCROLL_UNIT,
  SIM_BYTES,
  SIM_OFFSETS,
  SNOW_CELL,
  SNOW_STEP,
  SPEED_RANGE,
  SWIRL_WAVES,
  WIND_CONSTANTS,
  breezeAt,
  createSnow,
  flakesFor,
  gustAt,
  gustLevel,
  pointerWind,
  windAt,
  initialFlakes,
  packSim,
  snowGrid,
} from '../src/effects/snow';
import { SETTINGS } from '../src/effects/settings';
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

describe('flakesFor with the Flakes setting (criterion 4)', () => {
  it('scales the setting, which is for a 1280 by 800 view, by area, within the caps', () => {
    expect(flakesFor(1280, 800, 3000)).toBe(3000);
    expect(flakesFor(640, 800, 3000)).toBe(1500);
    expect(flakesFor(2560, 1600, 3000)).toBe(FLAKES_MAX);
    expect(flakesFor(1280, 800, 6000)).toBe(6000);
    expect(flakesFor(100, 100, 300)).toBe(FLAKES_MIN);
    expect(flakesFor(1280, 800)).toBe(flakesFor(1280, 800, FLAKES));
  });
  it('has the setting reach the highest the cap allows, and no further', () => {
    const flakes = SETTINGS.snow.find((s) => s.name === 'flakes');
    expect(flakes?.min).toBe(FLAKES_MIN);
    expect(flakes?.max).toBe(FLAKES_MAX);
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
      gust: -140,
      size: 1.5,
      wind: 0.25,
      pointer: { x: 300, y: 200, vx: 900, vy: -50 },
    });
    expect(view.getFloat32(sim.fields.size.offset, true)).toBe(1.5);
    expect(view.getFloat32(sim.fields.wind.offset, true)).toBe(0.25);
    expect(view.getFloat32(sim.fields.view.offset, true)).toBe(1280);
    expect(view.getFloat32(sim.fields.view.offset + 4, true)).toBe(800);
    expect(view.getUint32(sim.fields.count.offset, true)).toBe(1500);
    expect(view.getUint32(sim.fields.step.offset, true)).toBe(7);
    expect(view.getFloat32(sim.fields.shift.offset, true)).toBe(-3);
    expect(view.getFloat32(sim.fields.shift.offset + 4, true)).toBe(-200);
    expect(view.getUint32(sim.fields.brushes.offset, true)).toBe(5);
    expect(view.getFloat32(sim.fields.radius.offset, true)).toBe(24);
    expect(view.getFloat32(sim.fields.gust.offset, true)).toBe(-140);
    expect(view.getFloat32(sim.fields.pointer.offset, true)).toBe(300);
    expect(view.getFloat32(sim.fields.pointer.offset + 4, true)).toBe(200);
    expect(view.getFloat32(sim.fields.pointer.offset + 8, true)).toBe(900);
    expect(view.getFloat32(sim.fields.pointer.offset + 12, true)).toBe(-50);
  });

  it('has the same Flake record in the step and in the draw, where the script writes it', () => {
    const a = structLayout(step, 'Flake');
    const b = structLayout(flakesWgsl, 'Flake');
    expect(b).toEqual(a);
    for (const name of ['pos', 'kick', 'timer', 'life', 'mode', 'gen', 'radius', 'speed', 'phase', 'vel']) {
      const offset = a.fields[name].offset / 4;
      const key = name === 'pos' ? 'x' : name === 'kick' ? 'kickX' : name === 'vel' ? 'vx' : name;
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

  it('has the wind’s numbers where the script says them, so that the shader’s wind is the script’s', () => {
    for (const [name, value] of Object.entries({
      GUST_FIRST,
      GUST_SLOT,
      GUST_JITTER,
      GUST_LENGTH_MIN: GUST_LENGTH.min,
      GUST_LENGTH_MAX: GUST_LENGTH.max,
      GUST_PEAK_MIN: GUST_PEAK.min,
      GUST_PEAK_MAX: GUST_PEAK.max,
      LIFT_FROM,
      LIFT_FULL,
      POINTER_REACH,
    })) {
      expect(constant(step, name), name).toBe(value);
    }
    for (const [name, value] of Object.entries(WIND_CONSTANTS)) {
      expect(constant(step, name), name).toBeCloseTo(value, 6);
    }
    expect(step).toMatch(/fn\s+wind_at/);
  });

  it('gives the swirl’s three waves the same direction, length, rate, phase and weight in both', () => {
    const waves = [...step.matchAll(/WAVES_(\w+)\s*=\s*array<f32,\s*3>\(([^)]*)\)/g)];
    expect(waves.map((m) => m[1]).sort()).toEqual(['ANGLE', 'LENGTH', 'PHASE', 'RATE', 'WEIGHT']);
    for (const m of waves) {
      const key = m[1].toLowerCase() as 'angle' | 'length' | 'phase' | 'rate' | 'weight';
      const values = m[2].split(',').map(Number);
      expect(values, m[1]).toHaveLength(3);
      SWIRL_WAVES.forEach((w, i) => expect(values[i], `${m[1]} ${i}`).toBeCloseTo(w[key], 6));
    }
  });

  it('draws a glint from the token, a four-point star, and shades each flake brighter toward the upper left', () => {
    expect(flakesWgsl).toMatch(/@vertex\s+fn\s+glint_vs/);
    expect(flakesWgsl).toMatch(/@fragment\s+fn\s+glint_fs/);
    expect(read('snow.wgsl')).toMatch(/tint2_at\(ip\)/);
    expect(flakesWgsl).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(read('snow.wgsl')).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(step).not.toMatch(/Math\.random|random\s*\(/i);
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

describe('the wind scale (settings: Wind ×0 to ×2)', () => {
  const most = SETTINGS.snow.find((s) => s.name === 'wind')?.max ?? 0;
  const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
  it('multiplies the whole wind at a place', () => {
    for (const [x, y, t] of [
      [10, 20, 3],
      [640, 400, 17.5],
      [300, 700, 61],
    ]) {
      const a = windAt(x, y, t, 0, 1);
      const b = windAt(x, y, t, 0, 0.5);
      expect(b.x).toBeCloseTo(a.x * 0.5, 9);
      expect(b.y).toBeCloseTo(a.y * 0.5, 9);
      const none = windAt(x, y, t, 0, 0);
      expect([none.x + 0, none.y + 0]).toEqual([0, 0]);
      expect(windAt(x, y, t)).toEqual(windAt(x, y, t, 0, 1));
    }
  });
  it('is bounded by MAX_WIND times the largest scale', () => {
    expect(most).toBe(2);
    let worst = 0;
    for (let t = 0; t < 600; t += 0.25)
      for (const [x, y] of [
        [0, 0],
        [640, 400],
        [333, 721],
      ])
        for (const held of [0, GUST_PEAK.max, -GUST_PEAK.max]) {
          const w = windAt(x, y, t, held, most);
          worst = Math.max(worst, Math.hypot(w.x, w.y));
        }
    expect(worst).toBeLessThanOrEqual(MAX_WIND * most);
    expect(worst).toBeGreaterThan(GUST_PEAK.max * most * 0.9);
  });
  it('is the same scale in the shader, on the whole of wind_at, and the plan carries it with the size and the glints', () => {
    expect(read('snow-step.wgsl')).toMatch(/return\s*\(breeze[^;]*\)\s*\*\s*sim\.wind\s*;/);
    expect(read('snow-step.wgsl')).toMatch(/f\.radius\s*\*\s*sim\.size/);
    const snow = createSnow();
    snow.reset(0, 0);
    expect(snow.plan(0, { x: 0, y: 0 }, 10, { size: 1.5, wind: 0.5, glints: 2 })).toMatchObject({
      size: 1.5,
      wind: 0.5,
      glints: 2,
    });
    expect(snow.plan(0.1, { x: 0, y: 0 }, 10)).toMatchObject({ size: 1, wind: 1, glints: 1 });
  });
  it('is read by the flakes’ draw: the size and the glints, from a uniform of its own', () => {
    expect(read('snow-flakes.wgsl')).toMatch(/var<uniform>\s+look\s*:\s*vec4f/);
    expect(read('snow-flakes.wgsl')).toMatch(/look\.x/);
    expect(read('snow-flakes.wgsl')).toMatch(/look\.y/);
  });
});

describe('the wind', () => {
  const places: [number, number][] = [
    [0, 0],
    [640, 400],
    [1280, 800],
    [333, 721],
    [-50, 900],
  ];
  const times = Array.from({ length: 2400 }, (_, i) => i * 0.25);

  it('is bounded: never more than MAX_WIND CSS px a second, anywhere, at any time, held gust or not', () => {
    let worst = 0;
    for (const t of times)
      for (const [x, y] of places)
        for (const held of [0, GUST_PEAK.max, -GUST_PEAK.max]) {
          const w = windAt(x, y, t, held);
          expect(Number.isFinite(w.x) && Number.isFinite(w.y)).toBe(true);
          worst = Math.max(worst, Math.hypot(w.x, w.y));
        }
    expect(worst).toBeLessThanOrEqual(MAX_WIND);
    expect(worst).toBeGreaterThan(GUST_PEAK.max * 0.9);
  });

  it('is smooth in time: a hundredth of a second moves it by under 7 CSS px a second', () => {
    for (const [x, y] of places)
      for (let t = 0; t < 120; t += 0.01) {
        const a = windAt(x, y, t);
        const b = windAt(x, y, t + 0.01);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(7);
      }
  });

  it('is smooth in space: a CSS pixel apart it differs by under 8 CSS px a second', () => {
    for (let t = 0; t < 120; t += 0.7)
      for (let x = 0; x < 1280; x += 37)
        for (let y = 0; y < 800; y += 53) {
          const a = windAt(x, y, t);
          const b = windAt(x + 1, y + 1, t);
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(8);
        }
  });

  it('is the same every time: a hash of the gust’s index, never Math.random', () => {
    const a = times.map((t) => windAt(200, 300, t));
    const b = times.map((t) => windAt(200, 300, t));
    expect(a).toEqual(b);
    expect(gustAt(3)).toEqual(gustAt(3));
  });

  it('eddies: at one moment in a gust the wind differs from place to place, and does not blow as one sheet', () => {
    const k = 2;
    const g = gustAt(k);
    const t = g.start + g.length / 2;
    const winds = [];
    for (let x = 0; x < 1280; x += 80) for (let y = 0; y < 800; y += 80) winds.push(windAt(x, y, t));
    const mean = winds.reduce((s, w) => s + w.x, 0) / winds.length;
    const spread = Math.sqrt(winds.reduce((s, w) => s + (w.x - mean) ** 2, 0) / winds.length);
    expect(spread, 'spread of the horizontal wind').toBeGreaterThan(10);
    const ys = winds.map((w) => w.y);
    expect(Math.max(...ys) - Math.min(...ys), 'the vertical wind swings both ways').toBeGreaterThan(20);
    expect(winds.some((w) => w.y < -5) && winds.some((w) => w.y > 5)).toBe(true);
  });

  it('has a breeze that changes slowly: under 3 CSS px a second over a second, and different over tens of seconds', () => {
    const xs: number[] = [];
    for (let t = 0; t < 120; t += 0.5) {
      const a = breezeAt(t);
      const b = breezeAt(t + 1);
      expect(Math.hypot(a.x - b.x, a.y - b.y), `at ${t}`).toBeLessThan(3);
      xs.push(a.x);
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(12);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(CALM_WIND);
    // It turns over in tens of seconds, not in a few.
    expect(Math.abs(breezeAt(10).x - breezeAt(0).x)).toBeLessThan(25);
  });

  it('has no gust while the clock is before the first one, and only the calm wind', () => {
    for (let t = 0; t < GUST_FIRST; t += 0.25) {
      expect(gustLevel(t), `at ${t}`).toBe(0);
      for (const [x, y] of places)
        expect(Math.hypot(windAt(x, y, t).x, windAt(x, y, t).y)).toBeLessThanOrEqual(CALM_WIND);
    }
    expect(gustAt(0).start).toBeGreaterThanOrEqual(GUST_FIRST);
  });

  it('has gusts every 6 to 15 s, each lasting 1.5 to 4 s, between the strengths, either way, one at a time', () => {
    const gusts = Array.from({ length: 400 }, (_, k) => gustAt(k));
    for (let k = 0; k < gusts.length; k++) {
      const g = gusts[k];
      expect(g.length).toBeGreaterThanOrEqual(GUST_LENGTH.min);
      expect(g.length).toBeLessThanOrEqual(GUST_LENGTH.max);
      expect(Math.abs(g.strength)).toBeGreaterThanOrEqual(GUST_PEAK.min);
      expect(Math.abs(g.strength)).toBeLessThanOrEqual(GUST_PEAK.max);
      if (k > 0) {
        const gap = g.start - gusts[k - 1].start;
        expect(gap, `gap before gust ${k}`).toBeGreaterThanOrEqual(6);
        expect(gap, `gap before gust ${k}`).toBeLessThanOrEqual(15);
        expect(g.start, 'one at a time').toBeGreaterThan(gusts[k - 1].start + gusts[k - 1].length);
      }
    }
    expect(gusts.some((g) => g.strength > 0) && gusts.some((g) => g.strength < 0)).toBe(true);
    // The slots add up as the constants say.
    expect(GUST_SLOT - GUST_JITTER).toBeGreaterThanOrEqual(6);
    expect(GUST_SLOT + GUST_JITTER).toBeLessThanOrEqual(15);
    expect(GUST_SLOT).toBeGreaterThan(GUST_JITTER + GUST_LENGTH.max);
  });

  it('puts the gust’s level at its strength at its middle and nothing outside it', () => {
    const g = gustAt(5);
    expect(gustLevel(g.start + g.length / 2)).toBeCloseTo(g.strength, 6);
    expect(gustLevel(g.start - 0.01)).toBe(0);
    expect(gustLevel(g.start + g.length + 0.01)).toBe(0);
    expect(Math.abs(gustLevel(g.start + g.length * 0.1))).toBeLessThan(Math.abs(g.strength) * 0.15);
  });

  it('blows with the gust’s sign at its middle, and a held gust blows at its own strength without waiting for the timeline', () => {
    const g = gustAt(4);
    const t = g.start + g.length / 2;
    let sum = 0;
    for (let x = 0; x < 1280; x += 40) for (let y = 0; y < 800; y += 40) sum += windAt(x, y, t).x;
    expect(Math.sign(sum)).toBe(Math.sign(g.strength));
    let held = 0;
    for (let x = 0; x < 1280; x += 40) for (let y = 0; y < 800; y += 40) held += windAt(x, y, 0.1, 150).x;
    expect(held / (32 * 20)).toBeGreaterThan(100);
    let heldBack = 0;
    for (let x = 0; x < 1280; x += 40) for (let y = 0; y < 800; y += 40) heldBack += windAt(x, y, 0.1, -150).x;
    expect(heldBack / (32 * 20)).toBeLessThan(-100);
  });

  it('lifts resting flakes only in a strong gust: the lift starts under the strongest gusts and well above the breeze', () => {
    expect(LIFT_FROM).toBeGreaterThan(CALM_WIND * 3);
    expect(LIFT_FULL).toBeGreaterThan(LIFT_FROM);
    expect(LIFT_FULL).toBeLessThanOrEqual(GUST_PEAK.max);
    expect(LIFT_FROM).toBeLessThan(GUST_PEAK.max);
  });
});

describe('the pointer’s wind', () => {
  it('blows along the pointer’s velocity, strongest at the pointer, gone at 80 CSS px', () => {
    const at = { x: 400, y: 300, vx: 1200, vy: 0 };
    const near = pointerWind(410, 300, at);
    const far = pointerWind(400 + POINTER_REACH * 0.6, 300, at);
    expect(near.x).toBeGreaterThan(far.x);
    expect(far.x).toBeGreaterThan(0);
    expect(pointerWind(400 + POINTER_REACH, 300, at)).toEqual({ x: 0, y: 0 });
    expect(pointerWind(400, 300 + 200, at)).toEqual({ x: 0, y: 0 });
    expect(Math.abs(near.y)).toBe(0);
  });

  it('is bounded however fast the pointer goes, and nothing when it is still', () => {
    const fast = pointerWind(400, 300, { x: 400, y: 300, vx: 50000, vy: -50000 });
    expect(Math.hypot(fast.x, fast.y)).toBeLessThanOrEqual(MAX_WIND);
    expect(pointerWind(400, 300, { x: 400, y: 300, vx: 0, vy: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('is read from the brush: the plan carries where the pointer is and how fast it is going', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    expect(snow.plan(0.05, { x: 0, y: 0 }, 100).pointer).toEqual({ x: 0, y: 0, vx: 0, vy: 0 });
    snow.brush({ x: 100, y: 100 }, 0.1);
    snow.brush({ x: 140, y: 100 }, 0.12);
    snow.brush({ x: 180, y: 100 }, 0.14);
    const p = snow.plan(0.15, { x: 0, y: 0 }, 100).pointer;
    expect(p.x).toBe(180);
    expect(p.vx).toBeGreaterThan(1000);
    expect(p.vx).toBeLessThan(2500);
    expect(Math.abs(p.vy)).toBeLessThan(1);
    // Gone still: no wind from a pointer that stopped.
    expect(snow.plan(0.6, { x: 0, y: 0 }, 100).pointer.vx).toBe(0);
  });

  it('has no wind from a pointer that left, nor from a move with no time between its readings', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    snow.brush({ x: 100, y: 100 }, 0.1);
    snow.brush({ x: 200, y: 100 }, 0.1);
    expect(snow.plan(0.11, { x: 0, y: 0 }, 100).pointer.vx).toBe(0);
    snow.brush({ x: 100, y: 100 }, 0.12);
    snow.brush({ x: 160, y: 100 }, 0.13);
    snow.leave();
    expect(snow.plan(0.14, { x: 0, y: 0 }, 100).pointer.vx).toBe(0);
  });
});

describe('a held gust', () => {
  it('is in the plan until it is let go', () => {
    const snow = createSnow();
    snow.reset(0, 0);
    snow.plan(0, { x: 0, y: 0 }, 100);
    expect(snow.plan(0.1, { x: 0, y: 0 }, 100).gust).toBe(0);
    snow.hold(140);
    expect(snow.plan(0.2, { x: 0, y: 0 }, 100).gust).toBe(140);
    snow.hold(null);
    expect(snow.plan(0.3, { x: 0, y: 0 }, 100).gust).toBe(0);
  });
});
