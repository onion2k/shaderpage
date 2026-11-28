// Part 3 of plans/drop-in.md: whether a ground is light or dark, as the shaders are told it.
import { describe, expect, it } from 'vitest';
import { parseColour } from '../src/effects/colour';
import { groundMode, LIGHT_GROUND_LUMINANCE, relativeLuminance } from '../src/effects/ground-mode';
import { luminance, parseHex } from './contrast';

const colour = (hex: string) => {
  const c = parseColour(hex);
  if (!c) throw new Error(hex);
  return c;
};

describe('relativeLuminance', () => {
  it('is the standard definition: 0 for black, 1 for white, and equal to the test helper for the brochure', () => {
    expect(relativeLuminance(colour('#000000'))).toBe(0);
    expect(relativeLuminance(colour('#ffffff'))).toBeCloseTo(1, 10);
    for (const hex of ['#0c2f3a', '#e8eef6', '#808080', '#ff8800']) {
      expect(relativeLuminance(colour(hex)), hex).toBeCloseTo(luminance(parseHex(hex)), 6);
    }
  });
});

describe('groundMode', () => {
  it('is 0 for the brochure ground and 1 for white', () => {
    expect(groundMode(colour('#0c2f3a'))).toBe(0);
    expect(groundMode(colour('#ffffff'))).toBe(1);
  });
  it('turns over at relative luminance 0.4', () => {
    expect(LIGHT_GROUND_LUMINANCE).toBe(0.4);
    expect(groundMode(colour('#a9a9a9'))).toBe(0); // 0.397
    expect(groundMode(colour('#aaaaaa'))).toBe(1); // 0.402
  });
  it('is 0 for mid grey and for saturated colours that are not light', () => {
    expect(groundMode(colour('#808080'))).toBe(0);
    expect(groundMode(colour('#0000ff'))).toBe(0);
  });
  it('is 1 for pale yellow, which is light by luminance though dull in blue', () => {
    expect(groundMode(colour('#ffffcc'))).toBe(1);
  });
});
