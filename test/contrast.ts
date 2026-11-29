// WCAG 2.2 contrast, worked out from the definition in the standard and from nothing else, so a test that holds the
// site's colours to a figure is not holding them to the code under test. Without it the contrast criteria would
// rest on figures copied from a mock sheet.

/** Red, green and blue, each 0..255. They may be fractional: a brightened colour is not a whole number. */
export type Rgb = readonly [number, number, number];

export function parseHex(hex: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) throw new Error(`not a six-digit hex colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance, 0 for black and 1 for white. */
export function luminance(colour: Rgb): number {
  return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
}

/** Contrast ratio, from 1 (the same) to 21 (black on white), whichever colour is lighter. */
export function contrast(a: Rgb | string, b: Rgb | string): number {
  const la = luminance(typeof a === 'string' ? parseHex(a) : a);
  const lb = luminance(typeof b === 'string' ? parseHex(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * The brightest luminance a background can have for `fg` to hold `min`:1 against it. Solved from the definition of
 * the ratio: (Lfg + 0.05) / (Lbg + 0.05) = min. Negative where even black will not do.
 */
export function luminanceCap(fg: Rgb | string, min: number): number {
  return (luminance(typeof fg === 'string' ? parseHex(fg) : fg) + 0.05) / min - 0.05;
}

/**
 * A ground with light of a colour laid on it, the way the shaders lay it: the tint, times how bright, added to each
 * channel of the ground as the stored (sRGB) numbers, and stopped at 255.
 */
export function addLight(ground: Rgb, tint: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => Math.min(255, ground[i] + tint[i] * amount)) as unknown as Rgb;
}

/**
 * A ground with a colour laid over it, the way the shaders that lay a colour (not add one) do: each channel is the ground's
 * and the colour's, mixed by `amount`, as the stored (sRGB) numbers.
 */
export function mixLight(ground: Rgb, colour: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => ground[i] * (1 - amount) + colour[i] * amount) as unknown as Rgb;
}

/**
 * The darkest luminance a background can have for a darker `fg` to hold `min`:1 against it: the light-ground twin of
 * `luminanceCap`. Solved from the definition: (Lbg + 0.05) / (Lfg + 0.05) = min.
 */
export function luminanceFloor(fg: Rgb | string, min: number): number {
  return (luminance(typeof fg === 'string' ? parseHex(fg) : fg) + 0.05) * min - 0.05;
}

/**
 * A light ground with a light of a colour laid on it, the way the shaders lay it there: (1 - tint) times how bright,
 * taken from each channel of the ground as the stored (sRGB) numbers, and stopped at 0. A warm light is a warm shade.
 */
export function shadeLight(ground: Rgb, tint: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => Math.max(0, ground[i] - (255 - tint[i]) * amount)) as unknown as Rgb;
}
