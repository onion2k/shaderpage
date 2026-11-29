// The garden's script side (plans/dissolve-ink-garden.md, part 2): a grid over the whole page, in page coordinates, of
// how far each place has grown, 0..1. A pointer held still over a place, a view held still for a second, and a click
// make it grow; nothing makes it shrink, and it is kept for the visit (the module keeps it across switching effect and
// turning effects off). The shader (garden.wgsl) draws moss, sprouts and flowers from it, by the stages below. It is the
// one effect whose state is not lost when the page scrolls or the effect is chosen again: the point of it is what builds
// up. Reading alone grows a place only to READ_MAX, moss and sprouts; flowers are where the pointer rested or was
// clicked. Nothing is saved. Pure: time is handed in, there is no DOM and no GPU.
import { createSteps, type Point } from './sim';

/** A cell's side, CSS pixels. */
export const GARDEN_CELL = 8;
/** The most rows the grid holds: 16,000 CSS px of page. Below that, nothing grows. */
export const GARDEN_MAX_ROWS = 2000;
/** The most columns: 16,000 CSS px of page width. */
export const GARDEN_MAX_COLS = 2000;
/** One step of growth, seconds. */
export const GARDEN_STEP = 0.1;
/** Steps one reading of the clock may take: time past this (a tab hidden for a while) is let go. */
const STEP_LIMIT = 600;

/** The stages, by growth: moss from here, then sprouts, then flowers. garden.wgsl reads the same numbers. */
export const MOSS = 0.15;
export const SPROUTS = 0.45;
export const FLOWERS = 0.75;

/** The pointer counts as dwelling below this speed over the page, CSS px a second. */
export const DWELL_SPEED = 40;
/** Full growth within this of the pointer, CSS px, falling to none at `DWELL_REACH`. */
export const DWELL_CORE = 16;
export const DWELL_REACH = 48;
/** The most reading alone grows a place: moss and sprouts beside the text read, never flowers. */
export const READ_MAX = 0.6;
/** The view must be still this long, seconds, before reading counts. */
export const READ_STILL = 1;
/** A click's seed: full growth within `SEED_CORE`, none past `SEED_REACH`, grown to 1 over `SEED_TIME` seconds. */
export const SEED_CORE = 8;
export const SEED_REACH = 16;
export const SEED_TIME = 3;

export interface GardenSettings {
  /** Seconds of dwelling until flowers. */
  grows: number;
  /** Reading's rate as a share of dwelling's, 0..1. */
  reading: number;
}

/** What the garden is told of the page each frame, CSS pixels. */
export interface GardenView {
  pageWidth: number;
  pageHeight: number;
  scrollLeft: number;
  scrollTop: number;
  viewWidth: number;
  viewHeight: number;
}

export interface GardenPlan {
  kind: 'garden';
  cols: number;
  rows: number;
  /** Every cell's growth as a byte, row by row: the grid itself, not a copy. */
  cells: Uint8Array<ArrayBuffer>;
  /** The rows changed since the last plan, from and to (not included); null where none did. */
  dirty: [number, number] | null;
}

export function gardenGrid(pageWidth: number, pageHeight: number): { cols: number; rows: number } {
  const side = (css: number, most: number) => Math.min(most, Math.max(1, Math.ceil(css / GARDEN_CELL)));
  return { cols: side(pageWidth, GARDEN_MAX_COLS), rows: side(pageHeight, GARDEN_MAX_ROWS) };
}

/** 1 within `core` of the centre, 0 past `reach`, and a smoothstep between. */
function falloff(d: number, core: number, reach: number): number {
  if (d <= core) return 1;
  if (d >= reach) return 0;
  const t = (reach - d) / (reach - core);
  return t * t * (3 - 2 * t);
}

export function createGarden() {
  let cols = 1;
  let rows = 1;
  let values = new Float32Array(1);
  let cells: Uint8Array<ArrayBuffer> = new Uint8Array(1);
  let dirtyFrom = 0;
  let dirtyTo = 0;
  let made = false;
  const steps = createSteps(GARDEN_STEP, STEP_LIMIT);
  /** The time of the last step taken, the start of the next. */
  let last: number | null = null;
  /** The pointer in the view, CSS px, or null where it is gone; and how far it went in the view since the last step. */
  let pointer: Point | null = null;
  let travelled = 0;
  let scrollTop: number | null = null;
  let scrollLeft = 0;
  let stillSince = 0;
  const seeds: { x: number; y: number; until: number }[] = [];

  function markDirty(from: number, to: number): void {
    if (dirtyFrom >= dirtyTo) {
      dirtyFrom = from;
      dirtyTo = to;
    } else {
      dirtyFrom = Math.min(dirtyFrom, from);
      dirtyTo = Math.max(dirtyTo, to);
    }
  }

  /** Makes the grid for the page's size, keeping what grew at its page place. */
  function fit(pageWidth: number, pageHeight: number): void {
    const next = gardenGrid(pageWidth, pageHeight);
    if (made && next.cols === cols && next.rows === rows) return;
    const nextValues = new Float32Array(next.cols * next.rows);
    if (made) {
      for (let y = 0; y < Math.min(rows, next.rows); y++)
        for (let x = 0; x < Math.min(cols, next.cols); x++) nextValues[y * next.cols + x] = values[y * cols + x];
    }
    cols = next.cols;
    rows = next.rows;
    values = nextValues;
    cells = new Uint8Array(cols * rows);
    for (let i = 0; i < values.length; i++) cells[i] = Math.round(values[i] * 255);
    made = true;
    markDirty(0, rows);
  }

  /** Grows every cell within `reach` of a page point by `amount` times the falloff. */
  function grow(px: number, py: number, core: number, reach: number, amount: number): void {
    const x0 = Math.max(0, Math.floor((px - reach) / GARDEN_CELL));
    const x1 = Math.min(cols - 1, Math.floor((px + reach) / GARDEN_CELL));
    const y0 = Math.max(0, Math.floor((py - reach) / GARDEN_CELL));
    const y1 = Math.min(rows - 1, Math.floor((py + reach) / GARDEN_CELL));
    if (x0 > x1 || y0 > y1) return;
    let changed = false;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot((x + 0.5) * GARDEN_CELL - px, (y + 0.5) * GARDEN_CELL - py);
        const w = falloff(d, core, reach);
        if (w <= 0) continue;
        const i = y * cols + x;
        const next = Math.min(1, values[i] + amount * w);
        if (next !== values[i]) {
          values[i] = next;
          cells[i] = Math.round(next * 255);
          changed = true;
        }
      }
    if (changed) markDirty(y0, y1 + 1);
  }

  /** Grows a band of rows, the whole width, by `amount`, up to `ceiling` (a cell already past it is left alone). */
  function growBand(top: number, bottom: number, left: number, right: number, amount: number, ceiling: number): void {
    const y0 = Math.max(0, Math.floor(top / GARDEN_CELL));
    const y1 = Math.min(rows, Math.ceil(bottom / GARDEN_CELL));
    const x0 = Math.max(0, Math.floor(left / GARDEN_CELL));
    const x1 = Math.min(cols, Math.ceil(right / GARDEN_CELL));
    if (y0 >= y1 || x0 >= x1) return;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * cols + x;
        if (values[i] >= ceiling) continue;
        values[i] = Math.min(ceiling, values[i] + amount);
        cells[i] = Math.round(values[i] * 255);
      }
    markDirty(y0, y1);
  }

  return {
    /** Where the pointer is in the view (CSS px from the canvas's corner), or null where it has gone. */
    point(at: Point | null): void {
      if (at && pointer) travelled += Math.hypot(at.x - pointer.x, at.y - pointer.y);
      pointer = at ? { x: at.x, y: at.y } : null;
    },

    /** A click: a seed at a point of the page (CSS px), which grows to flowers over `SEED_TIME` seconds from `now`. */
    seed(page: Point, now: number): void {
      seeds.push({ x: page.x, y: page.y, until: now + SEED_TIME });
    },

    /** The whole grid is handed again in the next plan: for a GPU module made afresh. */
    again(): void {
      markDirty(0, rows);
    },

    plan(now: number, view: GardenView, settings: GardenSettings): GardenPlan {
      fit(view.pageWidth, view.pageHeight);
      if (scrollTop === null) {
        scrollTop = view.scrollTop;
        scrollLeft = view.scrollLeft;
        stillSince = now;
      }
      const moved = Math.abs(view.scrollTop - scrollTop) + Math.abs(view.scrollLeft - scrollLeft);
      if (moved > 0) stillSince = now;
      const n = steps.advance(now);
      if (last === null) last = now;
      if (n > 0) {
        // What the pointer and the page did since the last step is spread over the steps taken now.
        const speed = (travelled + moved) / (n * GARDEN_STEP);
        const rate = FLOWERS / Math.max(GARDEN_STEP, settings.grows);
        const reading = Math.min(1, Math.max(0, settings.reading));
        for (let k = 0; k < n; k++) {
          const t = last + (k + 1) * GARDEN_STEP;
          if (pointer && speed < DWELL_SPEED)
            grow(pointer.x + view.scrollLeft, pointer.y + view.scrollTop, DWELL_CORE, DWELL_REACH, rate * GARDEN_STEP);
          if (reading > 0 && t - stillSince >= READ_STILL)
            growBand(
              view.scrollTop + view.viewHeight / 3,
              view.scrollTop + (2 * view.viewHeight) / 3,
              view.scrollLeft,
              view.scrollLeft + view.viewWidth,
              rate * reading * GARDEN_STEP,
              READ_MAX,
            );
          for (const s of seeds)
            if (t <= s.until + GARDEN_STEP / 2) grow(s.x, s.y, SEED_CORE, SEED_REACH, GARDEN_STEP / SEED_TIME);
        }
        last += n * GARDEN_STEP;
        travelled = 0;
        for (let i = seeds.length - 1; i >= 0; i--) if (seeds[i].until < last) seeds.splice(i, 1);
      }
      scrollTop = view.scrollTop;
      scrollLeft = view.scrollLeft;
      const dirty: [number, number] | null = dirtyFrom < dirtyTo ? [dirtyFrom, dirtyTo] : null;
      dirtyFrom = 0;
      dirtyTo = 0;
      return { kind: 'garden', cols, rows, cells, dirty };
    },

    /** The growth at a point of the page, CSS px; 0 outside the grid. */
    at(x: number, y: number): number {
      const cx = Math.floor(x / GARDEN_CELL);
      const cy = Math.floor(y / GARDEN_CELL);
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return 0;
      return values[cy * cols + cx];
    },

    max(): number {
      let most = 0;
      for (const v of values) most = Math.max(most, v);
      return most;
    },

    values(): Float32Array {
      return values;
    },

    grid(): { cols: number; rows: number } {
      return { cols, rows };
    },
  };
}
