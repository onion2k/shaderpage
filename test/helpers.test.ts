import { describe, expect, it } from 'vitest';
import { mulberry32 } from './helpers';

describe('mulberry32', () => {
  it('gives the same run for the same seed and a different one for another', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const c = mulberry32(8);
    const runA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(runA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(runA);
  });

  it('is the published mulberry32, so a seed means the same run everywhere', () => {
    const next = mulberry32(1);
    expect([next(), next(), next()].map((v) => v.toFixed(8))).toEqual(['0.62707394', '0.00273572', '0.52744704']);
  });

  it('stays in [0, 1)', () => {
    const next = mulberry32(1);
    for (let i = 0; i < 1000; i++) {
      const v = next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
