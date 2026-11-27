import { describe, expect, it } from 'vitest';
import { heldClock, realClock } from '../src/clock';

describe('heldClock', () => {
  it('starts where it is told and defaults to 0', () => {
    expect(heldClock().now()).toBe(0);
    expect(heldClock(12.5).now()).toBe(12.5);
  });

  it('moves only by step', () => {
    const clock = heldClock(1);
    expect(clock.now()).toBe(1);
    expect(clock.now()).toBe(1);
    clock.step(0.25);
    clock.step(0.5);
    expect(clock.now()).toBe(1.75);
    clock.step(0);
    expect(clock.now()).toBe(1.75);
  });

  it.each([-0.001, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('refuses the step %s', (bad) => {
    const clock = heldClock(3);
    expect(() => clock.step(bad)).toThrow();
    expect(clock.now()).toBe(3);
  });

  it('refuses a start that is not a number', () => {
    expect(() => heldClock(Number.NaN)).toThrow();
  });
});

describe('realClock', () => {
  it('reads seconds and never goes backwards', () => {
    const clock = realClock();
    const a = clock.now();
    const b = clock.now();
    expect(Number.isFinite(a)).toBe(true);
    expect(b).toBeGreaterThanOrEqual(a);
  });
});
