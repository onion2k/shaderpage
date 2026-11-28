// What the three simulations (snow, smoke, water) share on the script's side (plans/shader-effects.md, parts 6 to 8):
// a whole number of fixed steps from the clock, the scroll moved as whole cells with the remainder carried, and a
// pointer's path turned into points close enough together to leave no gap. Pure: no clock of its own, no GPU.
import { describe, expect, it } from 'vitest';
import { createCellScroll, createSteps, trail } from '../src/effects/sim';

describe('createSteps', () => {
  it('says 0 on its first reading, which only sets where time began', () => {
    const steps = createSteps(1 / 60, 100);
    expect(steps.advance(5)).toBe(0);
  });

  it('gives a whole number of steps and carries the part left over, so no time is lost', () => {
    const steps = createSteps(0.1, 1000);
    steps.advance(0);
    expect(steps.advance(0.25)).toBe(2);
    // 0.05 s is owed, so 0.05 s more makes one more.
    expect(steps.advance(0.3)).toBe(1);
    expect(steps.advance(0.39)).toBe(0);
    expect(steps.advance(0.4)).toBe(1);
  });

  it('counts the steps taken, from the first reading, whatever the frames were', () => {
    const steps = createSteps(1 / 60, 100_000);
    steps.advance(0);
    let total = 0;
    for (let i = 1; i <= 600; i++) total += steps.advance(i * 0.0173);
    // 600 frames of 0.0173 s is 10.38 s, which is 622 steps and a bit.
    expect(total).toBe(Math.floor(10.38 * 60 + 1e-9));
    expect(steps.taken).toBe(total);
  });

  it('is the same number of steps in one jump as in many small frames', () => {
    const a = createSteps(1 / 60, 100_000);
    const b = createSteps(1 / 60, 100_000);
    a.advance(0);
    b.advance(0);
    let small = 0;
    for (let i = 1; i <= 300; i++) small += b.advance(i * 0.01);
    expect(a.advance(3)).toBe(small);
  });

  it('never gives more than its limit in one reading, and drops the rest: a hidden tab does not catch up', () => {
    const steps = createSteps(1 / 60, 8);
    steps.advance(0);
    expect(steps.advance(30)).toBe(8);
    // The 30 s were let go, not owed: the next frame gives one step, not another 8.
    expect(steps.advance(30 + 1 / 60)).toBe(1);
  });

  it('starts again from nothing when reset, so an effect chosen later does not run for the time it was not chosen', () => {
    const steps = createSteps(1 / 60, 100_000);
    steps.advance(0);
    steps.advance(1);
    steps.reset();
    expect(steps.taken).toBe(0);
    expect(steps.advance(100)).toBe(0);
    expect(steps.advance(100 + 2 / 60)).toBe(2);
  });

  it('does not run backwards', () => {
    const steps = createSteps(1 / 60, 100);
    steps.advance(10);
    expect(steps.advance(9)).toBe(0);
    expect(steps.advance(10 + 1 / 60)).toBe(1);
  });

  it('refuses a step that is not a positive length', () => {
    expect(() => createSteps(0, 1)).toThrow();
    expect(() => createSteps(-1, 1)).toThrow();
    expect(() => createSteps(Number.NaN, 1)).toThrow();
  });
});

describe('createCellScroll', () => {
  it('moves by whole cells, upwards as the page goes down, and carries the remainder', () => {
    const scroll = createCellScroll(2);
    scroll.reset(0, 0);
    expect(scroll.move(0, 200)).toEqual({ x: 0, y: -100 });
    // 3 px is one cell and 1 px left over.
    expect(scroll.move(0, 203)).toEqual({ x: 0, y: -1 });
    // 1 px more, with the 1 px carried, is another cell.
    expect(scroll.move(0, 204)).toEqual({ x: 0, y: -1 });
    expect(scroll.move(0, 204)).toEqual({ x: 0, y: 0 });
  });

  it('moves the other way when the page goes back up, and sideways the same way', () => {
    const scroll = createCellScroll(4);
    scroll.reset(100, 400);
    expect(scroll.move(100, 360)).toEqual({ x: 0, y: 10 });
    expect(scroll.move(112, 360)).toEqual({ x: -3, y: 0 });
  });

  it('adds up, over any run of scrolls, to the scroll taken in whole cells and a remainder under one cell', () => {
    const scroll = createCellScroll(2);
    scroll.reset(0, 0);
    let moved = 0;
    let top = 0;
    for (const d of [1, 1, 5, -3, 7, 0.5, 0.5, 11, -20, 3]) {
      top += d;
      moved += scroll.move(0, top).y;
    }
    // -moved cells of 2 px is the scroll, to within the cell the remainder holds.
    expect(Math.abs(-moved * 2 - top)).toBeLessThan(2);
  });

  it('forgets what it carried when reset', () => {
    const scroll = createCellScroll(2);
    scroll.reset(0, 0);
    scroll.move(0, 1);
    scroll.reset(0, 50);
    expect(scroll.move(0, 51)).toEqual({ x: 0, y: 0 });
    expect(scroll.move(0, 52)).toEqual({ x: 0, y: -1 });
  });
});

describe('trail', () => {
  it('is one point where the pointer did not move, or has no earlier place', () => {
    expect(trail(null, { x: 10, y: 10 }, 5)).toEqual([{ x: 10, y: 10 }]);
    expect(trail({ x: 10, y: 10 }, { x: 10, y: 10 }, 5)).toEqual([{ x: 10, y: 10 }]);
  });

  it('puts points no further apart than the spacing along a move, ending on the new place', () => {
    const points = trail({ x: 0, y: 0 }, { x: 100, y: 0 }, 12);
    expect(points[points.length - 1]).toEqual({ x: 100, y: 0 });
    let last = { x: 0, y: 0 };
    for (const p of points) {
      expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThanOrEqual(12 + 1e-9);
      last = p;
    }
    // Not the old place again, and not a point more than it needs.
    expect(points[0]).not.toEqual({ x: 0, y: 0 });
    expect(points).toHaveLength(9);
  });

  it('follows a slanted move', () => {
    const points = trail({ x: 0, y: 0 }, { x: 30, y: 40 }, 10);
    expect(points).toHaveLength(5);
    expect(points[points.length - 1]).toEqual({ x: 30, y: 40 });
    expect(points[0].x).toBeCloseTo(6);
    expect(points[0].y).toBeCloseTo(8);
  });

  it('refuses a spacing that is not positive', () => {
    expect(() => trail(null, { x: 0, y: 0 }, 0)).toThrow();
  });
});
