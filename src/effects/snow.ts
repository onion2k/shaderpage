// Snow's script side (plans/shader-effects.md, part 6): soft particle flakes, as Chris asked on 2026-11-28 in place of
// the falling-sand grid. This holds what a view is given: how many flakes, their fixed sizes and speeds and where they
// start, how many fixed steps a clock reading holds, how far the page moved in CSS pixels, and where the pointer
// brushed. The rules the flakes are stepped by are in snow-step.wgsl and run from src/canvas/snow-gpu.ts; the draw
// of them as soft discs is snow-flakes.wgsl and snow.wgsl. Pure: time is handed in, there is no DOM and no GPU.
import { createCellScroll, createSteps, trail, type Point } from './sim';

/** A cell of the solid grid the flakes land on (made from the page, solid.wgsl), CSS pixels: fine, so that a flake rests on what it lands on and not a pixel or two above it. */
export const SNOW_CELL = 1;
/** One simulation step, seconds. */
export const SNOW_STEP = 1 / 60;

/** The flakes a 1280 by 800 view holds, and the least and most any view does. */
export const FLAKES = 1500;
export const FLAKES_VIEW = { width: 1280, height: 800 } as const;
export const FLAKES_MIN = 300;
export const FLAKES_MAX = 6000;
/** A flake's radius and how fast it falls, each its own for good: CSS pixels, and CSS pixels a second. */
export const RADIUS_RANGE = { min: 2, max: 4 } as const;
export const SPEED_RANGE = { min: 40, max: 100 } as const;
/** Seconds a flake rests before it fades, and the seconds it fades for, after which it starts again at the top. */
export const REST_RANGE = { min: 6, max: 12 } as const;
export const FADE_SECONDS = 1;
/** A flake within this many CSS px above a surface lands, with this chance each step. */
export const LAND_BAND = 3;
export const LAND_CHANCE = 0.5;
/** How near the pointer knocks resting flakes loose, CSS pixels. */
export const BRUSH_RADIUS = 24;
/** Brush points one frame may carry: the shader's array holds this many. */
export const MAX_BRUSH = 256;
/** The page's move is carried in whole units of this many CSS pixels, with the remainder kept, so that none is lost. */
export const SCROLL_UNIT = 0.25;

/** The flakes for a view in CSS pixels, in proportion to its area as water's pool is, and held between two limits. */
export function flakesFor(cssWidth: number, cssHeight: number): number {
  const n = Math.round(
    (FLAKES * Math.max(0, cssWidth) * Math.max(0, cssHeight)) / (FLAKES_VIEW.width * FLAKES_VIEW.height),
  );
  return Math.min(FLAKES_MAX, Math.max(FLAKES_MIN, n));
}

/** The solid grid in cells for a view in CSS pixels, each side clamped to the GPU's largest texture. */
export function snowGrid(cssWidth: number, cssHeight: number, maxSide: number): { width: number; height: number } {
  const side = (css: number) => Math.min(Math.max(1, Math.ceil(css / SNOW_CELL)), Math.max(1, maxSide));
  return { width: side(cssWidth), height: side(cssHeight) };
}

// The same hash as snow-step.wgsl's `chance` (a PCG), so that what the script starts a flake with is as repeatable as
// what the shader does with it: a stepped test gets the same picture every run.
function pcg(v: number): number {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
function chance(a: number, b: number): number {
  return pcg((a ^ pcg(b)) >>> 0) / 4294967295;
}

/** Floats in one flake's record (snow-step.wgsl's `Flake`), and where each field sits in it, in floats. A test holds these to WGSL's own. */
export const FLAKE_FLOATS = 12;
export const FLAKE_BYTES = FLAKE_FLOATS * 4;
export const FLAKE_OFFSETS = {
  x: 0,
  y: 1,
  kickX: 2,
  kickY: 3,
  timer: 4,
  life: 5,
  mode: 6,
  gen: 7,
  radius: 8,
  speed: 9,
  phase: 10,
} as const;

/**
 * The flakes as they start: spread over the view so that snow is falling when it is first drawn, each its own radius,
 * fall speed and sway phase for good, all falling. Every number is a hash of the flake's index.
 */
export function initialFlakes(count: number, cssWidth: number, cssHeight: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(count * FLAKE_FLOATS);
  const spread = (lo: number, hi: number, h: number) => lo + (hi - lo) * h;
  for (let i = 0; i < count; i++) {
    const at = i * FLAKE_FLOATS;
    out[at + FLAKE_OFFSETS.x] = Math.min(cssWidth * 0.999999, chance(i, 1) * cssWidth);
    out[at + FLAKE_OFFSETS.y] = Math.min(cssHeight * 0.999999, chance(i, 2) * cssHeight);
    out[at + FLAKE_OFFSETS.radius] = spread(RADIUS_RANGE.min, RADIUS_RANGE.max, chance(i, 3));
    out[at + FLAKE_OFFSETS.speed] = spread(SPEED_RANGE.min, SPEED_RANGE.max, chance(i, 4));
    out[at + FLAKE_OFFSETS.phase] = chance(i, 5) * Math.PI * 2;
  }
  return out;
}

/** What the GPU is told to do for one frame. */
export interface SnowPlan {
  kind: 'snow';
  /** Whole steps to take. */
  steps: number;
  /** Steps taken before these, for the shader's chance and for the sway's time. */
  first: number;
  /** CSS pixels to move the resting flakes by before the steps: up as the page scrolls down. */
  shift: Point;
  /** Where the pointer brushed since the last frame that took a step, in CSS pixels, in order. */
  brush: Point[];
  /** The brush's radius, CSS pixels. */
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
  const scroll = createCellScroll(SCROLL_UNIT);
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
      for (const p of trail(last, at, BRUSH_RADIUS / 2)) pending.push({ x: p.x, y: p.y });
      last = at;
      if (pending.length > MAX_BRUSH) pending = pending.slice(pending.length - MAX_BRUSH);
    },
    leave() {
      last = null;
    },
    plan(now, at, max) {
      const n = counter.advance(now, max);
      const units = scroll.move(at.x, at.y);
      const plan: SnowPlan = {
        kind: 'snow',
        steps: n,
        first: taken,
        shift: { x: units.x * SCROLL_UNIT, y: units.y * SCROLL_UNIT },
        brush: pending.slice(),
        radius: BRUSH_RADIUS,
      };
      taken += n;
      // The brush is spent by a step that takes it; with none due it waits for the next frame.
      if (n > 0) pending = [];
      return plan;
    },
  };
}

/** Bytes of one `Sim` slot the GPU reads (snow-step.wgsl's struct), and where each field sits in it. A test holds these to WGSL's own. */
export const SIM_BYTES = 32;
export const SIM_OFFSETS = {
  view: 0,
  count: 8,
  step: 12,
  shift: 16,
  brushes: 24,
  radius: 28,
} as const;

export interface SimValues {
  /** The view, CSS pixels. */
  width: number;
  height: number;
  count: number;
  step: number;
  shift: Point;
  brushes: number;
  radius: number;
}

/** Writes one step's `Sim` struct at a byte offset of a buffer. */
export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setFloat32(at + SIM_OFFSETS.view, v.width, true);
  view.setFloat32(at + SIM_OFFSETS.view + 4, v.height, true);
  view.setUint32(at + SIM_OFFSETS.count, v.count, true);
  view.setUint32(at + SIM_OFFSETS.step, v.step >>> 0, true);
  view.setFloat32(at + SIM_OFFSETS.shift, v.shift.x, true);
  view.setFloat32(at + SIM_OFFSETS.shift + 4, v.shift.y, true);
  view.setUint32(at + SIM_OFFSETS.brushes, v.brushes, true);
  view.setFloat32(at + SIM_OFFSETS.radius, v.radius, true);
}
