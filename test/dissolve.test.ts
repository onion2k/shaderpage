// Dissolve's script side (plans/dissolve-ink-garden.md, part 4): the grid and its cap, which pointer moves break grains
// loose (fast ones only, along their path), a press's burst, when the grains are sent home (Reform after seconds with
// nothing broken, or at once on a scroll), the ring that says which record holds which page row, and the busy window.
// The grains' rules are in dissolve-step.wgsl; that its structs are where the script writes them is held here too. Pure.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createDissolve,
  DISSOLVE_STEP,
  dissolveGrid,
  GRAIN_BYTES,
  GRAIN_OFFSETS,
  MAX_BREAKS,
  MAX_RECORDS,
  packSim,
  RETURN_MAX,
  ringRow,
  SIM_BYTES,
  SIM_OFFSETS,
  type DissolveSettings,
} from '../src/effects/dissolve';
import { structLayout } from './wgsl-layout';

const SETTINGS: DissolveSettings = { brush: 40, breakSpeed: 1400, gravity: 1, reform: 2 };

/** A move from `a` to `b` (view CSS px) taking `seconds`, at the clock time `at`. */
function move(
  d: ReturnType<typeof createDissolve>,
  a: [number, number],
  b: [number, number],
  at: number,
  seconds: number,
) {
  d.brush({ x: a[0], y: a[1] }, { x: a[0], y: a[1] }, at);
  d.brush({ x: b[0], y: b[1] }, { x: b[0], y: b[1] }, at + seconds);
}

describe('the grid', () => {
  it('is in cells of 2 CSS px, with a row more than the view for the part-row a scroll leaves', () => {
    expect(dissolveGrid(1280, 800)).toEqual({ cell: 2, cols: 640, rows: 401 });
  });

  it('grows its cell to keep under the record cap for a big view', () => {
    const g = dissolveGrid(2560, 1600);
    expect(g.cell).toBe(3);
    expect(g.cols * g.rows).toBeLessThanOrEqual(MAX_RECORDS);
    expect(dissolveGrid(8000, 5000).cols * dissolveGrid(8000, 5000).rows).toBeLessThanOrEqual(MAX_RECORDS);
  });

  it('gives each page row one record row, as a ring: rows a view apart share it', () => {
    expect(ringRow(0, 401)).toBe(0);
    expect(ringRow(400, 401)).toBe(400);
    expect(ringRow(401, 401)).toBe(0);
    expect(ringRow(1203, 401)).toBe(0);
    // Every row of a view (any top) has its own record row.
    for (const top of [0, 7, 400, 999]) {
      const rows = new Set(Array.from({ length: 401 }, (_, i) => ringRow(top + i, 401)));
      expect(rows.size).toBe(401);
    }
  });
});

describe('breaking', () => {
  it('breaks along a fast move’s path, every point within half a brush of the next', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [100, 200], [500, 200], 0, 0.1); // 4,000 px a second
    const plan = d.plan(0.1, { x: 0, y: 0 }, 1000, SETTINGS);
    expect(plan.breaks.length).toBeGreaterThan(10);
    const xs = plan.breaks.map((b) => b.x).sort((a, b) => a - b);
    expect(xs[0]).toBeLessThanOrEqual(100 + SETTINGS.brush / 2);
    expect(xs.at(-1)).toBe(500);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThanOrEqual(SETTINGS.brush / 2);
    for (const b of plan.breaks) {
      expect(b.r).toBe(SETTINGS.brush / 2);
      expect(b.vx).toBeCloseTo(4000, 6);
      expect(b.vy).toBe(0);
    }
  });

  it('breaks nothing under a move slower than Break speed', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [100, 200], [200, 200], 0, 0.1); // 1,000 px a second
    expect(d.plan(0.1, { x: 0, y: 0 }, 1000, SETTINGS).breaks).toHaveLength(0);
    expect(d.busy(0.1, SETTINGS)).toBe(false);
  });

  it('breaks in page coordinates: the scroll is added', () => {
    const d = createDissolve();
    d.reset(0, 500);
    d.plan(0, { x: 0, y: 500 }, 1000, SETTINGS);
    d.brush({ x: 100, y: 100 }, { x: 100, y: 600 }, 0);
    d.brush({ x: 400, y: 100 }, { x: 400, y: 600 }, 0.05);
    const plan = d.plan(0.05, { x: 0, y: 500 }, 1000, SETTINGS);
    for (const b of plan.breaks) expect(b.y).toBe(600);
  });

  it('a press bursts the grains within the brush, outward', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    d.press({ x: 300, y: 300 }, 0);
    const plan = d.plan(1 / 240, { x: 0, y: 0 }, 1000, SETTINGS);
    expect(plan.bursts).toEqual([{ x: 300, y: 300, r: SETTINGS.brush / 2 }]);
    expect(d.busy(1 / 240, SETTINGS)).toBe(true);
  });

  it('keeps at most MAX_BREAKS a frame, the latest, and hands them to a frame that takes a step', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [0, 10], [20_000, 10], 0, 0.5);
    expect(d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS).breaks).toHaveLength(0);
    const plan = d.plan(0.5, { x: 0, y: 0 }, 1000, SETTINGS);
    expect(plan.breaks).toHaveLength(MAX_BREAKS);
    expect(plan.breaks.at(-1)?.x).toBe(20_000);
  });
});

describe('reforming', () => {
  it('sends the grains home once nothing has broken for Reform after seconds', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [100, 200], [500, 200], 1, 0.1);
    expect(d.plan(1.1, { x: 0, y: 0 }, 1000, SETTINGS).reform).toBe(false);
    expect(d.plan(1.1 + SETTINGS.reform - 0.01, { x: 0, y: 0 }, 1000, SETTINGS).reform).toBe(false);
    expect(d.plan(1.1 + SETTINGS.reform + 0.01, { x: 0, y: 0 }, 1000, SETTINGS).reform).toBe(true);
  });

  it('sends them home at once when the page scrolls', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [100, 200], [500, 200], 1, 0.1);
    d.plan(1.1, { x: 0, y: 0 }, 1000, SETTINGS);
    expect(d.plan(1.2, { x: 0, y: 40 }, 1000, SETTINGS).reform).toBe(true);
    // And it stays sent until something breaks again.
    expect(d.plan(1.3, { x: 0, y: 40 }, 1000, SETTINGS).reform).toBe(true);
    move(d, [100, 200], [500, 200], 1.3, 0.1);
    expect(d.plan(1.4, { x: 0, y: 40 }, 1000, SETTINGS).reform).toBe(false);
  });

  it('holds the grains loose while a test holds them, and lets go', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    d.hold(true);
    move(d, [100, 200], [500, 200], 1, 0.1);
    expect(d.plan(30, { x: 0, y: 0 }, 1000, SETTINGS).reform).toBe(false);
    expect(d.plan(31, { x: 0, y: 300 }, 1000, SETTINGS).reform).toBe(false);
    expect(d.busy(31, SETTINGS)).toBe(true);
    d.hold(false);
    expect(d.plan(31.1, { x: 0, y: 300 }, 1000, SETTINGS).reform).toBe(true);
  });
});

describe('busy (criterion 2)', () => {
  it('is busy from a break until the last grain can be home, and not before or after', () => {
    const d = createDissolve();
    d.reset(0, 0);
    expect(d.busy(0, SETTINGS)).toBe(false);
    move(d, [100, 200], [500, 200], 1, 0.1);
    expect(d.busy(1.1, SETTINGS)).toBe(true);
    expect(d.busy(1.1 + SETTINGS.reform + RETURN_MAX - 0.01, SETTINGS)).toBe(true);
    expect(d.busy(1.1 + SETTINGS.reform + RETURN_MAX + 0.2, SETTINGS)).toBe(false);
  });

  it('ends a scroll’s reform RETURN_MAX after it began', () => {
    const d = createDissolve();
    d.reset(0, 0);
    d.plan(0, { x: 0, y: 0 }, 1000, SETTINGS);
    move(d, [100, 200], [500, 200], 1, 0.1);
    d.plan(1.2, { x: 0, y: 100 }, 1000, SETTINGS);
    expect(d.busy(1.2 + RETURN_MAX - 0.01, SETTINGS)).toBe(true);
    expect(d.busy(1.2 + RETURN_MAX + 0.2, SETTINGS)).toBe(false);
  });

  it('forgets on reset', () => {
    const d = createDissolve();
    d.reset(0, 0);
    move(d, [100, 200], [500, 200], 1, 0.1);
    d.reset(0, 0);
    expect(d.busy(1.2, SETTINGS)).toBe(false);
  });
});

describe('steps', () => {
  it('takes a step each 1/240 s, the first reading setting where time began', () => {
    const d = createDissolve();
    d.reset(0, 0);
    expect(DISSOLVE_STEP).toBeCloseTo(1 / 240, 12);
    expect(d.plan(1, { x: 0, y: 0 }, 1000, SETTINGS).steps).toBe(0);
    expect(d.plan(2, { x: 0, y: 0 }, 1000, SETTINGS).steps).toBe(240);
    expect(d.plan(3, { x: 0, y: 0 }, 4, SETTINGS).steps).toBe(4);
  });
});

describe('the shader and the script agree (criterion 3: each compute pass’s struct)', () => {
  const wgsl = readFileSync(new URL('../src/effects/dissolve-step.wgsl', import.meta.url), 'utf8');

  it('has each field of Sim where the script writes it, and the size', () => {
    const layout = structLayout(wgsl, 'Sim');
    for (const [name, offset] of Object.entries(SIM_OFFSETS)) expect(layout.fields[name].offset, name).toBe(offset);
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(SIM_OFFSETS).sort());
    expect(layout.size).toBe(SIM_BYTES);
  });

  it('has each field of Grain where the read-back reads it, and the size', () => {
    const layout = structLayout(wgsl, 'Grain');
    for (const [name, offset] of Object.entries(GRAIN_OFFSETS)) expect(layout.fields[name].offset, name).toBe(offset);
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(GRAIN_OFFSETS).sort());
    expect(layout.size).toBe(GRAIN_BYTES);
  });

  it('packs a step where the struct says', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      cols: 640,
      rows: 401,
      cell: 2,
      top: 37,
      page: { x: 0, y: 75.5 },
      breaks: 3,
      bursts: 1,
      reform: true,
      first: true,
      gravity: 1.5,
      step: 99,
    });
    expect(view.getUint32(SIM_OFFSETS.grid, true)).toBe(640);
    expect(view.getUint32(SIM_OFFSETS.grid + 4, true)).toBe(401);
    expect(view.getFloat32(SIM_OFFSETS.page + 4, true)).toBe(75.5);
    expect(view.getFloat32(SIM_OFFSETS.cell, true)).toBe(2);
    expect(view.getInt32(SIM_OFFSETS.top, true)).toBe(37);
    expect(view.getUint32(SIM_OFFSETS.breaks, true)).toBe(3);
    expect(view.getUint32(SIM_OFFSETS.bursts, true)).toBe(1);
    expect(view.getUint32(SIM_OFFSETS.reform, true)).toBe(1);
    expect(view.getUint32(SIM_OFFSETS.first, true)).toBe(1);
    expect(view.getFloat32(SIM_OFFSETS.dt, true)).toBeCloseTo(DISSOLVE_STEP, 7);
    expect(view.getFloat32(SIM_OFFSETS.gravity, true)).toBe(1.5);
    expect(view.getUint32(SIM_OFFSETS.step, true)).toBe(99);
  });
});
