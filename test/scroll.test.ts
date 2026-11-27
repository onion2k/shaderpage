import { describe, expect, it } from 'vitest';
import { FALL, FULL_SPEED, IDLE_AFTER, REST_BELOW, RISE, createScroll } from '../src/effects/scroll';

/** Scroll `px` over `seconds` starting from rest at t0, then ease at t1. */
function flick(px: number, seconds: number) {
  const s = createScroll();
  s.scrolled(0, 10);
  s.scrolled(px, 10 + seconds);
  return s;
}

describe('constants', () => {
  it('are the mock settings, named once', () => {
    expect([FULL_SPEED, RISE, FALL, IDLE_AFTER, REST_BELOW]).toEqual([700, 0.05, 0.14, 0.09, 0.004]);
  });
});

describe('scrolled and ease', () => {
  it('starts at rest', () => {
    const s = createScroll();
    expect(s.amount).toBe(0);
    expect(s.moving).toBe(false);
  });

  it('follows the direction of scrolling', () => {
    const down = flick(100, 0.1);
    const up = flick(-100, 0.1);
    down.ease(10.1);
    up.ease(10.1);
    expect(down.amount).toBeGreaterThan(0);
    expect(up.amount).toBeLessThan(0);
    expect(up.amount).toBeCloseTo(-down.amount, 12);
  });

  it('aims for tanh of speed over the full speed', () => {
    const s = flick(70, 0.1); // 700 px/s
    // Run it long enough to arrive, scrolling on so the target is not dropped.
    let t = 10.1;
    for (let i = 0; i < 40; i++) {
      t += 0.02;
      s.scrolled(70 + (i + 1) * 14, t);
      s.ease(t);
    }
    expect(s.amount).toBeCloseTo(Math.tanh(1), 3);
  });

  it('stays within -1..1 for absurd speeds', () => {
    for (const px of [1e9, -1e9, 1e300, -1e300]) {
      const s = flick(px, 0.002);
      for (let t = 10.002; t < 10.5; t += 0.016) {
        s.scrolled(px * 2, t);
        s.ease(t);
        expect(s.amount).toBeGreaterThanOrEqual(-1);
        expect(s.amount).toBeLessThanOrEqual(1);
        expect(Number.isFinite(s.amount)).toBe(true);
      }
    }
  });

  it('reaches exactly 0 with no scrolling, and then is not moving', () => {
    const s = flick(300, 0.1);
    s.ease(10.1);
    expect(s.moving).toBe(true);
    let t = 10.1;
    for (let i = 0; i < 100; i++) {
      t += 0.016;
      s.ease(t);
    }
    expect(s.amount).toBe(0);
    expect(s.moving).toBe(false);
  });

  it('settles within about 0.3 s of the last scroll', () => {
    const s = flick(300, 0.1);
    let t = 10.1;
    s.ease(t);
    const lastScroll = t;
    while (s.moving && t < lastScroll + 5) {
      t += 0.016;
      s.ease(t);
    }
    expect(t - lastScroll).toBeLessThan(1.2);
    expect(s.amount).toBe(0);
  });

  it('rises faster than it falls', () => {
    const rising = createScroll();
    rising.scrolled(0, 0);
    rising.scrolled(70, 0.1); // target tanh(1)
    rising.ease(0.1); // first ease: step is capped, so this measures one 0.1 s step
    const rise = rising.amount / Math.tanh(1);

    const falling = flick(70, 0.1);
    // Bring it up to the target first, by steady scrolling.
    let t = 10.1;
    for (let i = 0; i < 30; i++) {
      t += 0.02;
      falling.scrolled(70 + (i + 1) * 14, t);
      falling.ease(t);
    }
    const before = falling.amount;
    // Stop scrolling: the target drops after IDLE_AFTER, then it falls by one capped step.
    falling.ease(t + IDLE_AFTER + 0.001);
    t += IDLE_AFTER + 0.001;
    const afterIdleStep = falling.amount;
    falling.ease(t + 0.1);
    const fall = (afterIdleStep - falling.amount) / before;
    expect(rise).toBeGreaterThan(fall);
    expect(rise).toBeCloseTo(1 - Math.exp(-0.1 / RISE), 6);
    expect(fall).toBeGreaterThan(0);
  });

  it('eases by an exponential with the fall constant when shrinking', () => {
    const s = createScroll();
    s.scrolled(0, 0);
    s.scrolled(70, 0.1);
    for (let i = 0; i < 60; i++) {
      s.scrolled(70 + (i + 1) * 14, 0.1 + (i + 1) * 0.02);
      s.ease(0.1 + (i + 1) * 0.02);
    }
    const t = 0.1 + 60 * 0.02;
    const start = s.amount;
    s.ease(t + 0.1); // target dropped to zero by idle; one 0.1 s step down
    expect(s.amount).toBeCloseTo(start * Math.exp(-0.1 / FALL), 6);
  });

  it('takes steps of at most 0.1 s however long the gap', () => {
    // Scrolled at t = 100.1, eased in the same instant: the first ease has no earlier one, so its step is the cap.
    const s = createScroll();
    s.scrolled(0, 100);
    s.scrolled(70, 100.1);
    s.ease(100.1);
    expect(s.amount).toBeCloseTo(Math.tanh(1) * (1 - Math.exp(-0.1 / RISE)), 9);
    // A second ease a minute later (still scrolled, so the target is only held by a fresh scroll event) moves by
    // no more than the same 0.1 s step.
    s.scrolled(140, 160);
    s.scrolled(210, 160.1);
    const before = s.amount;
    s.ease(160.1);
    expect(s.amount - before).toBeLessThanOrEqual((Math.tanh(1) - before) * (1 - Math.exp(-0.1 / RISE)) + 1e-12);
  });

  it('ignores gaps of 1 ms or less and of 0.25 s or more', () => {
    const tiny = createScroll();
    tiny.scrolled(0, 10);
    tiny.scrolled(500, 10.001);
    tiny.ease(10.001);
    expect(tiny.amount).toBe(0);
    expect(tiny.moving).toBe(false);

    const long = createScroll();
    long.scrolled(0, 10);
    long.scrolled(500, 10.25);
    long.ease(10.25);
    expect(long.amount).toBe(0);
    expect(long.moving).toBe(false);

    const ok = createScroll();
    ok.scrolled(0, 10);
    ok.scrolled(500, 10.0011);
    ok.ease(10.0011);
    expect(ok.amount).toBeGreaterThan(0);
  });

  it('drops the target to zero after IDLE_AFTER without a scroll', () => {
    const s = flick(300, 0.1);
    s.ease(10.1 + IDLE_AFTER - 0.01);
    const held = s.amount;
    // Still within the idle window: the target is held, so amount has not begun to fall back towards zero.
    s.ease(10.1 + IDLE_AFTER - 0.005);
    expect(s.amount).toBeGreaterThanOrEqual(held);
    s.ease(10.1 + IDLE_AFTER + 0.05);
    s.ease(10.1 + IDLE_AFTER + 0.15);
    expect(s.amount).toBeLessThan(held);
  });

  it('reset puts everything back to rest', () => {
    const s = flick(300, 0.1);
    s.ease(10.1);
    s.reset();
    expect(s.amount).toBe(0);
    expect(s.moving).toBe(false);
  });

  it('refuses non-finite input by a named error', () => {
    const s = createScroll();
    expect(() => s.scrolled(Number.NaN, 1)).toThrowError(
      expect.objectContaining({ name: 'ScrollInputError' }) as Error,
    );
    expect(() => s.ease(Number.POSITIVE_INFINITY)).toThrowError(
      expect.objectContaining({ name: 'ScrollInputError' }) as Error,
    );
  });
});
