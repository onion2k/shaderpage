// Smoke and fire's script side (plans/shader-effects.md, part 7): the grid in cells of 4 CSS px, the fuel lines along the
// heading tops in cells, how many fixed steps a clock reading holds, the page's move in whole cells, and where the
// pointer stirred and pressed, in cells. The fluid's rules (advection, buoyancy from heat, vorticity confinement, about
// 20 Jacobi pressure iterations, solid cells as walls) are in smoke-step.wgsl, run by src/canvas/smoke-gpu.ts. Pure.
import { MAX_FUEL, type Block } from './boxes';
import { createCellScroll, createSteps, trail, type Point } from './sim';

/** A cell's side, CSS pixels: a quarter of the view's width in cells for a 1280 px view. */
export const SMOKE_CELL = 4;
/** One simulation step, seconds. */
export const SMOKE_STEP = 1 / 60;
/** Jacobi iterations on the pressure each step. Even, so that the pressure ends where it began. */
export const JACOBI = 20;
/** Places of the pointer, and gusts, one frame may carry: the shader's arrays hold these many. */
export const MAX_STIR = 64;
export const MAX_GUSTS = 16;
/** The pointer's fastest stir, cells a second. */
export const STIR_SPEED_MAX = 150;
/** How hard the fuel burns at rest, 0..1.3: the setting's default (settings.ts), and what the test API's held light overrides with 1. */
export const FIRE_POWER = 0.85;
/** A press's gust, and the weaker one the test API holds, which blows every step. */
export const GUST_POWER = 1;
export const HELD_POWER = 0.12;
export function smokeGrid(cssWidth: number, cssHeight: number, maxSide: number): { width: number; height: number } {
  const side = (css: number) => Math.min(Math.max(1, Math.ceil(css / SMOKE_CELL)), Math.max(1, maxSide));
  return { width: side(cssWidth), height: side(cssHeight) };
}

/** A heading's box in cells of the view: the flames rise from the tops of the letters inside it. */
export interface FuelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** The boxes of the headings that are in the view, in cells of the view, nearest the top first, at most eight. */
export function fuelCells(blocks: readonly Block[], viewTop: number, viewHeight: number): FuelBox[] {
  const spare = 8;
  const rows = viewHeight / SMOKE_CELL;
  return blocks
    .filter((b) => b.kind === 'heading')
    .map((b) => ({
      x1: b.x / SMOKE_CELL,
      y1: (b.y - viewTop) / SMOKE_CELL,
      x2: (b.x + b.width) / SMOKE_CELL,
      y2: (b.y + b.height - viewTop) / SMOKE_CELL,
    }))
    .filter((c) => c.y2 >= -spare && c.y1 <= rows + spare)
    .sort((a, b) => a.y1 - b.y1)
    .slice(0, MAX_FUEL);
}

export interface Stir {
  /** Cells of the view. */
  x: number;
  y: number;
  /** Cells a second. */
  vx: number;
  vy: number;
}

export interface Gust {
  x: number;
  y: number;
  power: number;
}

export interface SmokePlan {
  kind: 'smoke';
  steps: number;
  first: number;
  /** Cells to move the fluid by before the steps. */
  shift: Point;
  fuel: FuelBox[];
  /** How hard the fuel burns, 0..1.3. */
  power: number;
  /** The Rise setting: what the lift from heat is scaled by. */
  rise: number;
  stir: Stir[];
  gusts: Gust[];
  /** Where the test API holds a gust, in cells; blown every step. */
  held: Point | null;
}

export interface Smoke {
  reset(x: number, y: number): void;
  /** The pointer is here (CSS pixels from the view's corner) at this time: the fluid is stirred along its path. */
  stir(at: Point, now: number): void;
  /** The pointer left, so its next place is not joined to its last. */
  leave(): void;
  /** A press: a gust. */
  press(at: Point): void;
  /** The test API's hold: a gust that blows every step, or null to let go. */
  hold(at: Point | null): void;
  plan(now: number, scroll: Point, fuel: readonly FuelBox[], power: number, limit: number, rise?: number): SmokePlan;
}

export function createSmoke(): Smoke {
  const counter = createSteps(SMOKE_STEP, Infinity);
  const scroll = createCellScroll(SMOKE_CELL);
  let stirs: Stir[] = [];
  let gusts: Gust[] = [];
  let held: Point | null = null;
  let last: { at: Point; time: number } | null = null;
  let taken = 0;

  return {
    reset(x, y) {
      scroll.reset(x, y);
      counter.reset();
      taken = 0;
      stirs = [];
      gusts = [];
      held = null;
      last = null;
    },
    stir(at, now) {
      let vx = 0;
      let vy = 0;
      if (last) {
        // A held clock has no time between two moves, so a step's worth is taken.
        const dt = Math.max(now - last.time, SMOKE_STEP);
        vx = (at.x - last.at.x) / dt / SMOKE_CELL;
        vy = (at.y - last.at.y) / dt / SMOKE_CELL;
        const speed = Math.hypot(vx, vy);
        if (speed > STIR_SPEED_MAX) {
          vx *= STIR_SPEED_MAX / speed;
          vy *= STIR_SPEED_MAX / speed;
        }
      }
      for (const p of trail(last?.at ?? null, at, SMOKE_CELL * 3)) {
        stirs.push({ x: p.x / SMOKE_CELL, y: p.y / SMOKE_CELL, vx, vy });
      }
      last = { at, time: now };
      if (stirs.length > MAX_STIR) stirs = stirs.slice(stirs.length - MAX_STIR);
    },
    leave() {
      last = null;
    },
    press(at) {
      gusts.push({ x: at.x / SMOKE_CELL, y: at.y / SMOKE_CELL, power: GUST_POWER });
      if (gusts.length > MAX_GUSTS) gusts = gusts.slice(gusts.length - MAX_GUSTS);
    },
    hold(at) {
      held = at ? { x: at.x / SMOKE_CELL, y: at.y / SMOKE_CELL } : null;
    },
    plan(now, at, fuel, power, limit, rise = 1) {
      const n = counter.advance(now, limit);
      const shift = scroll.move(at.x, at.y);
      const plan: SmokePlan = {
        kind: 'smoke',
        steps: n,
        first: taken,
        shift,
        fuel: fuel.slice(0, MAX_FUEL),
        power,
        rise,
        stir: stirs.slice(),
        gusts: gusts.slice(),
        held,
      };
      taken += n;
      // What the pointer did is spent by a step that takes it; with none due it waits for the next frame.
      if (n > 0) {
        stirs = [];
        gusts = [];
      }
      return plan;
    },
  };
}

/** Bytes of one `Sim` slot (smoke-step.wgsl's struct), and where each field sits. A test holds them to WGSL's own. */
export const SIM_BYTES = 56;
export const SIM_OFFSETS = {
  grid: 0,
  step: 8,
  fuels: 12,
  shift: 16,
  stirs: 24,
  gusts: 28,
  held: 32,
  dt: 40,
  fire: 44,
  rise: 48,
} as const;

export interface SimValues {
  width: number;
  height: number;
  step: number;
  fuels: number;
  /** How hard the fuel burns, 0..1. */
  power: number;
  rise: number;
  shift: Point;
  stirs: number;
  gusts: number;
  held: Point | null;
}

export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setUint32(at + SIM_OFFSETS.grid, v.width, true);
  view.setUint32(at + SIM_OFFSETS.grid + 4, v.height, true);
  view.setUint32(at + SIM_OFFSETS.step, v.step >>> 0, true);
  view.setUint32(at + SIM_OFFSETS.fuels, v.fuels, true);
  view.setInt32(at + SIM_OFFSETS.shift, v.shift.x, true);
  view.setInt32(at + SIM_OFFSETS.shift + 4, v.shift.y, true);
  view.setUint32(at + SIM_OFFSETS.stirs, v.stirs, true);
  view.setUint32(at + SIM_OFFSETS.gusts, v.gusts, true);
  view.setFloat32(at + SIM_OFFSETS.held, v.held ? v.held.x : -1, true);
  view.setFloat32(at + SIM_OFFSETS.held + 4, v.held ? v.held.y : -1, true);
  view.setFloat32(at + SIM_OFFSETS.dt, SMOKE_STEP, true);
  view.setFloat32(at + SIM_OFFSETS.fire, v.power, true);
  view.setFloat32(at + SIM_OFFSETS.rise, v.rise, true);
}
