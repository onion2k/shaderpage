// The list of live ripples and the rule for when pointer movement starts one. Time and the canvas size are handed
// in, so it runs with no page and no GPU. Without the cap and expiry the shader would be asked for more rings than
// its array holds, and a ripple would never go.

export const MAX_RIPPLES = 8;
/** Seconds a ripple lives at rest: the default of the Lasts setting (settings.ts), which the shader is handed as well. */
export const RIPPLE_LIFE = 2.2;
export const PRESS_STRENGTH = 1;
export const MOVE_STRENGTH = 0.45;
/** CSS pixels the pointer must travel from the last move ripple for another to start. */
export const MOVE_DISTANCE = 90;
/** Seconds after the last move ripple at which another starts even if the pointer has not moved far. */
export const MOVE_INTERVAL = 0.35;

export interface Ripple {
  /** 0..1 of the canvas, from the left. */
  x: number;
  /** 0..1 of the canvas, from the top. */
  y: number;
  /** Seconds, on the clock the caller uses throughout. */
  start: number;
  strength: number;
}

export class RippleInputError extends Error {
  override name = 'RippleInputError';
}

function finite(what: string, value: number): void {
  if (!Number.isFinite(value)) throw new RippleInputError(`${what} must be a finite number, not ${value}`);
}

/** `life` says how many seconds a ripple lives, as the Lasts setting has it now. */
export function createRipples(life: () => number = () => RIPPLE_LIFE) {
  const list: Ripple[] = [];
  let lastMove: { x: number; y: number; at: number } | undefined;

  function add(ripple: Ripple): void {
    list.push(ripple);
    while (list.length > MAX_RIPPLES) list.shift();
  }

  return {
    list: list as readonly Ripple[],

    press(x: number, y: number, now: number): void {
      finite('x', x);
      finite('y', y);
      finite('now', now);
      add({ x, y, start: now, strength: PRESS_STRENGTH });
    },

    move(cssX: number, cssY: number, cssWidth: number, cssHeight: number, now: number): boolean {
      finite('cssX', cssX);
      finite('cssY', cssY);
      finite('cssWidth', cssWidth);
      finite('cssHeight', cssHeight);
      finite('now', now);
      if (cssWidth <= 0 || cssHeight <= 0) throw new RippleInputError('the canvas size must be above zero');
      if (
        lastMove &&
        Math.hypot(cssX - lastMove.x, cssY - lastMove.y) < MOVE_DISTANCE &&
        now - lastMove.at < MOVE_INTERVAL
      ) {
        return false;
      }
      lastMove = { x: cssX, y: cssY, at: now };
      add({ x: cssX / cssWidth, y: cssY / cssHeight, start: now, strength: MOVE_STRENGTH });
      return true;
    },

    /**
     * Removes every ripple that has lived its full life. At exactly the life its ring has faded to nothing. It is
     * written as `start + life` so that a time advanced by exactly the life always reaches it, whatever the rounding.
     */
    expire(now: number): void {
      finite('now', now);
      for (let i = list.length - 1; i >= 0; i--) {
        const ripple = list[i];
        if (now >= ripple.start + life()) list.splice(i, 1);
      }
    },

    clear(): void {
      list.length = 0;
      lastMove = undefined;
    },
  };
}
