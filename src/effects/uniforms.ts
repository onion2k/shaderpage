// The layout of the shader's uniform buffer, said once, and the packing of the page's values into it. WGSL's rules
// move fields (a vec2f after a lone f32 skips to an 8-byte boundary), so the offsets are written out and a test
// holds them equal to what the struct in page.wgsl works out to. Without that the shader reads the wrong floats.
import { MAX_RIPPLES, type Ripple } from './ripples';

/** Float offsets, matching `struct U` in page.wgsl. */
export const RES = 0; // vec2f: width, height
export const TIME = 2;
export const COUNT = 3;
export const SCALE = 4;
export const SCROLL = 5;
// Floats 6 and 7 are padding: the ripples array aligns to 16 bytes.
export const RIPPLES = 8;
/** Each ripple is one vec4f: x, y, start, strength. */
export const RIPPLE_FLOATS = 4;
export const UNIFORM_FLOATS = RIPPLES + MAX_RIPPLES * RIPPLE_FLOATS;

export interface UniformValues {
  /** The canvas grid, in device pixels. */
  width: number;
  height: number;
  time: number;
  /** Device pixels per CSS pixel. */
  scale: number;
  scroll: number;
  ripples: readonly Ripple[];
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
  for (let i = 0; i < count; i++) {
    const ripple = values.ripples[i];
    const at = RIPPLES + i * RIPPLE_FLOATS;
    target[at] = ripple.x;
    target[at + 1] = ripple.y;
    target[at + 2] = ripple.start;
    target[at + 3] = ripple.strength;
  }
}
