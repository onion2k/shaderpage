import { describe, expect, it } from 'vitest';
import {
  MAX_RIPPLES,
  MOVE_DISTANCE,
  MOVE_INTERVAL,
  MOVE_STRENGTH,
  PRESS_STRENGTH,
  RIPPLE_LIFE,
  createRipples,
} from '../src/effects/ripples';
import { mulberry32 } from './helpers';

const W = 1000;
const H = 500;

describe('constants', () => {
  it('are the mock settings', () => {
    expect([MAX_RIPPLES, RIPPLE_LIFE, PRESS_STRENGTH, MOVE_STRENGTH, MOVE_DISTANCE, MOVE_INTERVAL]).toEqual([
      8, 2.2, 1, 0.45, 90, 0.35,
    ]);
  });
});

describe('press', () => {
  it('always adds, as a fraction of the canvas, with the press strength', () => {
    const r = createRipples();
    r.press(0.25, 0.75, 4);
    r.press(0.25, 0.75, 4);
    expect(r.list).toEqual([
      { x: 0.25, y: 0.75, start: 4, strength: PRESS_STRENGTH },
      { x: 0.25, y: 0.75, start: 4, strength: PRESS_STRENGTH },
    ]);
  });

  it('keeps at most 8, dropping the oldest', () => {
    const r = createRipples();
    for (let i = 0; i < MAX_RIPPLES + 3; i++) r.press(0.5, 0.5, i);
    expect(r.list).toHaveLength(MAX_RIPPLES);
    expect(r.list.map((p) => p.start)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it.each([
    [Number.NaN, 0, 0],
    [0, Number.POSITIVE_INFINITY, 0],
    [0, 0, Number.NaN],
  ])('refuses non-finite input (%s, %s, %s) by a named error and adds nothing', (x, y, now) => {
    const r = createRipples();
    expect(() => r.press(x, y, now)).toThrowError(expect.objectContaining({ name: 'RippleInputError' }) as Error);
    expect(r.list).toHaveLength(0);
  });
});

describe('move', () => {
  it('adds the first one, as a fraction of the css size, with the move strength', () => {
    const r = createRipples();
    expect(r.move(250, 125, W, H, 0)).toBe(true);
    expect(r.list).toEqual([{ x: 0.25, y: 0.25, start: 0, strength: MOVE_STRENGTH }]);
  });

  it('refuses when neither far enough nor late enough', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    expect(r.move(MOVE_DISTANCE - 1, 0, W, H, MOVE_INTERVAL - 0.01)).toBe(false);
    expect(r.list).toHaveLength(1);
  });

  it('adds when far enough alone, at exactly the distance', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    expect(r.move(MOVE_DISTANCE, 0, W, H, 0.01)).toBe(true);
    expect(r.list).toHaveLength(2);
  });

  it('measures the distance in both axes', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    expect(r.move(60, 70, W, H, 0.01)).toBe(true); // hypot is about 92
  });

  it('adds when late enough alone, at exactly the interval', () => {
    const r = createRipples();
    r.move(10, 10, W, H, 0);
    expect(r.move(10, 10, W, H, MOVE_INTERVAL - 0.01)).toBe(false);
    expect(r.move(10, 10, W, H, MOVE_INTERVAL)).toBe(true);
  });

  it('adds when both are met', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    expect(r.move(500, 0, W, H, 5)).toBe(true);
  });

  it('measures from the last move ripple, not from a refused move', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    expect(r.move(50, 0, W, H, 0.1)).toBe(false);
    expect(r.move(100, 0, W, H, 0.2)).toBe(true);
  });

  it('is not reset by a press', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    r.press(0, 0, 0.3);
    expect(r.move(0, 0, W, H, 0.31)).toBe(false);
    expect(r.move(0, 0, W, H, MOVE_INTERVAL)).toBe(true);
  });

  it('forgets the last move on clear, so the next one adds', () => {
    const r = createRipples();
    r.move(0, 0, W, H, 0);
    r.clear();
    expect(r.list).toHaveLength(0);
    expect(r.move(0, 0, W, H, 0.01)).toBe(true);
  });

  it.each([
    [Number.NaN, 0, W, H, 0],
    [0, Number.NaN, W, H, 0],
    [0, 0, Number.NaN, H, 0],
    [0, 0, W, Number.POSITIVE_INFINITY, 0],
    [0, 0, W, H, Number.NaN],
    [0, 0, 0, H, 0],
    [0, 0, W, -1, 0],
  ])('refuses bad input (%s, %s, %s, %s, %s) by a named error', (x, y, w, h, now) => {
    const r = createRipples();
    expect(() => r.move(x, y, w, h, now)).toThrowError(expect.objectContaining({ name: 'RippleInputError' }) as Error);
    expect(r.list).toHaveLength(0);
  });
});

describe('expire', () => {
  it('removes a ripple at exactly its life and not a moment before', () => {
    const r = createRipples();
    r.press(0.5, 0.5, 0);
    r.expire(RIPPLE_LIFE - 0.001);
    expect(r.list).toHaveLength(1);
    r.expire(RIPPLE_LIFE);
    expect(r.list).toHaveLength(0);
  });

  it('removes the old and keeps the young, wherever they sit in the list', () => {
    const r = createRipples();
    r.press(0.1, 0.1, 0);
    r.press(0.2, 0.2, 2);
    r.press(0.3, 0.3, 0.5);
    r.expire(2.8);
    expect(r.list.map((p) => p.x)).toEqual([0.2]);
  });

  it('refuses a non-finite time', () => {
    const r = createRipples();
    expect(() => r.expire(Number.NaN)).toThrowError(expect.objectContaining({ name: 'RippleInputError' }) as Error);
  });
});

describe('a seeded run of random input', () => {
  it.each([1, 2, 3, 4, 5])('seed %i stays within 8, finite, and always empties', (seed) => {
    const next = mulberry32(seed);
    const r = createRipples();
    let now = 0;
    for (let i = 0; i < 2000; i++) {
      const action = Math.floor(next() * 4);
      if (action === 0) r.press(next(), next(), now);
      else if (action === 1) r.move(next() * W, next() * H, W, H, now);
      else if (action === 2) r.expire(now);
      else now += next() * 1.2;
      expect(r.list.length).toBeLessThanOrEqual(MAX_RIPPLES);
      for (const p of r.list) {
        expect(
          Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.start) && Number.isFinite(p.strength),
        ).toBe(true);
      }
    }
    now += RIPPLE_LIFE;
    r.expire(now);
    expect(r.list).toHaveLength(0);
  });
});
