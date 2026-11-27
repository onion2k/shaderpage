// The record of script work behind `site.timings()`: bounded, in order, and sorted into animation frames.
import { describe, expect, it } from 'vitest';
import { createTimings, perFrame, TIMINGS_KEPT } from '../src/timings';

describe('createTimings', () => {
  it('keeps the last TIMINGS_KEPT entries, oldest dropped, and no more', () => {
    expect(TIMINGS_KEPT).toBe(600);
    const timings = createTimings();
    for (let i = 0; i < TIMINGS_KEPT + 50; i++) {
      timings.record(i % 2 ? 'paint' : 'tick', i, i / 10);
      expect(timings.list().length).toBeLessThanOrEqual(TIMINGS_KEPT);
    }
    const kept = timings.list();
    expect(kept).toHaveLength(TIMINGS_KEPT);
    expect(kept[0]).toEqual({ kind: 'tick', at: 50, ms: 5 });
    expect(kept[kept.length - 1]).toEqual({ kind: 'paint', at: TIMINGS_KEPT + 49, ms: (TIMINGS_KEPT + 49) / 10 });
  });

  it('takes its bound as an argument, and a list handed out is a copy', () => {
    const timings = createTimings(3);
    for (let i = 0; i < 5; i++) timings.record('tick', i, 1);
    const kept = timings.list();
    expect(kept.map((w) => w.at)).toEqual([2, 3, 4]);
    kept.length = 0;
    expect(timings.list()).toHaveLength(3);
  });

  it('is emptied by clear', () => {
    const timings = createTimings(3);
    timings.record('paint', 1, 1);
    timings.clear();
    expect(timings.list()).toEqual([]);
  });

  it('refuses a bound under 1', () => {
    expect(() => createTimings(0)).toThrow();
  });
});

describe('perFrame', () => {
  const work = (at: number, ms: number) => ({ kind: 'tick' as const, at, ms });

  it('adds the work that began in each frame, frame start inclusive and next start exclusive', () => {
    const frames = [0, 16, 32];
    const got = perFrame([work(1, 1), work(15, 2), work(16, 4), work(40, 8)], frames, 48);
    expect(got).toEqual([3, 4, 8]);
  });

  it('counts a frame with no work as 0, and ignores work before the first frame or after the end', () => {
    expect(perFrame([work(-5, 9), work(100, 9)], [0, 16], 32)).toEqual([0, 0]);
  });

  it('does not count work that began at the end, which belongs to no frame', () => {
    expect(perFrame([work(32, 9)], [0, 16], 32)).toEqual([0, 0]);
  });

  it('is empty with no frames', () => {
    expect(perFrame([work(1, 1)], [], 10)).toEqual([]);
  });
});
