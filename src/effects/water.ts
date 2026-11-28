// Water's script side (plans/shader-effects.md, part 8): the numbers copied from Aquaclysm's tuning, the fixed pool of
// particles and how they start, the two streams and the pointer's pour, how many fixed steps a clock reading holds, the
// page's move in whole cells, and the shape of what a test asks of the GPU. The liquid is Aquaclysm's, cut down: see the
// top of src/effects/water-step.wgsl for what was copied and from which commit. Pure.
import { createCellScroll, createSteps, type Point } from './sim';
import type { Block } from './boxes';

// From ~/projects/water/src/tuning.js, as they were at the commit named in water-step.wgsl. Lengths there are in level
// pixels; here they are CSS pixels of the view.
/** A cell's side, and the particles to a cell at rest. */
export const CELL = 2;
export const REST = 2;
/** The fixed step, and the substeps it is cut into. */
export const STEP = 1 / 60;
export const SUBSTEPS = 6;
export const GRAVITY = 360;
/** How hard compressed liquid pushes back, and how much of its neighbours' velocity a particle takes on. */
export const STIFFNESS = 100000;
export const VISCOSITY = 0.06;

/** The particles: a pool that never changes once made, poured again as they leave the view. 16,000 is for the reference view. */
export const POOL = 16000;
/** The reference view the pool is 16,000 for, CSS pixels, and the least and most particles a view gets. */
export const POOL_VIEW = { width: 1280, height: 800 } as const;
export const POOL_MIN = 1500;
export const POOL_MAX = 64000;

/** The pool for a view: 16,000 at 1280 by 800, in proportion to the area, so that a narrow view is not flooded. */
export function poolFor(cssWidth: number, cssHeight: number, amount: number = POOL): number {
  const n = Math.round(
    (amount * Math.max(0, cssWidth) * Math.max(0, cssHeight)) / (POOL_VIEW.width * POOL_VIEW.height),
  );
  return Math.min(POOL_MAX, Math.max(POOL_MIN, n));
}
/** Seconds over which the pool is first poured. */
export const POUR_SPREAD = 10;
/** Rectangles a census may be asked for at once: the shader's array holds this many. */
export const CENSUS_RECTS = 4;

export function waterGrid(cssWidth: number, cssHeight: number, maxSide: number): { width: number; height: number } {
  const side = (css: number) => Math.min(Math.max(1, Math.ceil(css / CELL)), Math.max(1, maxSide));
  return { width: side(cssWidth), height: side(cssHeight) };
}

/** Six floats a particle, as Aquaclysm has them: place, velocity, a timer, and its state (negative while it waits). */
export const PARTICLE_FLOATS = 6;

/**
 * Every particle waiting, off the view, with its wait set so that the pool is poured evenly over POUR_SPREAD seconds:
 * the water arrives as two streams and not as a slab. All chance here is the index, so every start is the same.
 */
export function initialParticles(count: number): Float32Array<ArrayBuffer> {
  const particles = new Float32Array(count * PARTICLE_FLOATS);
  for (let i = 0; i < count; i++) {
    const at = i * PARTICLE_FLOATS;
    particles[at] = -64;
    particles[at + 1] = -64;
    particles[at + 4] = (POUR_SPREAD * i) / count;
    particles[at + 5] = -1;
  }
  return particles;
}

/** A place water is poured in: a box in view pixels and the velocity it is laid with. */
export interface Inlet {
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
}

/** The two streams that pour from the top of a view `viewWidth` CSS px wide. */
export function streams(viewWidth: number): Inlet[] {
  const width = Math.min(8, viewWidth / 4);
  return [0.3, 0.7].map((share) => ({
    x: Math.max(0, Math.min(viewWidth - width, viewWidth * share - width / 2)),
    y: 3,
    width,
    height: 4,
    vx: 0,
    vy: 160,
  }));
}

/** What the streams are placed from: the view's height, how far the page is scrolled, and the page's blocks. */
export interface StreamPlace {
  viewHeight: number;
  scrollTop: number;
  blocks: readonly Block[];
}

/**
 * The two streams for a page. They start just below the lowest full-width section rule that is above the middle of the
 * view (the header's, at the top of the page), so that a rule does not dam them, and from the top of the view once that
 * rule has scrolled away. They are poured over the letters of the first heading below that start, at 25% and 60% of its
 * width. With no such heading, they are where `streams` puts them.
 */
export function streamsFor(viewWidth: number, place: StreamPlace): Inlet[] {
  const base = streams(viewWidth);
  const { viewHeight, scrollTop, blocks } = place;
  let top = 3;
  for (const k of blocks) {
    const bottom = k.y + k.height - scrollTop;
    if (k.kind === 'rule' && k.width >= viewWidth * 0.9 && bottom <= viewHeight / 2) top = Math.max(top, bottom + 3);
  }
  const heading = blocks
    .filter((k) => k.kind === 'heading' && k.y - scrollTop >= top && k.y - scrollTop < viewHeight)
    .sort((p, q) => p.y - q.y)
    .at(0);
  return base.map((s, i) => {
    const share = [0.25, 0.6][i];
    const x = heading ? heading.x + heading.width * share - s.width / 2 : s.x;
    return { ...s, x: Math.max(0, Math.min(viewWidth - s.width, x)), y: top };
  });
}

export interface WaterPlan {
  kind: 'water';
  steps: number;
  first: number;
  /** Cells to move the water by before the steps. */
  shift: Point;
  streams: Inlet[];
  /** Where the pointer is held down, in view pixels, or null. */
  pour: Point | null;
  /** The Flow setting (what gravity is scaled by) and the Thickness setting (the viscosity). */
  flow: number;
  thickness: number;
}

/** What the Flow and Thickness settings are, handed in each frame. */
export interface WaterLook {
  flow: number;
  thickness: number;
}

export interface Water {
  reset(x: number, y: number): void;
  /** The pointer is held down here, or let go (null). */
  pour(at: Point | null): void;
  plan(now: number, scroll: Point, viewWidth: number, limit: number, place?: StreamPlace, look?: WaterLook): WaterPlan;
}

export function createWater(): Water {
  const counter = createSteps(STEP, Infinity);
  const scroll = createCellScroll(CELL);
  let pouring: Point | null = null;
  let taken = 0;
  return {
    reset(x, y) {
      scroll.reset(x, y);
      counter.reset();
      taken = 0;
      pouring = null;
    },
    pour(at) {
      pouring = at ? { x: at.x, y: at.y } : null;
    },
    plan(now, at, viewWidth, limit, place, look = { flow: 1, thickness: VISCOSITY }) {
      const n = counter.advance(now, limit);
      const shift = scroll.move(at.x, at.y);
      const plan: WaterPlan = {
        kind: 'water',
        steps: n,
        first: taken,
        shift,
        streams: place ? streamsFor(viewWidth, place) : streams(viewWidth),
        pour: pouring ? { ...pouring } : null,
        flow: look.flow,
        thickness: look.thickness,
      };
      taken += n;
      return plan;
    },
  };
}

/** Bytes of one `Sim` slot (water-step.wgsl's struct), and where each field sits. A test holds them to WGSL's own. */
export const SIM_BYTES = 48;
export const SIM_OFFSETS = {
  grid: 0,
  count: 8,
  frame: 12,
  dt: 16,
  gravity: 20,
  stiffness: 24,
  rest: 28,
  visc: 32,
  pour: 36,
  shift: 40,
} as const;

export interface SimValues {
  width: number;
  height: number;
  /** Particles in the pool. */
  count: number;
  frame: number;
  /** Cells the water moves by this substep (the page's move), nonzero only for the shifting pass. */
  shift: Point;
  pour: boolean;
  /** CSS pixels a second squared, as written: GRAVITY times the Flow setting. */
  gravity: number;
  /** The Thickness setting. */
  visc: number;
}

export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setUint32(at + SIM_OFFSETS.grid, v.width, true);
  view.setUint32(at + SIM_OFFSETS.grid + 4, v.height, true);
  view.setUint32(at + SIM_OFFSETS.count, v.count, true);
  view.setUint32(at + SIM_OFFSETS.frame, v.frame >>> 0, true);
  view.setFloat32(at + SIM_OFFSETS.dt, STEP / SUBSTEPS, true);
  view.setFloat32(at + SIM_OFFSETS.gravity, v.gravity, true);
  view.setFloat32(at + SIM_OFFSETS.stiffness, STIFFNESS, true);
  view.setFloat32(at + SIM_OFFSETS.rest, REST, true);
  view.setFloat32(at + SIM_OFFSETS.visc, v.visc, true);
  view.setUint32(at + SIM_OFFSETS.pour, v.pour ? 1 : 0, true);
  view.setFloat32(at + SIM_OFFSETS.shift, v.shift.x * CELL, true);
  view.setFloat32(at + SIM_OFFSETS.shift + 4, v.shift.y * CELL, true);
}

/** What a census of the particles says, read back from the GPU. */
export interface Census {
  /** Particles in the pool: live and waiting, which never changes. */
  total: number;
  live: number;
  waiting: number;
  /** Live particles whose cell is solid: always 0. */
  inSolid: number;
  /** For each rectangle asked for (view pixels): the live particles in it, and those of them that are slow. */
  rects: { count: number; slow: number }[];
}
