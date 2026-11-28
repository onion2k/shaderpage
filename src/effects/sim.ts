// What the three simulations (snow, smoke, water) share on the script's side: a whole number of fixed steps from the
// clock, the scroll moved as whole cells with the remainder carried, and a pointer's path turned into points close
// enough together to leave no gap. The GPU modules in src/canvas/ do the stepping; they are told how many steps to
// take, and by how many cells the page moved, from here. Without one say, each simulation would count time and
// scroll its own way, and a stepped test would not get the same picture twice. Pure: time is handed in, there is no
// DOM and no GPU.

export interface Steps {
  /**
   * How many whole steps the time since the last reading holds. The first reading after a reset says 0 and only
   * sets where time began. The part of a step left over is carried; time past `max` steps (by default the limit the
   * counter was made with) is let go, not owed.
   */
  advance(now: number, max?: number): number;
  /** Steps given since the last reset. */
  readonly taken: number;
  /** Forgets where time began, what was owed and what was taken. */
  reset(): void;
}

/** A fixed step of `dt` seconds, at most `limit` of them to a reading. */
export function createSteps(dt: number, limit: number): Steps {
  if (!Number.isFinite(dt) || dt <= 0) throw new Error(`a simulation step must be a positive length, not ${dt}`);
  let last: number | null = null;
  let owed = 0;
  let taken = 0;
  return {
    advance(now, max = limit) {
      if (last === null) {
        last = now;
        return 0;
      }
      // Time does not run backwards: a reading before the last is ignored, and the last stands.
      if (now < last) return 0;
      owed += now - last;
      last = now;
      // The epsilon is for a sum of floats that is a hair under a whole step.
      let n = Math.floor(owed / dt + 1e-9);
      if (n > max) {
        n = max;
        owed = 0;
      } else {
        owed -= n * dt;
      }
      taken += n;
      return n;
    },
    get taken() {
      return taken;
    },
    reset() {
      last = null;
      owed = 0;
      taken = 0;
    },
  };
}

export interface CellScroll {
  /** Takes the page's scroll offset (CSS pixels) as the place to count from, and forgets what was carried. */
  reset(x: number, y: number): void;
  /**
   * How many whole cells the content moved on the screen since the last reading, given the page's scroll offset now:
   * up (negative) as the page scrolls down. The part of a cell left over is carried to the next reading.
   */
  move(x: number, y: number): { x: number; y: number };
}

/** The scroll as whole cells of `cell` CSS pixels, with the remainder carried so that no pixel of scroll is lost. */
export function createCellScroll(cell: number): CellScroll {
  if (!Number.isFinite(cell) || cell <= 0) throw new Error(`a cell must be a positive size, not ${cell}`);
  let last = { x: 0, y: 0 };
  let carry = { x: 0, y: 0 };
  return {
    reset(x, y) {
      last = { x, y };
      carry = { x: 0, y: 0 };
    },
    move(x, y) {
      carry.x += x - last.x;
      carry.y += y - last.y;
      last = { x, y };
      const cx = Math.trunc(carry.x / cell);
      const cy = Math.trunc(carry.y / cell);
      carry.x -= cx * cell;
      carry.y -= cy * cell;
      // `0 -` and not a minus sign, so that no move at all is 0 and not -0.
      return { x: 0 - cx, y: 0 - cy };
    },
  };
}

export interface Point {
  x: number;
  y: number;
}

/**
 * The points a pointer passed through between two readings, no more than `spacing` apart, the last on `next`. A
 * brush or a sweep reads the pointer only when events come, and a fast one skips over what it should have touched.
 */
export function trail(prev: Point | null, next: Point, spacing: number): Point[] {
  if (!Number.isFinite(spacing) || spacing <= 0) throw new Error(`a trail's spacing must be positive, not ${spacing}`);
  if (!prev) return [{ x: next.x, y: next.y }];
  const length = Math.hypot(next.x - prev.x, next.y - prev.y);
  if (length === 0) return [{ x: next.x, y: next.y }];
  const n = Math.ceil(length / spacing);
  const points: Point[] = [];
  for (let i = 1; i < n; i++)
    points.push({ x: prev.x + ((next.x - prev.x) * i) / n, y: prev.y + ((next.y - prev.y) * i) / n });
  points.push({ x: next.x, y: next.y });
  return points;
}
