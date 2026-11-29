// Ink bleed's script side (plans/dissolve-ink-garden.md, part 3): the grid, where the pointer wets the paper (as points
// in cells, along its path, none skipped), how many steps a reading of the clock holds, the page's move in whole cells,
// and the busy window: frames are asked for while any paper may be wet, and while dry ink fades, and not between. The
// rules of the bleed are in ink-step.wgsl; that its struct is where the script writes it is held here too. Pure.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  createInk,
  FADE_TIME,
  INK_CELL,
  INK_STEP,
  inkGrid,
  MAX_WETS,
  packSim,
  SIM_BYTES,
  SIM_OFFSETS,
  SPLASH,
  type InkSettings,
} from '../src/effects/ink';
import { structLayout } from './wgsl-layout';

const SETTINGS: InkSettings = { brush: 48, spread: 1, dries: 6, fades: 40 };

describe('the grid', () => {
  it('is in cells of 2 CSS px over the view, clamped to the largest texture', () => {
    expect(INK_CELL).toBe(2);
    expect(inkGrid(1280, 800, 8192)).toEqual({ width: 640, height: 400 });
    expect(inkGrid(1281, 801, 8192)).toEqual({ width: 641, height: 401 });
    expect(inkGrid(1280, 800, 300)).toEqual({ width: 300, height: 300 });
    expect(inkGrid(0, 0, 8192)).toEqual({ width: 1, height: 1 });
  });
});

describe('wetting', () => {
  it('wets along the pointer’s path in cells, with no gap wider than a brush radius', () => {
    const ink = createInk();
    ink.reset(0, 0);
    // The first reading only sets where time began.
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.brush({ x: 100, y: 100 }, 0);
    ink.brush({ x: 300, y: 100 }, 0.1);
    const plan = ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS);
    const xs = plan.wets.map((w) => w.x * INK_CELL);
    expect(Math.min(...xs)).toBe(100);
    expect(Math.max(...xs)).toBe(300);
    const sorted = [...xs].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeLessThanOrEqual(SETTINGS.brush / 2);
    for (const w of plan.wets) {
      expect(w.y).toBe(50);
      expect(w.r).toBe(SETTINGS.brush / 2 / INK_CELL);
    }
  });

  it('hands each wet place to one frame only', () => {
    const ink = createInk();
    ink.reset(0, 0);
    // The first reading only sets where time began.
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.brush({ x: 100, y: 100 }, 0);
    expect(ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS).wets).toHaveLength(1);
    expect(ink.plan(2 / 60, { x: 0, y: 0 }, 100, SETTINGS).wets).toHaveLength(0);
  });

  it('keeps wet places for a frame that takes a step: one that takes none would lay nothing down', () => {
    const ink = createInk();
    ink.reset(0, 0);
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.brush({ x: 100, y: 100 }, 0);
    const none = ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    expect(none.steps).toBe(0);
    expect(none.wets).toHaveLength(0);
    const next = ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS);
    expect(next.steps).toBe(1);
    expect(next.wets).toHaveLength(1);
  });

  it('drops a bigger splash for a press', () => {
    const ink = createInk();
    ink.reset(0, 0);
    // The first reading only sets where time began.
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.splash({ x: 200, y: 200 }, 0);
    const [w] = ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS).wets;
    expect(w.r).toBe((SETTINGS.brush / 2 / INK_CELL) * SPLASH);
  });

  it('does not join a path across the pointer leaving', () => {
    const ink = createInk();
    ink.reset(0, 0);
    // The first reading only sets where time began.
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.brush({ x: 100, y: 100 }, 0);
    ink.leave();
    ink.brush({ x: 900, y: 100 }, 0.1);
    expect(ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS).wets).toHaveLength(2);
  });

  it('keeps at most MAX_WETS a frame, the latest', () => {
    const ink = createInk();
    ink.reset(0, 0);
    // The first reading only sets where time began.
    ink.plan(0, { x: 0, y: 0 }, 100, SETTINGS);
    ink.brush({ x: 0, y: 10 }, 0);
    ink.brush({ x: 5000, y: 10 }, 0.1);
    const wets = ink.plan(1 / 60, { x: 0, y: 0 }, 100, SETTINGS).wets;
    expect(wets).toHaveLength(MAX_WETS);
    expect(wets.at(-1)?.x).toBe(5000 / INK_CELL);
  });
});

describe('steps and the scroll', () => {
  it('takes a step each 1/60 s of the clock, the first reading setting where time began', () => {
    const ink = createInk();
    ink.reset(0, 0);
    expect(INK_STEP).toBeCloseTo(1 / 60, 12);
    expect(ink.plan(1, { x: 0, y: 0 }, 1000, SETTINGS).steps).toBe(0);
    expect(ink.plan(2, { x: 0, y: 0 }, 1000, SETTINGS).steps).toBe(60);
    expect(ink.plan(3, { x: 0, y: 0 }, 4, SETTINGS).steps).toBe(4);
  });

  it('hands the time of the reading, which the steps count back from', () => {
    const ink = createInk();
    ink.reset(0, 0);
    expect(ink.plan(7.25, { x: 0, y: 0 }, 1000, SETTINGS).now).toBe(7.25);
  });

  it('moves the fields by whole cells as the page scrolls, up as it scrolls down, carrying the rest', () => {
    const ink = createInk();
    ink.reset(0, 100);
    expect(ink.plan(0, { x: 0, y: 105 }, 10, SETTINGS).shift).toEqual({ x: 0, y: -2 });
    expect(ink.plan(0.1, { x: 0, y: 106 }, 10, SETTINGS).shift).toEqual({ x: 0, y: -1 });
    expect(ink.plan(0.2, { x: 0, y: 106 }, 10, SETTINGS).shift).toEqual({ x: 0, y: 0 });
  });
});

describe('busy (criterion 2)', () => {
  it('is not busy with nothing wetted', () => {
    const ink = createInk();
    ink.reset(0, 0);
    expect(ink.busy(0, SETTINGS)).toBe(false);
    expect(ink.busy(100, SETTINGS)).toBe(false);
  });

  it('is busy while the paper may be wet, idle while dry ink waits, busy while it fades, then idle', () => {
    const ink = createInk();
    ink.reset(0, 0);
    ink.brush({ x: 100, y: 100 }, 10);
    const { dries, fades } = SETTINGS;
    expect(ink.busy(10, SETTINGS)).toBe(true);
    expect(ink.busy(10 + dries - 0.1, SETTINGS)).toBe(true);
    // Dry, and not yet fading: nothing changes, so nothing is drawn.
    expect(ink.busy(10 + dries + 1, SETTINGS)).toBe(false);
    expect(ink.busy(10 + fades - 0.1, SETTINGS)).toBe(false);
    // The first place that dried may begin to fade as soon as `fades` after the first wetting.
    expect(ink.busy(10 + fades + 0.1, SETTINGS)).toBe(true);
    expect(ink.busy(10 + dries + fades + FADE_TIME - 0.1, SETTINGS)).toBe(true);
    expect(ink.busy(10 + dries + fades + FADE_TIME + 1, SETTINGS)).toBe(false);
  });

  it('counts the window from the first wetting to the last', () => {
    const ink = createInk();
    ink.reset(0, 0);
    ink.brush({ x: 100, y: 100 }, 0);
    ink.leave();
    ink.brush({ x: 100, y: 100 }, 20);
    expect(ink.busy(23, SETTINGS)).toBe(true);
    expect(ink.busy(41, SETTINGS)).toBe(true);
  });

  it('forgets on reset', () => {
    const ink = createInk();
    ink.reset(0, 0);
    ink.brush({ x: 100, y: 100 }, 0);
    ink.reset(0, 0);
    expect(ink.busy(1, SETTINGS)).toBe(false);
  });
});

describe('the shader and the script agree (criterion 3: each compute pass’s struct)', () => {
  const wgsl = readFileSync(new URL('../src/effects/ink-step.wgsl', import.meta.url), 'utf8');
  const layout = structLayout(wgsl, 'Sim');

  it('has each field of Sim where the script writes it, and the size', () => {
    for (const [name, offset] of Object.entries(SIM_OFFSETS)) expect(layout.fields[name].offset, name).toBe(offset);
    expect(Object.keys(layout.fields).sort()).toEqual(Object.keys(SIM_OFFSETS).sort());
    expect(layout.size).toBe(SIM_BYTES);
  });

  it('packs a step where the struct says', () => {
    const view = new DataView(new ArrayBuffer(SIM_BYTES));
    packSim(view, 0, {
      width: 640,
      height: 400,
      shift: { x: 3, y: -4 },
      origin: { x: 12, y: 300 },
      wets: 5,
      time: 12.5,
      spread: 1.5,
      dries: 4,
      fades: 30,
    });
    expect(view.getUint32(SIM_OFFSETS.grid, true)).toBe(640);
    expect(view.getUint32(SIM_OFFSETS.grid + 4, true)).toBe(400);
    expect(view.getInt32(SIM_OFFSETS.shift, true)).toBe(3);
    expect(view.getInt32(SIM_OFFSETS.shift + 4, true)).toBe(-4);
    expect(view.getFloat32(SIM_OFFSETS.origin, true)).toBe(12);
    expect(view.getFloat32(SIM_OFFSETS.origin + 4, true)).toBe(300);
    expect(view.getUint32(SIM_OFFSETS.wets, true)).toBe(5);
    expect(view.getFloat32(SIM_OFFSETS.time, true)).toBe(12.5);
    expect(view.getFloat32(SIM_OFFSETS.dt, true)).toBeCloseTo(INK_STEP, 7);
    expect(view.getFloat32(SIM_OFFSETS.spread, true)).toBe(1.5);
    expect(view.getFloat32(SIM_OFFSETS.evap, true)).toBe(0.25);
    expect(view.getFloat32(SIM_OFFSETS.fades, true)).toBe(30);
  });
});
