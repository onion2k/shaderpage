// Ink bleed's script side (plans/dissolve-ink-garden.md, part 3): the grid in cells of 2 CSS px over the view, where the
// pointer wets the paper (points in cells along its path, a press a bigger splash), how many fixed steps a reading of
// the clock holds, the page's move in whole cells, and when frames are wanted. The bleed's rules (the wetting, the
// drying, the ink drawn from the content's edges into wet paper along the fibres, the fade) are in ink-step.wgsl, run
// by src/canvas/ink-gpu.ts. Ink is not ambient: it asks for frames (`busy`) while any paper may be wet and while dry ink
// fades, and between those it draws nothing. Pure: time is handed in, there is no DOM and no GPU.
import { createCellScroll, createSteps, trail, type Point } from './sim';

/** A cell's side, CSS pixels. */
export const INK_CELL = 2;
/** One step, seconds. */
export const INK_STEP = 1 / 60;
/** Diffusion substeps in one step (ink-gpu.ts runs this many bleed passes). Even, so the ink ends where it began. */
export const SUBSTEPS = 4;
/** Wet places one frame may carry: the shader's array holds these many. */
export const MAX_WETS = 64;
/** A press wets this many times the brush's radius. */
export const SPLASH = 1.6;
/** Seconds dry ink takes to fade out, once it has been dry for the Fades after setting. */
export const FADE_TIME = 5;
/** Seconds past the last wetting's drying that the busy window is held open, for paper wet later by wicking. */
export const WICK_MARGIN = 0.5;

export interface InkSettings {
  /** The brush's width, CSS px. */
  brush: number;
  /** What the bleed's rate is scaled by. */
  spread: number;
  /** Seconds full wetness takes to dry. */
  dries: number;
  /** Seconds ink stays once dry, before it fades. */
  fades: number;
}

export function inkGrid(cssWidth: number, cssHeight: number, maxSide: number): { width: number; height: number } {
  const side = (css: number) => Math.min(Math.max(1, Math.ceil(css / INK_CELL)), Math.max(1, maxSide));
  return { width: side(cssWidth), height: side(cssHeight) };
}

/** A place the brush wet: its centre and radius, in cells of the view. */
export interface Wet {
  x: number;
  y: number;
  r: number;
}

export interface InkPlan {
  kind: 'ink';
  steps: number;
  /** The clock's seconds at this reading: the last step is at this time, each before it a step earlier. */
  now: number;
  /** Cells to move the fields by, before the steps. */
  shift: Point;
  /** How far the page is scrolled, in cells: the fibres are fixed to the page, not to the view. */
  origin: Point;
  wets: Wet[];
  spread: number;
  dries: number;
  fades: number;
}

export const SIM_BYTES = 48;
export const SIM_OFFSETS = {
  grid: 0,
  shift: 8,
  origin: 16,
  wets: 24,
  time: 28,
  dt: 32,
  spread: 36,
  evap: 40,
  fades: 44,
} as const;

export interface SimValues {
  width: number;
  height: number;
  shift: Point;
  origin: Point;
  wets: number;
  time: number;
  spread: number;
  dries: number;
  fades: number;
}

export function packSim(view: DataView, at: number, v: SimValues): void {
  view.setUint32(at + SIM_OFFSETS.grid, v.width, true);
  view.setUint32(at + SIM_OFFSETS.grid + 4, v.height, true);
  view.setInt32(at + SIM_OFFSETS.shift, v.shift.x, true);
  view.setInt32(at + SIM_OFFSETS.shift + 4, v.shift.y, true);
  view.setFloat32(at + SIM_OFFSETS.origin, v.origin.x, true);
  view.setFloat32(at + SIM_OFFSETS.origin + 4, v.origin.y, true);
  view.setUint32(at + SIM_OFFSETS.wets, v.wets, true);
  view.setFloat32(at + SIM_OFFSETS.time, v.time, true);
  view.setFloat32(at + SIM_OFFSETS.dt, INK_STEP, true);
  view.setFloat32(at + SIM_OFFSETS.spread, v.spread, true);
  // Full wetness (1) dries in `dries` seconds.
  view.setFloat32(at + SIM_OFFSETS.evap, 1 / Math.max(INK_STEP, v.dries), true);
  view.setFloat32(at + SIM_OFFSETS.fades, v.fades, true);
}

export interface Ink {
  /** The effect is drawn from now, from this scroll: the fields are new and nothing is wet. */
  reset(x: number, y: number): void;
  /** The pointer is here (CSS px from the view's corner) at this time: the paper is wet along its path. */
  brush(at: Point, now: number): void;
  /** A press: a bigger splash where it is. */
  splash(at: Point, now: number): void;
  /** The pointer left: its next place is not joined to its last. */
  leave(): void;
  plan(now: number, scroll: Point, limit: number, settings: InkSettings): InkPlan;
  /** Whether frames are wanted: any paper may be wet, or dry ink may be fading. */
  busy(now: number, settings: InkSettings): boolean;
}

export function createInk(): Ink {
  const counter = createSteps(INK_STEP, Infinity);
  const scroll = createCellScroll(INK_CELL);
  let wets: Wet[] = [];
  let last: Point | null = null;
  let radius = 24;
  /** The first and the last wetting of the run of wet and fading now going on; null when there is none. */
  let first: number | null = null;
  let latest = -Infinity;
  /** The latest settings seen, so that a wetting knows how long the run it joins lasts. */
  let known: InkSettings | null = null;

  function wetted(now: number): void {
    const s = known;
    const over = s ? latest + s.dries + s.fades + FADE_TIME : Infinity;
    if (first === null || now > over) first = now;
    latest = Math.max(latest, now);
  }

  function add(points: Point[], r: number): void {
    for (const p of points) wets.push({ x: p.x / INK_CELL, y: p.y / INK_CELL, r });
    if (wets.length > MAX_WETS) wets = wets.slice(wets.length - MAX_WETS);
  }

  return {
    reset(x, y) {
      scroll.reset(x, y);
      counter.reset();
      wets = [];
      last = null;
      first = null;
      latest = -Infinity;
    },
    brush(at, now) {
      const r = radius / INK_CELL;
      add(trail(last, at, radius), r);
      last = { x: at.x, y: at.y };
      wetted(now);
    },
    splash(at, now) {
      add([at], (radius / INK_CELL) * SPLASH);
      wetted(now);
    },
    leave() {
      last = null;
    },
    plan(now, at, limit, settings) {
      known = settings;
      radius = settings.brush / 2;
      const shift = scroll.move(at.x, at.y);
      const steps = counter.advance(now, limit);
      // The wet places are laid down by the first step: a frame that takes none keeps them for the next that does.
      const out = steps > 0 ? wets : [];
      if (steps > 0) wets = [];
      return {
        kind: 'ink',
        steps,
        now,
        shift,
        origin: { x: at.x / INK_CELL, y: at.y / INK_CELL },
        wets: out,
        spread: settings.spread,
        dries: settings.dries,
        fades: settings.fades,
      };
    },
    busy(now, settings) {
      known = settings;
      radius = settings.brush / 2;
      if (first === null) return false;
      if (now < latest + settings.dries) return true;
      // A little past the end, for paper the water wicked into after the brush had gone.
      return now >= first + settings.fades && now <= latest + settings.dries + settings.fades + FADE_TIME + WICK_MARGIN;
    },
  };
}
