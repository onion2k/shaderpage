// Snow's script side (plans/shader-effects.md, part 6): the grid in cells of 2 CSS px, how many fixed steps a clock
// reading holds, how far the page moved in whole cells, and where the pointer brushed, in cells. The rules the cells
// are stepped by (a Margolus falling-sand step) are in snow-step.wgsl, run by src/canvas/snow-gpu.ts. Pure.
import { createCellScroll, createSteps, trail, type Point } from './sim';

/** A cell's side, CSS pixels. */
export const SNOW_CELL = 2;
/** One simulation step, seconds: a flake falls a cell a step. */
export const SNOW_STEP = 1 / 60;
/** Seconds a flake lies before it melts, give or take a fifth (the shader jitters it so that a drift does not go at once). */
export const SNOW_MELT = 25;
export const MELT_STEPS = Math.round(SNOW_MELT / SNOW_STEP);
/** How near the pointer clears snow, CSS pixels. */
export const BRUSH_RADIUS = 24;
/** Brush points one frame may carry: the shader's array holds this many. */
export const MAX_BRUSH = 256;

/** The grid in cells for a view in CSS pixels, each side clamped to the GPU's largest texture. */
export function snowGrid(cssWidth: number, cssHeight: number, maxSide: number): { width: number; height: number } {
  const side = (css: number) => Math.min(Math.max(1, Math.ceil(css / SNOW_CELL)), Math.max(1, maxSide));
  return { width: side(cssWidth), height: side(cssHeight) };
}

/** What the GPU is told to do for one frame. */
export interface SnowPlan {
  kind: 'snow';
  /** Whole steps to take. */
  steps: number;
  /** Steps taken before these, for the shader's chance and for which way the blocks lie. */
  first: number;
  /** Cells to move the snow by before the steps: up as the page scrolls down. */
  shift: Point;
  /** Where the pointer brushed since the last frame that took a step, in cells, in order. */
  brush: Point[];
  /** The brush's radius, in cells. */
  radius: number;
}

export interface Snow {
  /** Forgets all time and scroll: the snow is a new one, from this scroll offset. */
  reset(x: number, y: number): void;
  /** The pointer is at this place (CSS pixels from the view's corner); the path from where it was is brushed. */
  brush(at: Point): void;
  /** The pointer left, so its next place is not joined to its last. */
  leave(): void;
  /** What to do now: `scroll` is the offset of the page as the texture holds it, and `limit` the most steps. */
  plan(now: number, scroll: Point, limit: number): SnowPlan;
}

export function createSnow(): Snow {
  const counter = createSteps(SNOW_STEP, Infinity);
  const scroll = createCellScroll(SNOW_CELL);
  let pending: Point[] = [];
  let last: Point | null = null;
  let taken = 0;

  return {
    reset(x, y) {
      scroll.reset(x, y);
      counter.reset();
      taken = 0;
      pending = [];
      last = null;
    },
    brush(at) {
      for (const p of trail(last, at, BRUSH_RADIUS / 2)) pending.push({ x: p.x / SNOW_CELL, y: p.y / SNOW_CELL });
      last = at;
      if (pending.length > MAX_BRUSH) pending = pending.slice(pending.length - MAX_BRUSH);
    },
    leave() {
      last = null;
    },
    plan(now, at, max) {
      const n = counter.advance(now, max);
      const shift = scroll.move(at.x, at.y);
      const plan: SnowPlan = {
        kind: 'snow',
        steps: n,
        first: taken,
        shift,
        brush: pending.slice(),
        radius: BRUSH_RADIUS / SNOW_CELL,
      };
      taken += n;
      // The brush is spent by a step that takes it; with none due it waits for the next frame.
      if (n > 0) pending = [];
      return plan;
    },
  };
}

/** Bytes of one `Sim` slot the GPU reads (snow-step.wgsl's struct), and where each field sits in it. A test holds these to WGSL's own. */
export const SIM_BYTES = 40;
export const SIM_OFFSETS = {
  grid: 0,
  step: 8,
  parity: 12,
  shift: 16,
  brushes: 24,
  melt: 28,
  radius: 32,
  spawn: 36,
} as const;

/** The chance a cell in the top row makes a flake in a step. */
export const SPAWN = 0.001;

export interface SimValues {
  width: number;
  height: number;
  step: number;
  shift: Point;
  brushes: number;
  radius: number;
}

/** Writes one step's `Sim` struct at a byte offset of a buffer. */
export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setUint32(at + SIM_OFFSETS.grid, v.width, true);
  view.setUint32(at + SIM_OFFSETS.grid + 4, v.height, true);
  view.setUint32(at + SIM_OFFSETS.step, v.step >>> 0, true);
  view.setUint32(at + SIM_OFFSETS.parity, v.step & 1, true);
  view.setInt32(at + SIM_OFFSETS.shift, v.shift.x, true);
  view.setInt32(at + SIM_OFFSETS.shift + 4, v.shift.y, true);
  view.setUint32(at + SIM_OFFSETS.brushes, v.brushes, true);
  view.setUint32(at + SIM_OFFSETS.melt, MELT_STEPS, true);
  view.setFloat32(at + SIM_OFFSETS.radius, v.radius, true);
  view.setFloat32(at + SIM_OFFSETS.spawn, SPAWN, true);
}
