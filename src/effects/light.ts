// Where the godray light is, and how bright each neon tube is, at a moment on the clock handed in. Both are plain
// functions of a number of seconds, so a test can ask for any moment and the page can draw the same one again. The
// shader never works either out: it is handed the place and the levels. Without this the drift and the flicker would
// live in WGSL, where no unit test reaches them. Pure.
import { CARD_EDGE, MAX_TUBES, type Block, type Line } from './boxes';

/** Seconds for the godray light to go from side to side and back. */
export const DRIFT_PERIOD = 64;

export interface LightPoint {
  /** 0..1 of the canvas, from the left. */
  x: number;
  /** 0..1 of the canvas, from the top. */
  y: number;
}

/**
 * The godray light: near the top of the view, drifting slowly from side to side with a smaller sway of its own, and
 * a slight bob. It stays inside 0.15 to 0.85 across and 0.025 to 0.085 down.
 */
export function godrayLight(t: number): LightPoint {
  const turn = 2 * Math.PI;
  return {
    x: 0.5 + 0.27 * Math.sin((turn * t) / DRIFT_PERIOD) + 0.03 * Math.sin((turn * t) / 17 + 1),
    y: 0.055 + 0.03 * Math.sin((turn * t) / (DRIFT_PERIOD * 0.7) + 0.5),
  };
}

/**
 * The godray light as drawn: at the pointer while there is one (Chris, 2026-11-28), so moving the mouse moves the
 * light and swings every shadow, and drifting as `godrayLight` while there is none (keyboard only, or the pointer gone
 * from the window; a touch leaves the light where the finger last moved). The pointer and the canvas size are in the
 * same units, device pixels.
 */
export function godrayLightAt(
  t: number,
  pointer: { x: number; y: number } | null,
  size: { width: number; height: number },
): LightPoint {
  if (!pointer) return godrayLight(t);
  const share = (v: number, of: number) => Math.min(1, Math.max(0, v / Math.max(1, of)));
  return { x: share(pointer.x, size.width), y: share(pointer.y, size.height) };
}

/** The brightest a tube is: its level when it is held lit for a test, and its top while it hums. */
export const NEON_BRIGHTEST = 1;
/** Seconds between one tube beginning to come on and the next. */
export const NEON_STAGGER = 0.5;
/** Seconds a tube flickers for before it holds. */
export const NEON_FLICKER = 1;
/** Seconds each flicker step lasts. */
const STEP = 0.07;
/** Seconds between the times a tube may stutter. */
const STUTTER_EVERY = 9;
/** Seconds a stutter lasts. */
const STUTTER_FOR = 0.2;

/** A number in 0..1 from two whole numbers: all chance here comes from this, so a run is the same every time. */
function hash(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * How lit tube `index` is `t` seconds after neon was chosen, 0 to NEON_BRIGHTEST. Tubes come on one after another,
 * each flickering as it strikes (lit at once, then dark, then catching and failing until it holds), then hum with a
 * slight wander, and now and then stutter: a few quick dips. `flicker` is the Flicker setting: how often they stutter
 * (1 as it was, 0 never, 2 twice as often).
 */
export function neonLevel(index: number, t: number, flicker = 1): number {
  const age = t - index * NEON_STAGGER;
  if (age <= 0) return 0;
  if (age < NEON_FLICKER) {
    const step = Math.floor(age / STEP);
    // The last steps are lit, so that the flicker runs into the hum and not into a gap.
    if (age >= NEON_FLICKER * 0.85) return NEON_BRIGHTEST;
    if (step === 0) return 0.6;
    if (step === 1) return 0;
    if (step === 2) return NEON_BRIGHTEST;
    const catching = Math.min(1, step / 11);
    if (hash(index * 131 + 7, step) >= catching ** 0.8) return 0;
    return 0.55 + 0.45 * hash(index * 131 + 9, step);
  }
  const hum =
    0.93 +
    0.04 * Math.sin(2 * Math.PI * (1.3 * age + 0.37 * index)) +
    0.03 * Math.sin(2 * Math.PI * (7.1 * age + index));
  if (age < 4) return hum;
  const u = age + index * 2.3;
  const every = flicker > 0 ? STUTTER_EVERY / flicker : Infinity;
  const window = Math.floor(u / every);
  const within = u - window * every;
  if (flicker > 0 && within < STUTTER_FOR && hash(index + 11, window) < 0.6) {
    return Math.floor(within / 0.05) % 2 === 0 ? 0.15 : 0.7;
  }
  return Math.min(NEON_BRIGHTEST, hum);
}

/** How far a tube's glow reaches past the view and still counts, CSS pixels. */
const GLOW_REACH = 150;

export interface ViewTube {
  /** Its place in the whole list of lines, which the flicker is keyed by so that scrolling does not restart it. */
  index: number;
  line: Line;
  /** 0 for the warm colour (card edges and the button), 1 for the cool one (section rules). */
  cool: 0 | 1;
}

/**
 * The tubes to draw for a view `viewHeight` tall starting `viewTop` down the page: those whose glow reaches it, at
 * most MAX_TUBES, the ones nearest the top of the view, nearest first. Lines are in page coordinates.
 */
export function tubesInView(lines: readonly Line[], viewTop: number, viewHeight: number): ViewTube[] {
  return lines
    .map((line, index): ViewTube => ({ index, line, cool: line.kind === 'rule' ? 1 : 0 }))
    .filter(({ line }) => {
      const lo = Math.min(line.y1, line.y2);
      const hi = Math.max(line.y1, line.y2);
      return hi >= viewTop - GLOW_REACH && lo <= viewTop + viewHeight + GLOW_REACH;
    })
    .sort((p, q) => Math.abs(p.line.y1 - viewTop) - Math.abs(q.line.y1 - viewTop) || p.index - q.index)
    .slice(0, MAX_TUBES);
}

/** How far a neon tube is set off from what it runs along, CSS pixels: so that its glow is on open ground. */
export const TUBE_OFFSET = 10;
/** How far outside a button or a card its tube runs, CSS pixels. */
const OUTSET = 8;

/**
 * Moves the tube lines off the content they run along, so that the tube is a light on its own and not a line on the
 * page. A rule's tube goes 10 px above it (below, where a block sits within 8 px of that place and over its span);
 * a card's goes 8 px outside its left edge; a button's four sides go 8 px outside it. The order and the number of
 * lines are kept. Pure.
 */
export function placeTubes(lines: readonly Line[], blocks: readonly Block[]): Line[] {
  const out = lines.map((l): Line => ({ ...l }));
  const taken = new Set<number>();
  lines.forEach((l, i) => {
    if (l.kind === 'rule') {
      const above = l.y1 - TUBE_OFFSET;
      const [x0, x1] = [Math.min(l.x1, l.x2), Math.max(l.x1, l.x2)];
      const crowded = blocks.some(
        (b) =>
          b.kind !== 'rule' &&
          b.x < x1 &&
          b.x + b.width > x0 &&
          b.y < above + OUTSET &&
          b.y + b.height > above - OUTSET,
      );
      out[i].y1 = out[i].y2 = crowded ? l.y1 + TUBE_OFFSET : above;
    } else if (l.kind === 'edge') {
      out[i].x1 = out[i].x2 = l.x1 - CARD_EDGE / 2 - OUTSET;
    } else if (l.kind === 'outline' && !taken.has(i)) {
      // The button's four sides come together, in order.
      const group = [i, i + 1, i + 2, i + 3].filter((j) => lines[j]?.kind === 'outline');
      if (group.length === 4) {
        const xs = group.flatMap((j) => [lines[j].x1, lines[j].x2]);
        const ys = group.flatMap((j) => [lines[j].y1, lines[j].y2]);
        const [x0, x1] = [Math.min(...xs) - OUTSET, Math.max(...xs) + OUTSET];
        const [y0, y1] = [Math.min(...ys) - OUTSET, Math.max(...ys) + OUTSET];
        const sides: [number, number, number, number][] = [
          [x0, y0, x1, y0],
          [x1, y0, x1, y1],
          [x1, y1, x0, y1],
          [x0, y1, x0, y0],
        ];
        group.forEach((j, k) => {
          [out[j].x1, out[j].y1, out[j].x2, out[j].y2] = sides[k];
          taken.add(j);
        });
      }
    }
  });
  return out;
}
