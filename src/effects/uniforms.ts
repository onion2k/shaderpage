// The layout of the shaders' uniform buffer, said once, and the packing of the page's values into it. WGSL's rules
// move fields (a vec2f after a lone f32 skips to an 8-byte boundary), so the offsets are written out and a test
// holds them equal to what `struct U` in common.wgsl works out to, joined to each effect's file. Without that a
// shader reads the wrong floats.
import { MAX_BOXES, MAX_TUBES, MAX_WEBS, type BoxValue } from './boxes';
import type { Colour } from './colour';
import { groundMode } from './ground-mode';
import { MAX_RIPPLES, type Ripple } from './ripples';

/** Float offsets, matching `struct U` in common.wgsl. */
export const RES = 0; // vec2f: width, height
export const TIME = 2;
export const COUNT = 3;
export const SCALE = 4;
export const SCROLL = 5;
export const POINTER = 6; // vec2f, device pixels; -1, -1 for none
export const FRAME = 8;
export const BOX_COUNT = 9;
export const PAGE = 10; // vec2f: the page's scroll offset, CSS pixels
export const LIGHT = 12; // vec2f
/** 0 for a dark ground, 1 for a light one (ground-mode.ts): in the padding before the ground. */
export const GROUND_MODE = 14;
export const GROUND = 16; // vec4f
export const TINT = 20; // vec4f
export const RIPPLES = 24;
/** Each ripple is one vec4f: x, y, start, strength. */
export const RIPPLE_FLOATS = 4;
export const BOXES = RIPPLES + MAX_RIPPLES * RIPPLE_FLOATS;
/** Each box is one vec4f: x, y, width, height. */
export const BOX_FLOATS = 4;
export const COUNTS = BOXES + MAX_BOXES * BOX_FLOATS; // vec4f: webs, tubes
export const TINT2 = COUNTS + 4; // vec4f
export const TUBES = TINT2 + 4;
/** Each tube is two vec4f: its ends, and how lit it is and which colour. */
export const TUBE_FLOATS = 4;
export const TUBE_STATE = TUBES + MAX_TUBES * TUBE_FLOATS;
export const WEB_A = TUBE_STATE + MAX_TUBES * TUBE_FLOATS;
/** Each web is two vec4f, in two arrays: its corner, radius and seed; then its quarter, how much is drawn and its sag. */
export const WEB_FLOATS = 4;
export const WEB_B = WEB_A + MAX_WEBS * WEB_FLOATS;
/** The kind of each box (boxes.ts's BOX_KINDS), one float each, so four to a vec4f. */
export const BOX_KINDS = WEB_B + MAX_WEBS * WEB_FLOATS;
/** The drawn effect's settings, two vec4f (settings.ts's PARAM_FLOATS floats, each in the slot its setting names). */
/** The tints on a light ground (plans/ground-map.md): the effect's first and second colours, vec4f each. */
export const TINT_LIGHT = BOX_KINDS + MAX_BOXES;
export const TINT2_LIGHT = TINT_LIGHT + 4;
export const PARAMS = TINT2_LIGHT + 4;
export const UNIFORM_FLOATS = PARAMS + 8;

/** A neon tube as the shader is given it: where it runs (page coordinates, CSS pixels) and how lit it is. */
export interface TubeValue {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** 0..1. */
  level: number;
  /** 0 for the warm colour, 1 for the cool one. */
  cool: number;
}

/** A web as the shader is given it. */
export interface WebValue {
  x: number;
  y: number;
  /** CSS pixels: how far out it is drawn. */
  radius: number;
  seed: number;
  /** 1 or -1; 0 for threads strung across a gap, whose `radius` is then the gap's width and `sy` its height. */
  sx: 1 | -1 | 0;
  sy: number;
  alpha: number;
  sag: number;
}

export interface UniformValues {
  /** The canvas grid, in device pixels. */
  width: number;
  height: number;
  time: number;
  /** Device pixels per CSS pixel. */
  scale: number;
  scroll: number;
  ripples: readonly Ripple[];
  /** In device pixels from the canvas's corner; none by default. */
  pointer?: { x: number; y: number } | null;
  /** Frames drawn so far. */
  frame?: number;
  /** The page's scroll offset in CSS pixels. */
  page?: { x: number; y: number };
  /** The light's place, 0..1 of the canvas. */
  light?: { x: number; y: number };
  ground?: Colour;
  tint?: Colour;
  /** The effect's second token colour. */
  tint2?: Colour;
  /** The same two on a light ground. */
  tintLight?: Colour;
  tint2Light?: Colour;
  /** The blocks' rectangles, in page coordinates. */
  boxes?: readonly (BoxValue | (Pick<BoxValue, 'x' | 'y' | 'width' | 'height'> & { kind?: number }))[];
  tubes?: readonly TubeValue[];
  webs?: readonly WebValue[];
  /** The drawn effect's settings as `paramsFor` makes them; 0s where none. */
  params?: ArrayLike<number>;
}

function colour(target: Float32Array, at: number, c: Colour): void {
  target[at] = c.r;
  target[at + 1] = c.g;
  target[at + 2] = c.b;
  target[at + 3] = c.a;
}

export function packUniforms(target: Float32Array, values: UniformValues): void {
  if (target.length !== UNIFORM_FLOATS) {
    throw new Error(`the uniform buffer holds ${UNIFORM_FLOATS} floats, not ${target.length}`);
  }
  target.fill(0);
  const count = Math.min(values.ripples.length, MAX_RIPPLES);
  target[RES] = values.width;
  target[RES + 1] = values.height;
  target[TIME] = values.time;
  target[COUNT] = count;
  target[SCALE] = values.scale;
  target[SCROLL] = values.scroll;
  target[POINTER] = values.pointer?.x ?? -1;
  target[POINTER + 1] = values.pointer?.y ?? -1;
  target[FRAME] = values.frame ?? 0;
  target[PAGE] = values.page?.x ?? 0;
  target[PAGE + 1] = values.page?.y ?? 0;
  target[LIGHT] = values.light?.x ?? 0.5;
  target[LIGHT + 1] = values.light?.y ?? 0.15;
  const ground = values.ground ?? { r: 0, g: 0, b: 0, a: 1 };
  colour(target, GROUND, ground);
  target[GROUND_MODE] = groundMode(ground);
  colour(target, TINT, values.tint ?? { r: 0, g: 0, b: 0, a: 0 });
  for (let i = 0; i < count; i++) {
    const ripple = values.ripples[i];
    const at = RIPPLES + i * RIPPLE_FLOATS;
    target[at] = ripple.x;
    target[at + 1] = ripple.y;
    target[at + 2] = ripple.start;
    target[at + 3] = ripple.strength;
  }
  const boxes = values.boxes ?? [];
  const boxCount = Math.min(boxes.length, MAX_BOXES);
  target[BOX_COUNT] = boxCount;
  for (let i = 0; i < boxCount; i++) {
    const at = BOXES + i * BOX_FLOATS;
    target[at] = boxes[i].x;
    target[at + 1] = boxes[i].y;
    target[at + 2] = boxes[i].width;
    target[at + 3] = boxes[i].height;
    target[BOX_KINDS + i] = boxes[i].kind ?? 0;
  }
  for (let i = 0; i < 8; i++) target[PARAMS + i] = values.params?.[i] ?? 0;
  const tubes = (values.tubes ?? []).slice(0, MAX_TUBES);
  const webs = (values.webs ?? []).slice(0, MAX_WEBS);
  target[COUNTS] = webs.length;
  target[COUNTS + 1] = tubes.length;
  colour(target, TINT2, values.tint2 ?? { r: 0, g: 0, b: 0, a: 0 });
  colour(target, TINT_LIGHT, values.tintLight ?? { r: 0, g: 0, b: 0, a: 0 });
  colour(target, TINT2_LIGHT, values.tint2Light ?? { r: 0, g: 0, b: 0, a: 0 });
  tubes.forEach((t, i) => {
    const at = TUBES + i * TUBE_FLOATS;
    target[at] = t.x1;
    target[at + 1] = t.y1;
    target[at + 2] = t.x2;
    target[at + 3] = t.y2;
    target[TUBE_STATE + i * TUBE_FLOATS] = t.level;
    target[TUBE_STATE + i * TUBE_FLOATS + 1] = t.cool;
  });
  webs.forEach((w, i) => {
    const at = WEB_A + i * WEB_FLOATS;
    target[at] = w.x;
    target[at + 1] = w.y;
    target[at + 2] = w.radius;
    target[at + 3] = w.seed;
    const b = WEB_B + i * WEB_FLOATS;
    target[b] = w.sx;
    target[b + 1] = w.sy;
    target[b + 2] = w.alpha;
    target[b + 3] = w.sag;
  });
}
