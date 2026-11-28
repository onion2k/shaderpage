// The distance field of the content mask (halo.wgsl): one byte a texel, the distance in CSS pixels to the nearest solid
// pixel, as a share of FIELD_MAX. Common.wgsl's FIELD_MAX is the same number, and a test holds them equal. Pure.

/** CSS pixels the field reaches: a texel holds the distance up to this, and 255 means this far or further. */
export const FIELD_MAX = 48;

/** The distance in CSS pixels a field byte stands for. */
export function distanceOf(byte: number): number {
  return (byte / 255) * FIELD_MAX;
}
