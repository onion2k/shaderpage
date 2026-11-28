import { describe, expect, it } from 'vitest';
import {
  mixLight,
  addLight,
  contrast,
  luminance,
  luminanceCap,
  parseHex,
  luminanceFloor,
  shadeLight,
} from './contrast';

describe('parseHex', () => {
  it('reads six digits in either case', () => {
    expect(parseHex('#0c2f3a')).toEqual([12, 47, 58]);
    expect(parseHex('#FFB45C')).toEqual([255, 180, 92]);
  });
  it('refuses what is not a six-digit hex colour', () => {
    expect(() => parseHex('#fff')).toThrow();
    expect(() => parseHex('red')).toThrow();
  });
});

describe('luminance', () => {
  it('is 0 for black and 1 for white', () => {
    expect(luminance([0, 0, 0])).toBe(0);
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 10);
  });
  it('weights green most and blue least', () => {
    expect(luminance([0, 255, 0])).toBeCloseTo(0.7152, 4);
    expect(luminance([255, 0, 0])).toBeCloseTo(0.2126, 4);
    expect(luminance([0, 0, 255])).toBeCloseTo(0.0722, 4);
  });
});

describe('contrast, on pairs whose ratio is known', () => {
  it('black on white is 21, either way round', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 6);
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 6);
  });
  it('the same colour is 1', () => {
    expect(contrast('#4f8c99', '#4f8c99')).toBe(1);
  });
  it('#777777 on white is 4.48, the figure the standard is known by', () => {
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
  it('#767676 on white just passes 4.5', () => {
    expect(contrast('#767676', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });
  it('takes fractional channels, as a brightened colour has', () => {
    expect(contrast([119.5, 119.5, 119.5], '#ffffff')).toBeGreaterThan(contrast('#777777', '#ffffff') - 0.05);
  });
});

describe('luminanceCap', () => {
  it('is the brightest a background can be and still hold the ratio: white at 7:1 is 0.1', () => {
    expect(luminanceCap('#ffffff', 7)).toBeCloseTo(0.1, 10);
    expect(luminanceCap('#000000', 7)).toBeLessThan(0);
  });
  it('is the luminance at which the contrast is exactly the ratio', () => {
    const cap = luminanceCap('#b9d8d6', 7);
    expect((luminance(parseHex('#b9d8d6')) + 0.05) / (cap + 0.05)).toBeCloseTo(7, 10);
  });
  it('is lower for a lower ratio asked of a dimmer colour', () => {
    expect(luminanceCap('#4f8c99', 3)).toBeLessThan(luminanceCap('#eaf6f4', 7));
  });
});

describe('addLight', () => {
  it('adds the tint, scaled, to each channel, and stops at 255', () => {
    expect(addLight([10, 20, 30], [100, 200, 255], 0.5)).toEqual([60, 120, 157.5]);
    expect(addLight([200, 200, 200], [255, 255, 255], 1)).toEqual([255, 255, 255]);
    expect(addLight([10, 20, 30], [255, 255, 255], 0)).toEqual([10, 20, 30]);
  });
});

describe('mixLight', () => {
  it('lays a colour over a ground by an amount: none leaves the ground, all is the colour', () => {
    expect(mixLight([10, 20, 30], [110, 220, 130], 0)).toEqual([10, 20, 30]);
    expect(mixLight([10, 20, 30], [110, 220, 130], 1)).toEqual([110, 220, 130]);
    expect(mixLight([10, 20, 30], [110, 220, 130], 0.25)).toEqual([35, 70, 55]);
  });
  it('is never brighter than adding the same amount of the colour', () => {
    const g = [12, 47, 58] as const;
    const c = [255, 194, 122] as const;
    expect(luminance(mixLight(g, c, 0.3))).toBeLessThan(luminance(addLight(g, c, 0.3)));
  });
});

describe('shadeLight', () => {
  it('takes (1 - tint) times the amount from each channel, as the shaders do on a light ground, and stops at 0', () => {
    expect(shadeLight([255, 255, 255], [163, 82, 0], 0.5)).toEqual([209, 168.5, 127.5]);
    expect(shadeLight([10, 20, 30], [0, 0, 0], 1)).toEqual([0, 0, 0]);
    expect(shadeLight([200, 200, 200], [255, 255, 255], 1)).toEqual([200, 200, 200]);
  });
});

describe('luminanceFloor', () => {
  it('is the luminance at which the contrast is exactly the ratio, for a darker colour on a lighter ground', () => {
    const floor = luminanceFloor('#111111', 7);
    expect((floor + 0.05) / (luminance(parseHex('#111111')) + 0.05)).toBeCloseTo(7, 10);
  });
  it('is more than the colour itself, and 0.339 for #111111 at 7:1', () => {
    expect(luminanceFloor('#111111', 7)).toBeGreaterThan(luminance(parseHex('#111111')));
    expect(luminanceFloor('#111111', 7)).toBeCloseTo(0.339, 3);
  });
});
