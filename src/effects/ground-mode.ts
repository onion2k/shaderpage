// Whether a page's ground is light or dark, as the shaders are told it (`ground_mode` in common.wgsl): 0 for dark, 1
// for light, where light is a relative luminance above 0.4. The lit effects add light to a dark ground and shade a
// light one; the default tints come in a set for each. Pure.
import type { Colour } from './colour';

/** The relative luminance above which a ground counts as light. */
export const LIGHT_GROUND_LUMINANCE = 0.4;

export type GroundMode = 0 | 1;

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** WCAG relative luminance of a colour whose channels are 0..1 (its alpha is not looked at). */
export function relativeLuminance(c: Colour): number {
  return 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
}

export function groundMode(ground: Colour): GroundMode {
  return relativeLuminance(ground) > LIGHT_GROUND_LUMINANCE ? 1 : 0;
}
