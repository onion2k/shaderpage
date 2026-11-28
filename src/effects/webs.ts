// The cobwebs as a list that lives on the clock handed in: one web for each corner `boxes.ts` found, a quick pointer
// sweep that tears the webs it crosses (and only those), the tear's fade, and the growing back. The shader draws what
// each web's state says and works out none of it. All places are page coordinates, in CSS pixels. Without this the
// rule for what a sweep tears, and when a web is whole again, would sit in the shader where no test reaches it. Pure.
import { MAX_WEBS, type Block, type Corner } from './boxes';

/** Seconds a torn web takes to sag and fade to nothing. */
export const TEAR_FADE = 0.6;
/** Seconds after a tear at which the web is whole again. */
export const REGROW_AFTER = 20;
/** Seconds the growing back takes, ending at REGROW_AFTER. */
export const GROW_FOR = 2;
/** CSS pixels a second the pointer must move at, to tear. A first setting: it is shown to Chris with the effect. */
export const MIN_SWEEP_SPEED = 1500;
/** Less than any step of a clock, so that a sum that lands a hair short of a boundary is taken as on it. */
const EPSILON = 1e-9;
/** CSS pixels between the points a sweep is checked at along its way. */
const SAMPLE_EVERY = 3;

/** How big a web is for the gap between the two blocks it hangs in: from 70 to 140 CSS pixels. */
export function webRadius(gap: number): number {
  return Math.min(140, Math.max(70, 60 + gap * 2));
}

export interface Point {
  x: number;
  y: number;
}

export interface WebState {
  /** Its place in the list the last `set` made. */
  id: number;
  /** A fan of threads from a corner, or threads strung across the gap between two cards. */
  kind: 'fan' | 'bridge';
  /** For a bridge: how wide the gap is and how tall the threads run, CSS pixels. Zero for a fan. */
  width: number;
  height: number;
  /** The corner the web hangs from. */
  x: number;
  y: number;
  /** The quarter it fans into, as a sign on each axis. */
  sx: 1 | -1;
  sy: 1 | -1;
  /** The whole web's radius. The shader draws it out to `radius * reach`. */
  radius: number;
  /** 0..1, from the place: what makes one web's spiral differ from another's. */
  seed: number;
  /** Torn and not yet whole again, which includes the time it is invisible and the time it grows back. */
  torn: boolean;
  /** 0..1, how much of the web is drawn. */
  alpha: number;
  /** 0..1, how far the threads have sagged: 0 whole, 1 fallen. */
  sag: number;
  /** 0..1, how far out from the corner it has grown. */
  reach: number;
}

/** A number in 0..1 from two whole numbers, the same every time. */
function hash(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface Web {
  kind: 'fan' | 'bridge';
  width: number;
  height: number;
  x: number;
  y: number;
  sx: 1 | -1;
  sy: 1 | -1;
  radius: number;
  seed: number;
  tornAt: number | null;
}

function inside(web: Web, p: Point): boolean {
  if (web.kind === 'bridge')
    return p.x >= web.x && p.x <= web.x + web.width && p.y >= web.y && p.y <= web.y + web.height;
  const dx = (p.x - web.x) * web.sx;
  const dy = (p.y - web.y) * web.sy;
  return dx >= 0 && dy >= 0 && Math.hypot(dx, dy) <= web.radius;
}

/** Whether the segment from `a` to `b` passes through the web's quarter-disc, checked point by point along it. */
function crosses(web: Web, a: Point, b: Point): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(length / SAMPLE_EVERY));
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    if (inside(web, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })) return true;
  }
  return false;
}

/** `regrow` says how many seconds a torn web takes to be whole again, as the Grows back after setting has it now. */
export function createWebs(regrow: () => number = () => REGROW_AFTER) {
  let webs: Web[] = [];

  const tornNow = (w: Web, now: number) => w.tornAt !== null && now - w.tornAt + EPSILON < regrow();

  function stateOf(w: Web, id: number, now: number): WebState {
    const base = {
      id,
      kind: w.kind,
      width: w.width,
      height: w.height,
      x: w.x,
      y: w.y,
      sx: w.sx,
      sy: w.sy,
      radius: w.radius,
      seed: w.seed,
    };
    if (!tornNow(w, now) || w.tornAt === null) return { ...base, torn: false, alpha: 1, sag: 0, reach: 1 };
    // The clock's sums are not exact: a tear at 10 and a reading of 10.6 is 0.5999999999999996 seconds, which is 0.6.
    const age = Math.max(0, now - w.tornAt) + EPSILON;
    if (age < TEAR_FADE) {
      const progress = (age - EPSILON) / TEAR_FADE;
      return { ...base, torn: true, alpha: 1 - progress, sag: progress * progress, reach: 1 };
    }
    const growFrom = regrow() - GROW_FOR;
    if (age < growFrom) return { ...base, torn: true, alpha: 0, sag: 1, reach: 1 };
    const g = Math.min(1, Math.max(0, (age - EPSILON - growFrom) / GROW_FOR));
    return { ...base, torn: true, alpha: g, sag: 0, reach: 1 - (1 - g) * (1 - g) };
  }

  function tear(ids: number[], now: number): number[] {
    for (const id of ids) webs[id].tornAt = now;
    return ids;
  }

  return {
    /** Replaces the webs, one for each corner. A web at the same place as one before keeps its tear. */
    set(corners: readonly Corner[], blocks: readonly Block[] = []): void {
      const before = webs;
      const keep = (x: number, y: number, sx: number, sy: number, kind: Web['kind']) =>
        before.find(
          (w) => Math.abs(w.x - x) < 1 && Math.abs(w.y - y) < 1 && w.sx === sx && w.sy === sy && w.kind === kind,
        )?.tornAt ?? null;
      const fans: Web[] = corners.map((c) => ({
        kind: 'fan',
        width: 0,
        height: 0,
        x: c.x,
        y: c.y,
        sx: c.sx,
        sy: c.sy,
        radius: webRadius(c.gap),
        seed: hash(Math.round(c.x), Math.round(c.y)),
        tornAt: keep(c.x, c.y, c.sx, c.sy, 'fan'),
      }));
      // Where two cards face across a gap, threads are strung from the one's edge to the other's.
      const bridges: Web[] = [];
      for (const c of corners) {
        const a = blocks[c.a] as Block | undefined;
        const b = blocks[c.b] as Block | undefined;
        if (!a || !b || a.kind !== 'card' || b.kind !== 'card') continue;
        const [left, right] = a.x <= b.x ? [a, b] : [b, a];
        if (right.x < left.x + left.width) continue;
        const height = Math.min(left.y + left.height, right.y + right.height) - c.y;
        if (height <= 0) continue;
        bridges.push({
          kind: 'bridge',
          width: c.gap,
          height,
          x: left.x + left.width,
          y: c.y,
          sx: 1,
          sy: 1,
          radius: c.gap,
          seed: hash(Math.round(c.x) + 7, Math.round(c.y) + 3),
          tornAt: keep(left.x + left.width, c.y, 1, 1, 'bridge'),
        });
      }
      webs = [...fans, ...bridges];
    },

    /** Every web, in the order of the corners. */
    list(now: number): WebState[] {
      return webs.map((w, id) => stateOf(w, id, now));
    },

    /**
     * The webs to draw for a view of `viewHeight` starting `viewTop` down the page: those whose reach touches it, the
     * `limit` nearest its top, nearest first. A torn one stays in the list until it is whole, as the shader fades it.
     */
    visible(now: number, viewTop: number, viewHeight: number, limit = MAX_WEBS): WebState[] {
      return webs
        .map((w, id) => ({ w, id }))
        .filter(({ w }) => {
          const [lo, hi] =
            w.kind === 'bridge' ? [w.y, w.y + w.height] : w.sy > 0 ? [w.y, w.y + w.radius] : [w.y - w.radius, w.y];
          return hi >= viewTop && lo <= viewTop + viewHeight;
        })
        .sort((p, q) => Math.abs(p.w.y - viewTop) - Math.abs(q.w.y - viewTop) || p.id - q.id)
        .slice(0, limit)
        .map(({ w, id }) => stateOf(w, id, now));
    },

    /**
     * The pointer moved from `from` to `to` in `dt` seconds. If that was quick, the webs the move crossed are torn and
     * their ids returned. A web already torn, or not yet grown back, is left as it is. No time passing counts as
     * quick, which is how a held clock sees a move.
     */
    sweep(from: Point, to: Point, now: number, dt: number): number[] {
      const speed = dt > 0 ? Math.hypot(to.x - from.x, to.y - from.y) / dt : Infinity;
      if (speed < MIN_SWEEP_SPEED) return [];
      return tear(
        webs.flatMap((w, id) => (!tornNow(w, now) && crosses(w, from, to) ? [id] : [])),
        now,
      );
    },

    /** A tap or a press at `at`: tears the webs it is on. */
    tearAt(at: Point, now: number): number[] {
      return tear(
        webs.flatMap((w, id) => (!tornNow(w, now) && inside(w, at) ? [id] : [])),
        now,
      );
    },
  };
}

/** A number in 0..1 from a place, for the sizes of the webs that are not in a gap. */
const place = (x: number, y: number, n: number) => hash(Math.round(x) * 31 + n, Math.round(y) * 17 + n * 5);

/**
 * Corners that no gap between blocks makes: the page's two top corners, the four corners of the hero (the stretch
 * between the first rule and the second), and the top right of the first button, where it meets open ground. Each is
 * given a gap from 5 to 60, which sizes the web, so that they differ. `width` is the page's width.
 */
export function extraCorners(blocks: readonly Block[], width: number): Corner[] {
  const make = (x: number, y: number, sx: 1 | -1, sy: 1 | -1): Corner => ({
    x,
    y,
    sx,
    sy,
    gap: 5 + Math.round(55 * place(x, y, 1)),
    a: -1,
    b: -1,
  });
  const out: Corner[] = [make(0, 0, 1, 1), make(width, 0, -1, 1)];
  const rules = blocks.filter((b) => b.kind === 'rule').sort((p, q) => p.y - q.y);
  if (rules.length >= 2) {
    const top = rules[0].y + rules[0].height;
    const bottom = rules[1].y;
    out.push(make(0, top, 1, 1), make(width, top, -1, 1), make(0, bottom, 1, -1), make(width, bottom, -1, -1));
  }
  const button = blocks.find((b) => b.kind === 'button');
  if (button) out.push(make(button.x + button.width, button.y, 1, -1));
  return out;
}
