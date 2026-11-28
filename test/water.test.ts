// Water's script side (plans/shader-effects.md, part 8, criterion 9): the numbers copied from Aquaclysm's tuning, the
// fixed pool of 16,000 particles and how they start, the two streams and the pointer's pour, how many steps a clock
// reading holds and the page's move in whole cells, and what a test asks of the GPU. The liquid's own rules (count,
// blur, update) are in water-step.wgsl, run by src/canvas/water-gpu.ts. Pure.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CELL,
  CENSUS_RECTS,
  GRAVITY,
  POOL,
  POOL_MAX,
  POOL_MIN,
  REST,
  SIM_BYTES,
  SIM_OFFSETS,
  STEP,
  STIFFNESS,
  SUBSTEPS,
  VISCOSITY,
  createWater,
  initialParticles,
  poolFor,
  packSim,
  streams,
  streamsFor,
  waterGrid,
} from '../src/effects/water';
import { SETTINGS } from '../src/effects/settings';
import { structLayout } from './wgsl-layout';

const none: never[] = [];

describe('the numbers copied from Aquaclysm’s src/tuning.js', () => {
  it('are the rough liquid’s: 2 px cells, rest density 2, 6 substeps, stiffness 100000, viscosity 0.06, a 60 Hz step', () => {
    expect(CELL).toBe(2);
    expect(REST).toBe(2);
    expect(SUBSTEPS).toBe(6);
    expect(STIFFNESS).toBe(100000);
    expect(VISCOSITY).toBe(0.06);
    expect(GRAVITY).toBe(360);
    expect(STEP).toBeCloseTo(1 / 60, 9);
  });

  it('are the same as the file they were copied from says, where that file is on this machine', () => {
    let text = '';
    try {
      text = readFileSync(new URL('../../water/src/tuning.js', import.meta.url), 'utf8');
    } catch {
      // The other project is not here (a different machine): the numbers above stand on their own.
      return;
    }
    const number = (name: string) => Number(new RegExp(`${name}:\\s*([0-9.]+)`).exec(text)?.[1]);
    expect(number('rest')).toBe(REST);
    expect(number('substeps')).toBe(SUBSTEPS);
    expect(number('liquidGravity')).toBe(GRAVITY);
    expect(number('stiffness')).toBe(STIFFNESS);
    expect(number('viscosity')).toBe(VISCOSITY);
  });
});

describe('waterGrid', () => {
  it('is the view in cells of 2 CSS px, rounded up, clamped to the GPU’s largest texture, and never empty', () => {
    expect(waterGrid(1280, 800, 8192)).toEqual({ width: 640, height: 400 });
    expect(waterGrid(1281, 801, 8192)).toEqual({ width: 641, height: 401 });
    expect(waterGrid(20000, 800, 4096)).toEqual({ width: 4096, height: 400 });
    expect(waterGrid(0, 0, 8192)).toEqual({ width: 1, height: 1 });
  });
});

describe('poolFor with the Amount setting (criterion 4)', () => {
  it('scales the setting, which is for a 1280 by 800 view, by area, within the caps', () => {
    expect(poolFor(1280, 800, 32000)).toBe(32000);
    expect(poolFor(640, 800, 32000)).toBe(16000);
    expect(poolFor(2560, 1600, 32000)).toBe(POOL_MAX);
    expect(poolFor(100, 100, 1500)).toBe(POOL_MIN);
    expect(poolFor(1280, 800)).toBe(poolFor(1280, 800, POOL));
  });
  it('is reachable to the caps by the setting', () => {
    const amount = SETTINGS.water.find((s) => s.name === 'amount');
    expect([amount?.min, amount?.max]).toEqual([POOL_MIN, POOL_MAX]);
  });
});

describe('the Flow and Thickness settings', () => {
  it('ride in the plan, at today’s numbers where none are given', () => {
    const water = createWater();
    water.reset(0, 0);
    expect(water.plan(0, { x: 0, y: 0 }, 1280, 10, undefined, { flow: 1.5, thickness: 0.1 })).toMatchObject({
      flow: 1.5,
      thickness: 0.1,
    });
    expect(water.plan(0.1, { x: 0, y: 0 }, 1280, 10)).toMatchObject({ flow: 1, thickness: VISCOSITY });
  });
  it('is written as gravity (flow times GRAVITY) and viscosity, to the slot', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      width: 1,
      height: 1,
      count: 1,
      frame: 0,
      shift: { x: 0, y: 0 },
      pour: false,
      gravity: GRAVITY * 1.5,
      visc: 0.2,
    });
    expect(view.getFloat32(SIM_OFFSETS.gravity, true)).toBe(GRAVITY * 1.5);
    expect(view.getFloat32(SIM_OFFSETS.visc, true)).toBeCloseTo(0.2, 6);
  });
});

describe('poolFor: the pool follows the view’s area', () => {
  it('is 16,000 particles at the reference view, 1280 by 800 CSS px', () => {
    expect(POOL).toBe(16000);
    expect(poolFor(1280, 800)).toBe(16000);
  });

  it('is in proportion to the area, so a narrow view is not flooded: 390 by 844 is about a third', () => {
    expect(poolFor(390, 844)).toBe(Math.round((16000 * 390 * 844) / (1280 * 800)));
    expect(poolFor(390, 844)).toBeLessThan(5500);
    expect(poolFor(640, 800)).toBe(8000);
    expect(poolFor(2560, 1600)).toBe(64000);
  });

  it('is never fewer than POOL_MIN nor more than POOL_MAX, and is a whole number of particles', () => {
    expect(poolFor(100, 100)).toBe(POOL_MIN);
    expect(poolFor(0, 0)).toBe(POOL_MIN);
    expect(poolFor(20000, 20000)).toBe(POOL_MAX);
    expect(Number.isInteger(poolFor(1111, 777))).toBe(true);
  });

  it('only grows as the view does', () => {
    let last = 0;
    for (let w = 200; w <= 2800; w += 100) {
      const n = poolFor(w, 800);
      expect(n).toBeGreaterThanOrEqual(last);
      last = n;
    }
  });
});

describe('the pool', () => {
  it('is particles of six floats, as many as it is asked for, every one waiting to be poured, none in the view', () => {
    const p = initialParticles(POOL);
    expect(p).toHaveLength(POOL * 6);
    expect(initialParticles(5000)).toHaveLength(5000 * 6);
    for (let i = 0; i < POOL; i++) {
      // pos, vel, the wait, and the state: waiting is negative.
      expect(p[i * 6 + 5], `particle ${i}`).toBeLessThan(0);
      expect(p[i * 6]).toBeLessThan(0);
      expect(p[i * 6 + 1]).toBeLessThan(0);
      expect(p[i * 6 + 4]).toBeGreaterThanOrEqual(0);
    }
  });

  it('is poured over about ten seconds, evenly, so that the water arrives as a stream and not as a slab', () => {
    const p = initialParticles(POOL);
    const waits = Array.from({ length: POOL }, (_, i) => p[i * 6 + 4]);
    expect(Math.min(...waits)).toBeLessThan(0.1);
    expect(Math.max(...waits)).toBeGreaterThan(9);
    expect(Math.max(...waits)).toBeLessThanOrEqual(12);
    // Each second of the first ten has about a tenth of the pool waiting to come out in it.
    for (let s = 0; s < 10; s++) {
      const n = waits.filter((w) => w >= s && w < s + 1).length;
      expect(n, `second ${s}`).toBeGreaterThan(POOL / 10 - 400);
      expect(n, `second ${s}`).toBeLessThan(POOL / 10 + 400);
    }
  });

  it('is the same every time: chance comes from a hash, not from Math.random', () => {
    const a = initialParticles(POOL);
    const b = initialParticles(POOL);
    expect(Array.from(a.slice(0, 600))).toEqual(Array.from(b.slice(0, 600)));
    expect(a[4 + 6 * 100]).not.toBe(a[4 + 6 * 101]);
  });
});

describe('the streams', () => {
  it('are two inlets near the top of the view, in view pixels, left of centre and right of it, falling', () => {
    const [left, right, ...more] = streams(1280);
    expect(more).toEqual(none);
    expect(left.x + left.width / 2).toBeLessThan(640);
    expect(right.x).toBeGreaterThan(640);
    for (const s of [left, right]) {
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThan(12);
      expect(s.vy).toBeGreaterThan(0);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + s.width).toBeLessThanOrEqual(1280);
    }
  });

  it('keep inside a narrow view', () => {
    for (const s of streams(320)) expect(s.x + s.width).toBeLessThanOrEqual(320);
  });
});

describe('the streams placed from the page', () => {
  const blocks = [
    { kind: 'rule' as const, x: 0, y: 123, width: 1280, height: 2 },
    { kind: 'heading' as const, x: 64, y: 197, width: 600, height: 180 },
    { kind: 'rule' as const, x: 0, y: 663, width: 1280, height: 2 },
  ];
  const at = (scrollTop: number) => streamsFor(1280, { viewHeight: 800, scrollTop, blocks });

  it('start just below the header rule, over the hero heading at 25% and 60% of its width', () => {
    const [a, b] = at(0);
    expect(a.y).toBe(128);
    expect(a.x + a.width / 2).toBeCloseTo(64 + 150, 5);
    expect(b.x + b.width / 2).toBeCloseTo(64 + 360, 5);
  });

  it('start at the top of the view once the rule has scrolled away, and skip a rule below the middle', () => {
    expect(at(150)[0].y).toBe(3);
    // The rule at 663 is below the middle of the view at scroll 0, so it is not the one.
    expect(at(0)[0].y).toBeLessThan(200);
  });

  it('fall back to the usual place with no heading below the start', () => {
    expect(streamsFor(1280, { viewHeight: 800, scrollTop: 0, blocks: [] }).map((s) => s.x)).toEqual(
      streams(1280).map((s) => s.x),
    );
  });
});

describe('the plan for a frame', () => {
  const at = { x: 0, y: 0 };
  it('takes no step at the first reading, and whole steps after it, and counts them', () => {
    const water = createWater();
    water.reset(0, 0);
    expect(water.plan(1, at, 1280, 100).steps).toBe(0);
    const plan = water.plan(1.5, at, 1280, 100);
    expect(plan.kind).toBe('water');
    expect(plan.steps).toBe(30);
    expect(plan.first).toBe(0);
    expect(water.plan(2, at, 1280, 100).first).toBe(30);
  });

  it('holds the steps to the limit, so a hidden tab does not catch up', () => {
    const water = createWater();
    water.reset(0, 0);
    water.plan(0, at, 1280, 3);
    expect(water.plan(99, at, 1280, 3).steps).toBe(3);
  });

  it('moves the water with the page: whole cells, with the part of one left carried', () => {
    const water = createWater();
    water.reset(0, 0);
    water.plan(0, at, 1280, 100);
    expect(water.plan(0.1, { x: 0, y: 200 }, 1280, 100).shift).toEqual({ x: 0, y: -100 });
    expect(water.plan(0.2, { x: 0, y: 201 }, 1280, 100).shift).toEqual({ x: 0, y: 0 });
    expect(water.plan(0.3, { x: 0, y: 202 }, 1280, 100).shift).toEqual({ x: 0, y: -1 });
  });

  it('hands over the two streams for the view’s width', () => {
    const water = createWater();
    water.reset(0, 0);
    expect(water.plan(0, at, 1280, 100).streams).toEqual(streams(1280));
  });
});

describe('the pour', () => {
  const ready = () => {
    const water = createWater();
    water.reset(0, 0);
    water.plan(0, { x: 0, y: 0 }, 1280, 100);
    return water;
  };

  it('is the pointer while it is held down: its place in view pixels, kept until it is let go', () => {
    const water = ready();
    expect(water.plan(0.1, { x: 0, y: 0 }, 1280, 100).pour).toBeNull();
    water.pour({ x: 300, y: 200 });
    expect(water.plan(0.2, { x: 0, y: 0 }, 1280, 100).pour).toEqual({ x: 300, y: 200 });
    water.pour({ x: 340, y: 220 });
    expect(water.plan(0.3, { x: 0, y: 0 }, 1280, 100).pour).toEqual({ x: 340, y: 220 });
    water.pour(null);
    expect(water.plan(0.4, { x: 0, y: 0 }, 1280, 100).pour).toBeNull();
  });

  it('is let go by a reset', () => {
    const water = ready();
    water.pour({ x: 1, y: 1 });
    water.reset(0, 0);
    expect(water.plan(0, { x: 0, y: 0 }, 1280, 100).pour).toBeNull();
  });
});

describe('the shader and the script agree (criterion 13: each compute pass’s struct)', () => {
  const read = (name: string) => readFileSync(new URL(`../src/effects/${name}`, import.meta.url), 'utf8');
  const wgsl = read('water-step.wgsl');
  const layout = structLayout(wgsl, 'Sim');

  it('has each field of Sim where the script writes it, and the size', () => {
    for (const [name, offset] of Object.entries(SIM_OFFSETS)) expect(layout.fields[name].offset, name).toBe(offset);
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(SIM_OFFSETS).sort());
    expect(layout.size).toBe(SIM_BYTES);
  });

  it('packs a substep where the struct says, with the numbers the liquid was tuned with', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      width: 640,
      height: 400,
      count: 5150,
      frame: 123,
      shift: { x: 0, y: -7 },
      pour: true,
      gravity: GRAVITY,
      visc: VISCOSITY,
    });
    expect(view.getUint32(layout.fields.grid.offset, true)).toBe(640);
    expect(view.getUint32(layout.fields.grid.offset + 4, true)).toBe(400);
    expect(view.getUint32(layout.fields.count.offset, true)).toBe(5150);
    expect(view.getUint32(layout.fields.frame.offset, true)).toBe(123);
    expect(view.getFloat32(layout.fields.dt.offset, true)).toBeCloseTo(STEP / SUBSTEPS, 9);
    expect(view.getFloat32(layout.fields.gravity.offset, true)).toBe(GRAVITY);
    expect(view.getFloat32(layout.fields.stiffness.offset, true)).toBe(STIFFNESS);
    expect(view.getFloat32(layout.fields.rest.offset, true)).toBe(REST);
    expect(view.getFloat32(layout.fields.visc.offset, true)).toBeCloseTo(VISCOSITY, 6);
    expect(view.getUint32(layout.fields.pour.offset, true)).toBe(1);
    expect(view.getFloat32(layout.fields.shift.offset + 4, true)).toBe(-7 * CELL);
  });

  it('draws and steps in cells of the size the script uses, and keeps the copied passes’ walls', () => {
    expect(wgsl).toMatch(new RegExp(`const\\s+CELL\\s*(:\\s*f32)?\\s*=\\s*${CELL}\\.0\\s*;`));
    expect(read('water.wgsl')).toMatch(new RegExp(`const\\s+CELL\\s*(:\\s*f32)?\\s*=\\s*${CELL}\\.0\\s*;`));
    // Aquaclysm’s four passes that were kept: count, blur and update here, and the body in water.wgsl.
    for (const entry of ['splat', 'blur', 'update']) expect(wgsl).toMatch(new RegExp(`fn\\s+${entry}\\b`));
    expect(wgsl).toMatch(/fn\s+walled\b/);
    expect(read('water.wgsl')).toMatch(/fn\s+rho\b/);
  });

  it('is poured by chance from hashes, never from a random source', () => {
    expect(wgsl).toMatch(/fn\s+hash\(/);
    expect(wgsl).not.toMatch(/random/i);
  });

  it('holds as many census rectangles as the shader’s array does', () => {
    expect(wgsl).toMatch(new RegExp(`census_rects:\\s*array<vec4f,\\s*${CENSUS_RECTS}>`));
  });

  it('leaves out what the plan says to leave out: tags, three liquids, sources, ice, drains by name, sensors, the lens', () => {
    // Words in comments are the commentary's, which says what was left out; the code is what is held.
    const code = wgsl.replace(/\/\/.*$/gm, '');
    for (const word of [
      'tinted',
      'YELLOW',
      'GREEN',
      'ICE',
      'Source',
      'budget',
      'probe',
      'sensor',
      'Lens',
      'thrust',
      'player',
    ]) {
      expect(code, word).not.toMatch(new RegExp(`\\b${word}`, 'i'));
    }
  });
});
