import { describe, expect, it } from 'vitest';
import { judge, median, overBudget, percentile } from './perf-judging';

describe('percentile', () => {
  it('is the nearest rank', () => {
    const xs = [5, 1, 4, 2, 3];
    expect(median(xs)).toBe(3);
    expect(percentile(xs, 0)).toBe(1);
    expect(percentile(xs, 100)).toBe(5);
    expect(percentile(xs, 95)).toBe(5);
    expect(
      percentile(
        Array.from({ length: 100 }, (_, i) => i + 1),
        95,
      ),
    ).toBe(95);
  });
  it('does not change the list it is given, and refuses an empty one', () => {
    const xs = [3, 1, 2];
    percentile(xs, 50);
    expect(xs).toEqual([3, 1, 2]);
    expect(() => percentile([], 50)).toThrow();
    expect(() => percentile([1], 101)).toThrow();
  });
});

describe('judge', () => {
  it('says slower and faster both ways, past the tolerance', () => {
    expect(judge(2, 2.6, 0.25)).toBe('slower');
    expect(judge(2, 1.4, 0.25)).toBe('faster');
  });
  it('says within at and under the tolerance', () => {
    expect(judge(2, 2.5, 0.25)).toBe('within');
    expect(judge(2, 1.5, 0.25)).toBe('within');
    expect(judge(2, 2, 0.25)).toBe('within');
  });
  it('forgives a small absolute change, but not a bigger one', () => {
    expect(judge(0.2, 0.3, 0.25, 0.1)).toBe('within');
    expect(judge(0.2, 0.31, 0.25, 0.1)).toBe('slower');
    expect(judge(0.2, 0.09, 0.25, 0.1)).toBe('faster');
  });
  it('sees a doubling and a halving whatever the tolerance chosen is under them', () => {
    expect(judge(1, 2, 0.5)).toBe('slower');
    expect(judge(1, 0.5, 0.4)).toBe('faster');
  });
});

describe('overBudget', () => {
  it('is over only past the budget', () => {
    expect(overBudget(4, 4)).toBe(false);
    expect(overBudget(4.01, 4)).toBe(true);
  });
});
