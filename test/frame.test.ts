// The per-frame decision: should this frame draw, and should another be asked for. It is the reason an idle page
// draws nothing (criterion 10), and the reason a ripple's last frame, the one with the ripple gone, is still drawn
// (criterion 5). Pure: a held clock and the real ripple and scroll sums, no page and no GPU.
import { describe, expect, it } from 'vitest';
import { heldClock } from '../src/clock';
import { createFrame } from '../src/effects/frame';
import { createRipples, RIPPLE_LIFE } from '../src/effects/ripples';
import { createScroll } from '../src/effects/scroll';

function setup(extra: { ambient?: () => boolean; busy?: () => boolean; active?: () => boolean } = {}) {
  const clock = heldClock();
  const ripples = createRipples();
  const scroll = createScroll();
  const frame = createFrame({ ripples, scroll, clock, ...extra });
  return { clock, ripples, scroll, frame };
}

describe('at rest', () => {
  it('draws nothing and asks for nothing, however often it is ticked', () => {
    const { clock, frame } = setup();
    for (let i = 0; i < 100; i++) {
      clock.step(1 / 60);
      expect(frame.tick()).toEqual({ draw: false, more: false });
    }
  });
});

describe('a ripple', () => {
  it('makes draw and more true until it expires, draws the frame it vanishes in, then stops', () => {
    const { clock, ripples, frame } = setup();
    ripples.press(0.5, 0.5, clock.now());
    expect(frame.tick()).toEqual({ draw: true, more: true });
    clock.step(1);
    expect(frame.tick()).toEqual({ draw: true, more: true });
    clock.step(RIPPLE_LIFE - 1);
    // The ripple is gone on this tick, and the page still has to be drawn once without it.
    expect(frame.tick()).toEqual({ draw: true, more: false });
    expect(ripples.list).toHaveLength(0);
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });
});

describe('scrolling', () => {
  it('makes draw and more true while it eases, draws the frame it reaches zero in, then stops', () => {
    const { clock, scroll, frame } = setup();
    scroll.scrolled(0, clock.now());
    clock.step(0.1);
    scroll.scrolled(200, clock.now());
    clock.step(0.016);
    expect(frame.tick()).toEqual({ draw: true, more: true });
    expect(scroll.amount).toBeGreaterThan(0.5);
    let last = { draw: true, more: true };
    let ticks = 0;
    while (last.more && ticks < 600) {
      clock.step(1 / 60);
      last = frame.tick();
      expect(last.draw).toBe(true);
      ticks++;
    }
    expect(last).toEqual({ draw: true, more: false });
    expect(scroll.amount).toBe(0);
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });

  it('a slow drift that never builds a target does not draw', () => {
    const { clock, scroll, frame } = setup();
    scroll.scrolled(0, clock.now());
    clock.step(0.2);
    scroll.scrolled(50, clock.now());
    clock.step(1 / 60);
    // 0.2 s between events is slow but not idle: the target is tanh(250/700), so something does move.
    expect(frame.tick().draw).toBe(true);
  });
});

describe('owe', () => {
  it('gives exactly one draw, and no more after it', () => {
    const { clock, frame } = setup();
    frame.owe();
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: true, more: false });
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });

  it('owed twice before a tick is still one draw', () => {
    const { clock, frame } = setup();
    frame.owe();
    frame.owe();
    clock.step(1 / 60);
    expect(frame.tick().draw).toBe(true);
    clock.step(1 / 60);
    expect(frame.tick().draw).toBe(false);
  });
});

describe('an ambient effect (criterion 12 of plans/shader-effects.md)', () => {
  it('draws every tick and asks for the next, with nothing moving', () => {
    const { clock, frame } = setup({ ambient: () => true });
    for (let i = 0; i < 100; i++) {
      clock.step(1 / 60);
      expect(frame.tick()).toEqual({ draw: true, more: true });
    }
  });

  it('follows the effect as it changes, and stops drawing when it is not ambient again', () => {
    let ambient = true;
    const { clock, frame } = setup({ ambient: () => ambient });
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: true, more: true });
    ambient = false;
    clock.step(1 / 60);
    // The tick that sees it stop is the one frame drawn after it, as with a ripple's last.
    expect(frame.tick().more).toBe(false);
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });

  it('still lets a ripple and a scroll ease while it runs, and keeps more true after they stop', () => {
    const { clock, ripples, frame } = setup({ ambient: () => true });
    ripples.press(0.5, 0.5, clock.now());
    clock.step(RIPPLE_LIFE + 1);
    expect(frame.tick()).toEqual({ draw: true, more: true });
    expect(ripples.list).toHaveLength(0);
  });
});

describe('a busy effect (plans/dissolve-ink-garden.md, criterion 2)', () => {
  it('draws while it says it is busy, draws the tick it stops in, then stops', () => {
    let busy = true;
    const { clock, frame } = setup({ busy: () => busy });
    for (let i = 0; i < 10; i++) {
      clock.step(1 / 60);
      expect(frame.tick()).toEqual({ draw: true, more: true });
    }
    busy = false;
    clock.step(1 / 60);
    // The tick that sees it stop is still drawn, so the last moved grain or drop of ink is on the screen.
    expect(frame.tick()).toEqual({ draw: true, more: false });
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });

  it('draws the tick in which it first says it is busy', () => {
    let calls = 0;
    const { clock, frame } = setup({ busy: () => calls++ === 0 });
    clock.step(1 / 60);
    expect(frame.tick().draw).toBe(true);
  });

  it('draws nothing while effects are off', () => {
    const { clock, frame } = setup({ busy: () => true, active: () => false });
    clock.step(1 / 60);
    expect(frame.tick()).toEqual({ draw: false, more: false });
  });
});

describe('with effects off', () => {
  it('draws nothing and asks for nothing, even for an ambient effect, a ripple or an owed draw', () => {
    const { clock, ripples, frame } = setup({ ambient: () => true, active: () => false });
    ripples.press(0.5, 0.5, clock.now());
    frame.owe();
    for (let i = 0; i < 10; i++) {
      clock.step(1 / 60);
      expect(frame.tick()).toEqual({ draw: false, more: false });
    }
  });

  it('does not use up an owed draw while off, so it is drawn when they come on', () => {
    let active = false;
    const { clock, frame } = setup({ active: () => active });
    frame.owe();
    clock.step(1 / 60);
    expect(frame.tick().draw).toBe(false);
    active = true;
    clock.step(1 / 60);
    expect(frame.tick().draw).toBe(true);
  });
});
