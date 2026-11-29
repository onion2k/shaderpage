// Dissolve's script side (plans/dissolve-ink-garden.md, part 4). The page's content is cut into cells (2 CSS px, more for
// a big view) and each cell of content is a grain with a home. A pointer moving faster than Break speed breaks the
// grains within half a brush of its path loose, with its velocity; a press bursts them outward. Loose grains drift on a
// slow swirl of air, and fall and pile where Gravity is set (dissolve-step.wgsl, run by src/canvas/dissolve-gpu.ts); once nothing has broken for Reform after seconds, or as
// soon as the page scrolls, every one flies home, and the page is exactly as it was. This module decides what is broken
// where, when to reform, and when frames are wanted (Dissolve is not ambient: at rest it draws nothing). The records are
// a ring by page row, so a row scrolled into view takes the record of the row that left: `ringRow`. Pure.
import { createSteps, trail, type Point } from './sim';

/** One step, seconds: short enough that a grain moves at most one cell a step at its fastest. */
export const DISSOLVE_STEP = 1 / 240;
/** The most records (cells of the view) the grid may have: past it, the cell grows. */
export const MAX_RECORDS = 512_000;
/** Breaks and bursts one frame may carry: the shader's arrays hold these many. */
export const MAX_BREAKS = 64;
export const MAX_BURSTS = 8;
/** Seconds the slowest grain takes to fly home; past it, it is home. */
export const RETURN_MAX = 1.3;
/** The least time between two readings of the pointer, for its speed: a held clock has none. */
const LEAST_DT = 1 / 60;

export interface DissolveSettings {
  /** The brush's width, CSS px. */
  brush: number;
  /** The pointer's least speed that breaks grains loose, CSS px a second. */
  breakSpeed: number;
  /** What gravity is scaled by. */
  gravity: number;
  /** Seconds with nothing broken before the grains fly home. */
  reform: number;
}

export interface DissolveGrid {
  /** A cell's side, CSS px. */
  cell: number;
  cols: number;
  /** One more than the view holds: a view scrolled part of a cell shows part of a row more. */
  rows: number;
}

export function dissolveGrid(cssWidth: number, cssHeight: number): DissolveGrid {
  const fit = (cell: number) => ({
    cell,
    cols: Math.max(1, Math.ceil(cssWidth / cell)),
    rows: Math.max(1, Math.ceil(cssHeight / cell)) + 1,
  });
  let cell = 2;
  let g = fit(cell);
  while (g.cols * g.rows > MAX_RECORDS) g = fit(++cell);
  return g;
}

/** The record row that holds a page row: rows a whole grid apart share one, and no two rows of one view do. */
export function ringRow(pageRow: number, rows: number): number {
  return ((pageRow % rows) + rows) % rows;
}

/** A point of a fast move: page CSS px, the pointer's velocity there (CSS px a second), and the brush's radius. */
export interface Break {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface Burst {
  x: number;
  y: number;
  r: number;
}

export interface DissolvePlan {
  kind: 'dissolve';
  steps: number;
  /** The page's scroll offset at this reading, CSS px. */
  page: Point;
  breaks: Break[];
  bursts: Burst[];
  /** Every loose grain flies home. */
  reform: boolean;
  gravity: number;
  /** Steps taken before these, for the hashed choices. */
  first: number;
}

export const SIM_BYTES = 56;
export const SIM_OFFSETS = {
  grid: 0,
  page: 8,
  cell: 16,
  top: 20,
  breaks: 24,
  bursts: 28,
  reform: 32,
  first: 36,
  dt: 40,
  gravity: 44,
  step: 48,
} as const;

/** One grain, as dissolve-step.wgsl's `Grain`: where it is and how it moves (page cells), its colour, its state. */
export const GRAIN_BYTES = 32;
export const GRAIN_OFFSETS = { pos: 0, vel: 8, colour: 16, state: 20, t: 24, row: 28 } as const;
/** A grain's states: at home (drawn as the page), loose (falling or resting), flying home. */
export const HOME = 0;
export const LOOSE = 1;
export const RESTING = 2;
export const RETURNING = 3;

export interface SimValues {
  cols: number;
  rows: number;
  cell: number;
  /** The page row at the top of the view. */
  top: number;
  page: Point;
  breaks: number;
  bursts: number;
  reform: boolean;
  /** The first step of a frame: breaks and bursts are laid down by it. */
  first: boolean;
  gravity: number;
  step: number;
}

export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setUint32(at + SIM_OFFSETS.grid, v.cols, true);
  view.setUint32(at + SIM_OFFSETS.grid + 4, v.rows, true);
  view.setFloat32(at + SIM_OFFSETS.page, v.page.x, true);
  view.setFloat32(at + SIM_OFFSETS.page + 4, v.page.y, true);
  view.setFloat32(at + SIM_OFFSETS.cell, v.cell, true);
  view.setInt32(at + SIM_OFFSETS.top, v.top, true);
  view.setUint32(at + SIM_OFFSETS.breaks, v.breaks, true);
  view.setUint32(at + SIM_OFFSETS.bursts, v.bursts, true);
  view.setUint32(at + SIM_OFFSETS.reform, v.reform ? 1 : 0, true);
  view.setUint32(at + SIM_OFFSETS.first, v.first ? 1 : 0, true);
  view.setFloat32(at + SIM_OFFSETS.dt, DISSOLVE_STEP, true);
  view.setFloat32(at + SIM_OFFSETS.gravity, v.gravity, true);
  view.setUint32(at + SIM_OFFSETS.step, v.step >>> 0, true);
}

export interface Dissolve {
  /** The effect is drawn from now: the grains are all at home. */
  reset(x: number, y: number): void;
  /** The pointer is here, in the view and in the page (CSS px), at this time. */
  brush(view: Point, page: Point, now: number): void;
  /** A press at a page point. */
  press(page: Point, now: number): void;
  leave(): void;
  /** For a test: hold the grains loose (no reform), or let go. */
  hold(on: boolean): void;
  plan(now: number, scroll: Point, limit: number, settings: DissolveSettings): DissolvePlan;
  busy(now: number, settings: DissolveSettings): boolean;
}

export function createDissolve(): Dissolve {
  const counter = createSteps(DISSOLVE_STEP, Infinity);
  let breaks: Break[] = [];
  let bursts: Burst[] = [];
  let last: { page: Point; time: number } | null = null;
  /** The time of the last break or burst, or null when every grain is home. */
  let broken: number | null = null;
  /** When the page's scroll sent the grains home, since the last break. */
  let scrolledAt: number | null = null;
  let held = false;
  let scroll: Point | null = null;
  let known: DissolveSettings | null = null;

  const radius = () => (known?.brush ?? 40) / 2;

  return {
    reset(x, y) {
      counter.reset();
      breaks = [];
      bursts = [];
      last = null;
      broken = null;
      scrolledAt = null;
      scroll = { x, y };
    },
    brush(_view, page, now) {
      const prev = last;
      last = { page: { x: page.x, y: page.y }, time: now };
      if (!prev) return;
      const dt = Math.max(now - prev.time, LEAST_DT);
      const vx = (page.x - prev.page.x) / dt;
      const vy = (page.y - prev.page.y) / dt;
      if (Math.hypot(vx, vy) < (known?.breakSpeed ?? 1400)) return;
      const r = radius();
      for (const p of trail(prev.page, page, r)) breaks.push({ x: p.x, y: p.y, vx, vy, r });
      if (breaks.length > MAX_BREAKS) breaks = breaks.slice(breaks.length - MAX_BREAKS);
      broken = now;
      scrolledAt = null;
    },
    press(page, now) {
      bursts.push({ x: page.x, y: page.y, r: radius() });
      if (bursts.length > MAX_BURSTS) bursts = bursts.slice(bursts.length - MAX_BURSTS);
      broken = now;
      scrolledAt = null;
    },
    leave() {
      last = null;
    },
    hold(on) {
      held = on;
    },
    plan(now, at, limit, settings) {
      known = settings;
      if (scroll && (at.x !== scroll.x || at.y !== scroll.y) && broken !== null && scrolledAt === null)
        scrolledAt = now;
      scroll = { x: at.x, y: at.y };
      const first = counter.taken;
      const steps = counter.advance(now, limit);
      const give = steps > 0;
      const out = { breaks: give ? breaks : [], bursts: give ? bursts : [] };
      if (give) {
        breaks = [];
        bursts = [];
      }
      const reform = !held && broken !== null && (scrolledAt !== null || now - broken >= settings.reform);
      return {
        kind: 'dissolve',
        steps,
        page: { x: at.x, y: at.y },
        ...out,
        reform,
        gravity: settings.gravity,
        first,
      };
    },
    busy(now, settings) {
      known = settings;
      if (broken === null) return false;
      if (held) return true;
      const sent = scrolledAt ?? broken + settings.reform;
      return now <= sent + RETURN_MAX;
    },
  };
}
