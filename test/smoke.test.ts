// Smoke and fire's script side (plans/shader-effects.md, part 7, criteria 6 and 10): the grid in cells of 4 CSS px,
// the fuel lines in cells, how many steps a clock reading holds, the page's move in whole cells, and the pointer's
// stir and gust in cells. The fluid's own rules are in smoke-step.wgsl and are held by smoke/effects.spec.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Block } from '../src/effects/boxes';
import {
  GUST_POWER,
  HELD_POWER,
  JACOBI,
  MAX_GUSTS,
  MAX_STIR,
  SIM_BYTES,
  SIM_OFFSETS,
  SMOKE_CELL,
  SMOKE_STEP,
  STIR_SPEED_MAX,
  createSmoke,
  fuelCells,
  packSim,
  smokeGrid,
} from '../src/effects/smoke';
import { structLayout } from './wgsl-layout';

const none: never[] = [];

describe('the numbers the plan gives smoke', () => {
  it('has cells of 4 CSS px, a quarter of a 1280 px view across, and about 20 pressure iterations', () => {
    expect(SMOKE_CELL).toBe(4);
    expect(SMOKE_STEP).toBeCloseTo(1 / 60, 9);
    expect(JACOBI).toBe(20);
    // An even number, so that the pressure the iterations end on is the one they began in.
    expect(JACOBI % 2).toBe(0);
  });
});

describe('smokeGrid', () => {
  it('is the view in cells of 4 CSS px, rounded up, and never empty', () => {
    expect(smokeGrid(1280, 800, 8192)).toEqual({ width: 320, height: 200 });
    expect(smokeGrid(1282, 801, 8192)).toEqual({ width: 321, height: 201 });
    expect(smokeGrid(0, 0, 8192)).toEqual({ width: 1, height: 1 });
  });
  it('is clamped to the GPU’s largest texture', () => {
    expect(smokeGrid(40000, 800, 4096)).toEqual({ width: 4096, height: 200 });
  });
});

describe('fuelCells', () => {
  const heading = (y: number, x = 64, w = 400, h = 60): Block => ({ kind: 'heading', x, y, width: w, height: h });

  it('is the box of each heading, in cells of the view: the flames rise from the letters inside it', () => {
    const [cell] = fuelCells([heading(500)], 300, 600);
    expect(cell.x1).toBe(16);
    expect(cell.x2).toBe(116);
    // 200 CSS px down the view, in cells, to the box's top and 60 further to its bottom.
    expect(cell.y1).toBe(50);
    expect(cell.y2).toBe(65);
  });

  it('is made of headings only: nothing else burns', () => {
    const others = (['card', 'button', 'details', 'form', 'rule', 'text'] as const).map((kind): Block => ({
      kind,
      x: 0,
      y: 100,
      width: 300,
      height: 40,
    }));
    expect(fuelCells(others, 0, 800)).toEqual([]);
  });

  it('keeps only the headings in the view, with a little to spare, and at most eight, the nearest the top first', () => {
    const headings = Array.from({ length: 12 }, (_, i) => heading(100 + i * 40, 0, 300, 30));
    const cells = fuelCells(headings, 0, 800);
    expect(cells).toHaveLength(8);
    expect(cells.map((c) => c.y1)).toEqual([...cells.map((c) => c.y1)].sort((a, b) => a - b));
    expect(fuelCells([heading(5000)], 0, 800)).toEqual(none);
    expect(fuelCells([heading(-5000)], 0, 800)).toEqual(none);
  });

  it('follows the scroll: the same heading, scrolled 400 px, is 100 cells higher', () => {
    const a = fuelCells([heading(900)], 400, 800)[0];
    const b = fuelCells([heading(900)], 800, 800)[0];
    expect(a.y1 - b.y1).toBeCloseTo(100, 6);
    expect(a.y2 - b.y2).toBeCloseTo(100, 6);
  });
});

describe('the plan for a frame', () => {
  const at = { x: 0, y: 0 };
  it('takes no step at the first reading, and whole steps after it, and counts them', () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    expect(smoke.plan(1, at, none, 0.8, 100).steps).toBe(0);
    const plan = smoke.plan(1.5, at, none, 0.8, 100);
    expect(plan.kind).toBe('smoke');
    expect(plan.steps).toBe(30);
    expect(plan.first).toBe(0);
    expect(smoke.plan(2, at, none, 0.8, 100).first).toBe(30);
  });

  it('holds the steps to the limit, so a hidden tab does not catch up', () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    smoke.plan(0, at, none, 0.8, 4);
    expect(smoke.plan(99, at, none, 0.8, 4).steps).toBe(4);
  });

  it('moves the smoke with the page, in whole cells of 4 px, carrying the rest', () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    smoke.plan(0, at, none, 0.8, 100);
    expect(smoke.plan(0.1, { x: 0, y: 200 }, none, 0.8, 100).shift).toEqual({ x: 0, y: -50 });
    expect(smoke.plan(0.2, { x: 0, y: 203 }, none, 0.8, 100).shift).toEqual({ x: 0, y: 0 });
    expect(smoke.plan(0.3, { x: 0, y: 204 }, none, 0.8, 100).shift).toEqual({ x: 0, y: -1 });
  });

  it('hands over the fuel it is given, and how hard it burns, as they are', () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    const fuel = [{ x1: 1, y1: 2, x2: 30, y2: 9 }];
    const plan = smoke.plan(0, at, fuel, 0.85, 100);
    expect(plan.fuel).toEqual(fuel);
    expect(plan.power).toBe(0.85);
  });
});

describe('the stir', () => {
  const ready = () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    smoke.plan(0, { x: 0, y: 0 }, none, 0.8, 100);
    return smoke;
  };

  it('is in cells, with the pointer’s velocity in cells a second, and is handed over once', () => {
    const smoke = ready();
    smoke.stir({ x: 100, y: 100 }, 1);
    smoke.stir({ x: 120, y: 100 }, 1.1);
    const plan = smoke.plan(1.1, { x: 0, y: 0 }, none, 0.8, 100);
    const last = plan.stir[plan.stir.length - 1];
    expect(last.x).toBe(30);
    expect(last.y).toBe(25);
    // 20 CSS px in 0.1 s is 200 CSS px a second, 50 cells a second.
    expect(last.vx).toBeCloseTo(50, 6);
    expect(last.vy).toBeCloseTo(0, 6);
    expect(smoke.plan(1.2, { x: 0, y: 0 }, none, 0.8, 100).stir).toEqual([]);
  });

  it('has no velocity for the first place, and caps a fast one', () => {
    const smoke = ready();
    smoke.stir({ x: 10, y: 10 }, 1);
    let plan = smoke.plan(1.1, { x: 0, y: 0 }, none, 0.8, 100);
    expect(plan.stir[0].vx).toBe(0);
    expect(plan.stir[0].vy).toBe(0);
    smoke.stir({ x: 1000, y: 10 }, 1.101);
    plan = smoke.plan(1.2, { x: 0, y: 0 }, none, 0.8, 100);
    for (const s of plan.stir) expect(Math.hypot(s.vx, s.vy)).toBeLessThanOrEqual(STIR_SPEED_MAX + 1e-9);
  });

  it('holds at most MAX_STIR places to a frame, the newest', () => {
    const smoke = ready();
    for (let i = 0; i < MAX_STIR * 4; i++) smoke.stir({ x: i * 40, y: 10 }, 1 + i * 0.001);
    const plan = smoke.plan(2, { x: 0, y: 0 }, none, 0.8, 100);
    expect(plan.stir).toHaveLength(MAX_STIR);
    expect(plan.stir[plan.stir.length - 1].x).toBe(((MAX_STIR * 4 - 1) * 40) / SMOKE_CELL);
  });

  it('is not joined across the pointer leaving', () => {
    const smoke = ready();
    smoke.stir({ x: 10, y: 10 }, 1);
    smoke.leave();
    smoke.stir({ x: 800, y: 10 }, 1.1);
    const plan = smoke.plan(1.2, { x: 0, y: 0 }, none, 0.8, 100);
    expect(plan.stir).toHaveLength(2);
    expect(plan.stir[1].vx).toBe(0);
  });
});

describe('the gust', () => {
  const ready = () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    smoke.plan(0, { x: 0, y: 0 }, none, 0.8, 100);
    return smoke;
  };

  it('is a press: one gust at full power, in cells, handed over once', () => {
    const smoke = ready();
    smoke.press({ x: 200, y: 80 });
    const plan = smoke.plan(0.1, { x: 0, y: 0 }, none, 0.8, 100);
    expect(plan.gusts).toEqual([{ x: 50, y: 20, power: GUST_POWER }]);
    expect(smoke.plan(0.2, { x: 0, y: 0 }, none, 0.8, 100).gusts).toEqual([]);
  });

  it('is held by the test API: a weaker gust that blows every step, until let go', () => {
    const smoke = ready();
    smoke.hold({ x: 400, y: 600 });
    const plan = smoke.plan(0.1, { x: 0, y: 0 }, none, 0.8, 100);
    expect(plan.held).toEqual({ x: 100, y: 150 });
    expect(HELD_POWER).toBeLessThan(GUST_POWER);
    smoke.hold(null);
    expect(smoke.plan(0.2, { x: 0, y: 0 }, none, 0.8, 100).held).toBeNull();
  });

  it('keeps a press that came while no step was due, and holds at most MAX_GUSTS', () => {
    const smoke = ready();
    for (let i = 0; i < MAX_GUSTS + 5; i++) smoke.press({ x: i * 8, y: 8 });
    expect(smoke.plan(0.001, { x: 0, y: 0 }, none, 0.8, 100).gusts).toHaveLength(MAX_GUSTS);
    expect(smoke.plan(0.1, { x: 0, y: 0 }, none, 0.8, 100).gusts).toHaveLength(MAX_GUSTS);
    expect(smoke.plan(0.2, { x: 0, y: 0 }, none, 0.8, 100).gusts).toEqual([]);
  });
});

describe('the Rise setting', () => {
  it('rides in the plan, 1 where none is given', () => {
    const smoke = createSmoke();
    smoke.reset(0, 0);
    expect(smoke.plan(0, { x: 0, y: 0 }, [], 0.85, 10, 1.75).rise).toBe(1.75);
    expect(smoke.plan(0.1, { x: 0, y: 0 }, [], 0.85, 10).rise).toBe(1);
  });
  it('scales the lift from heat in the shader, and the fire is the setting’s default', () => {
    const wgsl = readFileSync(new URL('../src/effects/smoke-step.wgsl', import.meta.url), 'utf8');
    expect(wgsl).toMatch(/BUOYANCY\s*\*\s*sim\.rise\s*\*\s*s\.w/);
  });
});

describe('the shader and the script agree (criterion 13: each compute pass’s struct)', () => {
  const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
  const wgsl = read('smoke-step.wgsl');
  const layout = structLayout(wgsl, 'Sim');

  it('has each field of Sim where the script writes it, and the size', () => {
    for (const [name, offset] of Object.entries(SIM_OFFSETS)) {
      expect(layout.fields[name].offset, name).toBe(offset);
    }
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(SIM_OFFSETS).sort());
    expect(layout.size).toBe(SIM_BYTES);
  });

  it('packs a step where the struct says', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      width: 320,
      height: 200,
      step: 9,
      fuels: 3,
      power: 0.75,
      rise: 1.5,
      shift: { x: 2, y: -7 },
      stirs: 4,
      gusts: 1,
      held: { x: 10, y: 20 },
    });
    expect(view.getUint32(layout.fields.grid.offset, true)).toBe(320);
    expect(view.getUint32(layout.fields.grid.offset + 4, true)).toBe(200);
    expect(view.getUint32(layout.fields.step.offset, true)).toBe(9);
    expect(view.getUint32(layout.fields.fuels.offset, true)).toBe(3);
    expect(view.getInt32(layout.fields.shift.offset, true)).toBe(2);
    expect(view.getInt32(layout.fields.shift.offset + 4, true)).toBe(-7);
    expect(view.getUint32(layout.fields.stirs.offset, true)).toBe(4);
    expect(view.getUint32(layout.fields.gusts.offset, true)).toBe(1);
    expect(view.getFloat32(layout.fields.held.offset, true)).toBe(10);
    expect(view.getFloat32(layout.fields.held.offset + 4, true)).toBe(20);
    expect(view.getFloat32(layout.fields.dt.offset, true)).toBeCloseTo(SMOKE_STEP, 6);
    expect(view.getFloat32(layout.fields.fire.offset, true)).toBe(0.75);
    expect(view.getFloat32(layout.fields.rise.offset, true)).toBe(1.5);
    packSim(view, 0, {
      width: 1,
      height: 1,
      step: 0,
      fuels: 0,
      power: 0,
      rise: 1,
      shift: { x: 0, y: 0 },
      stirs: 0,
      gusts: 0,
      held: null,
    });
    expect(view.getFloat32(layout.fields.held.offset, true)).toBeLessThan(0);
  });

  it('holds as many of each input as its arrays do', () => {
    expect(wgsl).toMatch(new RegExp(`stir:\\s*array<vec4f,\\s*${MAX_STIR}>`));
    expect(wgsl).toMatch(new RegExp(`gust:\\s*array<vec4f,\\s*${MAX_GUSTS}>`));
    expect(wgsl).toMatch(/fuel:\s*array<vec4f,\s*8>/);
  });

  it('turns solid cells into walls in every pass that moves smoke: no smoke is made, kept or pushed into one', () => {
    expect(wgsl).toMatch(/fn\s+is_solid\b/);
    for (const entry of ['inject', 'jacobi', 'project', 'advect']) {
      const body = new RegExp(`fn\\s+${entry}\\b[\\s\\S]*?\\n}\\n`).exec(wgsl)?.[0] ?? '';
      expect(body, `${entry} reads the walls`).toMatch(/is_solid\(|pressure_at\(|sample_fluid\(/);
    }
    expect(wgsl).not.toMatch(/random/i);
  });
});
