import { describe, expect, it } from 'vitest';
import { gridSize } from '../src/canvas/sizing';

const base = { cssWidth: 1280, cssHeight: 800, devicePixelRatio: 2, maxSide: 16384 };

describe('gridSize', () => {
  it('believes a device box that agrees with css x ratio', () => {
    expect(gridSize({ ...base, deviceBox: { inline: 2560, block: 1600 } })).toEqual({
      width: 2560,
      height: 1600,
      by: 'device-pixel box',
    });
  });

  it('believes a box within 1 px, and uses the box value', () => {
    expect(gridSize({ ...base, cssWidth: 1280.4, deviceBox: { inline: 2561, block: 1599 } })).toEqual({
      width: 2561,
      height: 1599,
      by: 'device-pixel box',
    });
  });

  it('falls back to the ratio under an emulated ratio, where the box is the css size', () => {
    expect(gridSize({ ...base, deviceBox: { inline: 1280, block: 800 } })).toEqual({
      width: 2560,
      height: 1600,
      by: 'pixel ratio',
    });
  });

  it('falls back when only one side disagrees', () => {
    expect(gridSize({ ...base, deviceBox: { inline: 2560, block: 800 } }).by).toBe('pixel ratio');
    expect(gridSize({ ...base, deviceBox: { inline: 1280, block: 1600 } }).by).toBe('pixel ratio');
  });

  it('uses the ratio when there is no box, rounding', () => {
    expect(gridSize({ cssWidth: 390.4, cssHeight: 844, devicePixelRatio: 3, maxSide: 16384 })).toEqual({
      width: 1171,
      height: 2532,
      by: 'pixel ratio',
    });
  });

  it('clamps each side to maxSide, box or ratio', () => {
    expect(gridSize({ ...base, maxSide: 2048, deviceBox: { inline: 2560, block: 1600 } })).toMatchObject({
      width: 2048,
      height: 1600,
    });
    expect(gridSize({ ...base, maxSide: 1000 })).toMatchObject({ width: 1000, height: 1000 });
  });

  it('is never below 1', () => {
    expect(gridSize({ cssWidth: 0, cssHeight: 0.1, devicePixelRatio: 1, maxSide: 100 })).toMatchObject({
      width: 1,
      height: 1,
    });
    expect(gridSize({ ...base, deviceBox: { inline: 0, block: 0 }, cssWidth: 0, cssHeight: 0 })).toMatchObject({
      width: 1,
      height: 1,
    });
  });

  it('is never above 1 even when maxSide is below 1', () => {
    expect(gridSize({ ...base, maxSide: 0 })).toMatchObject({ width: 1, height: 1 });
  });

  it('refuses non-finite input by a named error', () => {
    expect(() => gridSize({ ...base, cssWidth: Number.NaN })).toThrowError(
      expect.objectContaining({ name: 'GridSizeError' }) as Error,
    );
    expect(() => gridSize({ ...base, devicePixelRatio: Number.POSITIVE_INFINITY })).toThrowError(
      expect.objectContaining({ name: 'GridSizeError' }) as Error,
    );
  });
});
