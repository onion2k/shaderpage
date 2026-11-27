// Where time comes from. Logic is handed a clock, never the wall, so a test can hold time still and move it by
// exactly the step it wants; without this a ripple's age could only be tested by waiting.

export interface Clock {
  /** Seconds since some fixed start. Only differences between readings mean anything. */
  now(): number;
}

/** The real one, from the page's own timer. */
export function realClock(): Clock {
  return { now: () => performance.now() / 1000 };
}

/** A clock that moves only when stepped, for tests and for the page's test mode. */
export function heldClock(start = 0): Clock & { step(seconds: number): void } {
  if (!Number.isFinite(start)) throw new Error(`a held clock cannot start at ${start}`);
  let time = start;
  return {
    now: () => time,
    step(seconds: number) {
      if (!Number.isFinite(seconds) || seconds < 0) throw new Error(`a clock cannot step by ${seconds} seconds`);
      time += seconds;
    },
  };
}
