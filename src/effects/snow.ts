// Snow's script side (plans/shader-effects.md, part 6): soft particle flakes, as Chris asked on 2026-11-28 in place of
// the falling-sand grid. This holds what a view is given: how many flakes, their fixed sizes and speeds and where they
// start, how many fixed steps a clock reading holds, how far the page moved in CSS pixels, and where the pointer
// brushed. The rules the flakes are stepped by are in snow-step.wgsl and run from src/canvas/snow-gpu.ts; the draw
// of them as soft discs is snow-flakes.wgsl and snow.wgsl. Pure: time is handed in, there is no DOM and no GPU.
//
// Wind (Chris, 2026-11-28): `windAt(x, y, t)` is the wind in CSS px a second at a place and a time: a slow breeze, a gust
// every 6 to 15 s that lasts 1.5 to 4 s (each hashed from its own index, one to a slot of GUST_SLOT seconds), and a swirl
// of three plane waves that eddies the air. snow-step.wgsl has the same function, written again in WGSL, and
// test/snow.test.ts holds the constants of the two equal.
import { createCellScroll, createSteps, trail, type Point } from './sim';

/** A cell of the solid grid the flakes land on (made from the page, solid.wgsl), CSS pixels: fine, so that a flake rests on what it lands on and not a pixel or two above it. */
export const SNOW_CELL = 1;
/** One simulation step, seconds. */
export const SNOW_STEP = 1 / 60;

/** The flakes a 1280 by 800 view holds (the Flakes setting's default), and the least and most any view does. */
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
/** The pointer's velocity is smoothed over this many seconds, held to this many CSS px a second, and read as stopped after this long unread. */
const POINTER_SMOOTH = 0.05;
const POINTER_SPEED_CAP = 6000;
const POINTER_STALE = 0.1;
/** The page's move is carried in whole units of this many CSS pixels, with the remainder kept, so that none is lost. */
export const SCROLL_UNIT = 0.25;

/** The wind. A gust's slot is GUST_SLOT seconds long, from GUST_FIRST on, and the gust starts up to GUST_JITTER s into it. */
export const GUST_FIRST = 5;
export const GUST_SLOT = 10.5;
export const GUST_JITTER = 4.5;
export const GUST_LENGTH = { min: 1.5, max: 4 } as const;
/** The strength of a gust at its middle, CSS px a second; its sign is its direction. */
export const GUST_PEAK = { min: 70, max: 170 } as const;
/** A resting flake is lifted where the wind is at least LIFT_FROM CSS px a second sideways, and fully at LIFT_FULL. */
export const LIFT_FROM = 95;
export const LIFT_FULL = 150;
/** How near the pointer's own wind reaches, CSS pixels. */
export const POINTER_REACH = 80;
/** The most the wind is, anywhere and at any time, CSS px a second (a test holds it). */
export const MAX_WIND = 340;
/** The most the breeze and the calm swirl are together, before the first gust. */
export const CALM_WIND = 25;
/** The rest of the wind's numbers, each the same constant in snow-step.wgsl. */
export const WIND_CONSTANTS = {
  BREEZE_A: 12,
  BREEZE_B: 7,
  BREEZE_Y: 2.5,
  SWIRL_CALM: 5,
  SWIRL_GUST: 60,
  GUST_SPREAD: 0.4,
  POINTER_GAIN: 0.3,
  POINTER_CAP: 260,
} as const;
/** The swirl's three plane waves: the direction each travels as an angle, its length in CSS px, its rate in radians a second, its phase, and its share. */
export const SWIRL_WAVES = [
  { angle: 0.35, length: 210, rate: 0.9, phase: 0.4, weight: 0.5 },
  { angle: 2.1, length: 130, rate: -1.3, phase: 2.0, weight: 0.3 },
  { angle: 4.0, length: 80, rate: 1.9, phase: 4.1, weight: 0.2 },
] as const;

/** The flakes for a view in CSS pixels, in proportion to its area as water's pool is, and held between two limits. */
export function flakesFor(cssWidth: number, cssHeight: number, amount: number = FLAKES): number {
  const n = Math.round(
    (amount * Math.max(0, cssWidth) * Math.max(0, cssHeight)) / (FLAKES_VIEW.width * FLAKES_VIEW.height),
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

export interface Gust {
  /** Seconds on the snow's own clock when it begins, how long it lasts, and its strength at its middle (signed: negative blows left). */
  start: number;
  length: number;
  strength: number;
}

/** The gust of slot `k`: every number of it a hash of `k`. */
export function gustAt(k: number): Gust {
  const length = GUST_LENGTH.min + (GUST_LENGTH.max - GUST_LENGTH.min) * chance(k, 22);
  const peak = GUST_PEAK.min + (GUST_PEAK.max - GUST_PEAK.min) * chance(k, 23);
  return {
    start: GUST_FIRST + GUST_SLOT * k + GUST_JITTER * chance(k, 21),
    length,
    strength: chance(k, 24) < 0.5 ? -peak : peak,
  };
}

/** The gust's strength at time `t`: its peak under a smooth rise and fall, signed, and 0 where there is no gust. */
export function gustLevel(t: number): number {
  if (t < GUST_FIRST) return 0;
  const g = gustAt(Math.floor((t - GUST_FIRST) / GUST_SLOT));
  const u = (t - g.start) / g.length;
  if (u < 0 || u >= 1) return 0;
  const s = Math.sin(Math.PI * u);
  return g.strength * s * s;
}

/** The breeze: a slow change over tens of seconds, the same everywhere. */
export function breezeAt(t: number): Point {
  const tau = Math.PI * 2;
  return {
    x:
      WIND_CONSTANTS.BREEZE_A * Math.sin((tau * t) / 53 + 0.6) +
      WIND_CONSTANTS.BREEZE_B * Math.sin((tau * t) / 31 + 2.2),
    y: WIND_CONSTANTS.BREEZE_Y * Math.sin((tau * t) / 41 + 1.1),
  };
}

/**
 * The wind at a place (CSS pixels of the view) and a time (seconds on the snow's clock), CSS px a second. `held` is a
 * gust held by a test at that strength, full, whatever the timeline says (0 for none). The gust blows sideways, stronger
 * in some places than others; the swirl is divergence-free (a stream of plane waves), so that it turns the air over and
 * flakes that lag it gather where it gathers. `scale` is the Wind setting: it multiplies the whole wind.
 */
export function windAt(x: number, y: number, t: number, held = 0, scale = 1): Point {
  const level = held !== 0 ? held : gustLevel(t);
  const calm = breezeAt(t);
  const amp = WIND_CONSTANTS.SWIRL_CALM + WIND_CONSTANTS.SWIRL_GUST * Math.min(1, Math.abs(level) / GUST_PEAK.max);
  let sx = 0;
  let sy = 0;
  for (const w of SWIRL_WAVES) {
    const dx = Math.cos(w.angle);
    const dy = Math.sin(w.angle);
    const c = Math.cos(((Math.PI * 2) / w.length) * (dx * x + dy * y) + w.rate * t + w.phase) * amp * w.weight;
    sx += dy * c;
    sy -= dx * c;
  }
  const spread = 1 + WIND_CONSTANTS.GUST_SPREAD * Math.sin(0.021 * x + 0.013 * y - 0.7 * t);
  return { x: (calm.x + level * spread + sx) * scale, y: (calm.y + sy) * scale };
}

/** The pointer: where it is (CSS pixels of the view) and how fast it is going, CSS px a second. */
export interface PointerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** The wind the pointer makes at a place: along its velocity, fading to nothing POINTER_REACH px from it. */
export function pointerWind(x: number, y: number, p: PointerState): Point {
  const d = Math.hypot(x - p.x, y - p.y);
  if (d >= POINTER_REACH) return { x: 0, y: 0 };
  const fall = (1 - d / POINTER_REACH) ** 2;
  let wx = p.vx * WIND_CONSTANTS.POINTER_GAIN * fall;
  let wy = p.vy * WIND_CONSTANTS.POINTER_GAIN * fall;
  const m = Math.hypot(wx, wy);
  const cap = WIND_CONSTANTS.POINTER_CAP;
  if (m > cap) {
    wx *= cap / m;
    wy *= cap / m;
  }
  return { x: wx, y: wy };
}

/** Floats in one flake's record (snow-step.wgsl's `Flake`), and where each field sits in it, in floats. A test holds these to WGSL's own. */
export const FLAKE_FLOATS = 14;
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
  vx: 12,
  vy: 13,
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
  /** A gust held by a test, CSS px a second, signed; 0 for none. */
  gust: number;
  /** Where the pointer is and how fast it is going: the wind it makes. */
  pointer: PointerState;
  /** The Size, Wind and Glints settings: what the flakes' radius and the wind are scaled by, and the glints' brightness. */
  size: number;
  wind: number;
  glints: number;
}

/** The settings the snow is handed each frame: all 1 at the defaults. */
export interface SnowLook {
  size: number;
  wind: number;
  glints: number;
}

export interface Snow {
  /** Forgets all time and scroll: the snow is a new one, from this scroll offset. */
  reset(x: number, y: number): void;
  /** The pointer is at this place (CSS pixels from the view's corner); the path from where it was is brushed. */
  brush(at: Point, now?: number): void;
  /** Holds a gust at this strength (CSS px a second, signed), or lets go with null. For a test. */
  hold(strength: number | null): void;
  /** The pointer left, so its next place is not joined to its last. */
  leave(): void;
  /** What to do now: `scroll` is the offset of the page as the texture holds it, and `limit` the most steps. */
  plan(now: number, scroll: Point, limit: number, look?: SnowLook): SnowPlan;
}

export function createSnow(): Snow {
  const counter = createSteps(SNOW_STEP, Infinity);
  const scroll = createCellScroll(SCROLL_UNIT);
  let pending: Point[] = [];
  let last: Point | null = null;
  let taken = 0;
  let held = 0;
  // The pointer: its last place and reading, and its velocity, smoothed over about 50 ms.
  let pointer: PointerState = { x: 0, y: 0, vx: 0, vy: 0 };
  let pointerAt = -Infinity;
  let moving = false;

  return {
    reset(x, y) {
      scroll.reset(x, y);
      counter.reset();
      taken = 0;
      pending = [];
      last = null;
      pointer = { x: 0, y: 0, vx: 0, vy: 0 };
      pointerAt = -Infinity;
      moving = false;
    },
    hold(strength) {
      held = strength ?? 0;
    },
    brush(at, now) {
      if (now !== undefined) {
        const dt = now - pointerAt;
        if (moving && dt > 0) {
          const k = 1 - Math.exp(-dt / POINTER_SMOOTH);
          const cap = POINTER_SPEED_CAP;
          const vx = Math.max(-cap, Math.min(cap, (at.x - pointer.x) / dt));
          const vy = Math.max(-cap, Math.min(cap, (at.y - pointer.y) / dt));
          pointer = {
            x: at.x,
            y: at.y,
            vx: pointer.vx + (vx - pointer.vx) * k,
            vy: pointer.vy + (vy - pointer.vy) * k,
          };
          pointerAt = now;
        } else if (dt !== 0 || !moving) {
          pointer = { x: at.x, y: at.y, vx: 0, vy: 0 };
          pointerAt = now;
        } else {
          // Two readings at one moment: where it is now, its speed as it was.
          pointer = { ...pointer, x: at.x, y: at.y };
        }
        moving = true;
      }
      for (const p of trail(last, at, BRUSH_RADIUS / 2)) pending.push({ x: p.x, y: p.y });
      last = at;
      if (pending.length > MAX_BRUSH) pending = pending.slice(pending.length - MAX_BRUSH);
    },
    leave() {
      last = null;
      moving = false;
      pointer = { ...pointer, vx: 0, vy: 0 };
    },
    plan(now, at, max, look = { size: 1, wind: 1, glints: 1 }) {
      const n = counter.advance(now, max);
      const units = scroll.move(at.x, at.y);
      const plan: SnowPlan = {
        kind: 'snow',
        steps: n,
        first: taken,
        shift: { x: units.x * SCROLL_UNIT, y: units.y * SCROLL_UNIT },
        brush: pending.slice(),
        radius: BRUSH_RADIUS,
        gust: held,
        // A pointer that has not been read for a moment has stopped: it blows nothing.
        pointer: moving && now - pointerAt <= POINTER_STALE ? { ...pointer } : { ...pointer, vx: 0, vy: 0 },
        size: look.size,
        wind: look.wind,
        glints: look.glints,
      };
      taken += n;
      // The brush is spent by a step that takes it; with none due it waits for the next frame.
      if (n > 0) pending = [];
      return plan;
    },
  };
}

/** Bytes of one `Sim` slot the GPU reads (snow-step.wgsl's struct), and where each field sits in it. A test holds these to WGSL's own. */
export const SIM_BYTES = 64;
export const SIM_OFFSETS = {
  view: 0,
  count: 8,
  step: 12,
  shift: 16,
  brushes: 24,
  radius: 28,
  gust: 32,
  size: 36,
  wind: 40,
  pointer: 48,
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
  gust: number;
  size: number;
  wind: number;
  pointer: PointerState;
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
  view.setFloat32(at + SIM_OFFSETS.gust, v.gust, true);
  view.setFloat32(at + SIM_OFFSETS.size, v.size, true);
  view.setFloat32(at + SIM_OFFSETS.wind, v.wind, true);
  view.setFloat32(at + SIM_OFFSETS.pointer, v.pointer.x, true);
  view.setFloat32(at + SIM_OFFSETS.pointer + 4, v.pointer.y, true);
  view.setFloat32(at + SIM_OFFSETS.pointer + 8, v.pointer.vx, true);
  view.setFloat32(at + SIM_OFFSETS.pointer + 12, v.pointer.vy, true);
}
