import { describe, expect, it } from 'vitest';
import { contrast, luminance, parseHex } from './contrast';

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
