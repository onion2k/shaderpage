// Scroll speed turned into a distortion amount, and its easing back to nothing. Time is handed in. Every constant
// is a guess still being tuned, so each is exported and said here once; nothing else in the project repeats them.

/** CSS px per second at which the amount reaches about 0.76 (tanh 1); it never passes 1. */
export const FULL_SPEED = 700;
/** Time constant, seconds, when the amount is growing in size: quick, so a flick shows at once. */
export const RISE = 0.05;
/** Time constant, seconds, when it is shrinking: slower, so a wheel's separate notches read as one movement. */
export const FALL = 0.14;
/** Seconds without a scroll event after which the target is zero. */
export const IDLE_AFTER = 0.09;
/** Below this, with a target of zero, the amount snaps to exactly zero so the page can stop being redrawn. */
export const REST_BELOW = 0.004;

const MIN_GAP = 0.001;
const MAX_GAP = 0.25;
const MAX_STEP = 0.1;

export class ScrollInputError extends Error {
  override name = 'ScrollInputError';
}

function finite(what: string, value: number): void {
  if (!Number.isFinite(value)) throw new ScrollInputError(`${what} must be a finite number, not ${value}`);
}

export function createScroll() {
  let amount = 0;
  let target = 0;
  let lastTop = 0;
  let lastScrolled = -Infinity;
  let lastEased = -Infinity;

  return {
    get amount(): number {
      return amount;
    },
    get moving(): boolean {
      return amount !== 0 || target !== 0;
    },

    scrolled(top: number, now: number): void {
      finite('top', top);
      finite('now', now);
      const gap = now - lastScrolled;
      if (gap > MIN_GAP && gap < MAX_GAP) target = Math.tanh((top - lastTop) / gap / FULL_SPEED);
      lastTop = top;
      lastScrolled = now;
    },

    /** Moves the amount towards its target as of `now`, and returns it. */
    ease(now: number): number {
      finite('now', now);
      if (now - lastScrolled > IDLE_AFTER) target = 0;
      const step = Math.max(0, Math.min(MAX_STEP, now - lastEased));
      lastEased = now;
      const tau = Math.abs(target) > Math.abs(amount) ? RISE : FALL;
      amount += (target - amount) * (1 - Math.exp(-step / tau));
      amount = Math.max(-1, Math.min(1, amount));
      if (target === 0 && Math.abs(amount) < REST_BELOW) amount = 0;
      return amount;
    },

    reset(): void {
      amount = 0;
      target = 0;
      lastTop = 0;
      lastScrolled = -Infinity;
      lastEased = -Infinity;
    },
  };
}
