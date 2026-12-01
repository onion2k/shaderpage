// Part 3 of plans/drop-in.md: whether a ground is light or dark, as the shaders are told it.
import { readFileSync } from 'node:fs';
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

describe('mode_at in common.wgsl (plans/ground-map.md, criterion 4)', () => {
  const wgsl = readFileSync(new URL('../src/effects/common.wgsl', import.meta.url), 'utf8');
  const fn = (name: string) => {
    const found = new RegExp(`fn ${name}\\([^)]*\\)[^{]*\\{([^}]*)\\}`).exec(wgsl);
    if (!found) throw new Error(`common.wgsl has no fn ${name}`);
    return found[1];
  };

  it('has the threshold of LIGHT_GROUND_LUMINANCE', () => {
    const found = /const LIGHT_GROUND_LUMINANCE\s*=\s*([0-9.]+)\s*;/.exec(wgsl);
    expect(found).not.toBeNull();
    expect(parseFloat(found?.[1] ?? 'NaN')).toBe(LIGHT_GROUND_LUMINANCE);
  });

  it('has the weights of relativeLuminance, red then green then blue', () => {
    const body = fn('mode_at');
    const weights = [...body.matchAll(/([0-9.]+)\s*\*\s*srgb_to_linear\(g\.([rgb])\)/g)].map((m) => [
      m[2],
      parseFloat(m[1]),
    ]);
    expect(weights).toEqual([
      ['r', 0.2126],
      ['g', 0.7152],
      ['b', 0.0722],
    ]);
  });

  it('has the curve of relativeLuminance: v / 12.92 up to 0.04045, else ((v + 0.055) / 1.055) ^ 2.4', () => {
    const body = fn('srgb_to_linear');
    expect(body).toMatch(/pow\(\(v \+ 0\.055\) \/ 1\.055, 2\.4\)/);
    expect(body).toMatch(/v \/ 12\.92/);
    expect(body).toMatch(/v <= 0\.04045/);
  });

  it('agrees with groundMode on a sweep of greys and the fixtures’ colours, by the same sum worked in the test', () => {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (const hex of ['#0c2f3a', '#0f1a24', '#e4e7ea', '#ffffff', '#008080', '#a9a9a9', '#aaaaaa', '#7f7f7f']) {
      const c = colour(hex);
      const lum = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
      expect(lum > 0.4 ? 1 : 0, hex).toBe(groundMode(c));
    }
  });
});
