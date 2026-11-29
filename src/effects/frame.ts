// The decision made once a frame: should this frame draw, and should another be asked for. Ripples expire and the
// scroll effect eases here, on the clock handed in. Without this the page would either draw every frame for ever, or
// stop a frame early and leave the last ripple's ring frozen on the screen. An ambient effect (every one but Ripples)
// draws every frame while it is chosen, and a busy one while
// something of its own moves; with effects off nothing runs. No DOM and no GPU.
import type { Clock } from '../clock';
import type { createRipples } from './ripples';
import type { createScroll } from './scroll';

export interface FrameParts {
  ripples: ReturnType<typeof createRipples>;
  scroll: ReturnType<typeof createScroll>;
  clock: Clock;
  /** The effect now drawn asks for a frame every tick, whether or not anything moves. Not by default. */
  ambient?: () => boolean;
  /**
   * The effect now drawn has something of its own moving (Dissolve's loose grains, Ink's wet paper), so it asks for
   * frames until that stops, and then draws nothing at rest as Ripples does. Not by default.
   */
  busy?: () => boolean;
  /** Effects are on. Off, nothing runs: no draw, no further frame, and an owed draw is kept for later. */
  active?: () => boolean;
}

export interface FrameResult {
  /** Draw this frame. True while anything moves, in the frame it stops moving in, and once for each `owe()`. */
  draw: boolean;
  /** Ask for another frame: something is still moving. */
  more: boolean;
}

export function createFrame({
  ripples,
  scroll,
  clock,
  ambient = () => false,
  busy = () => false,
  active = () => true,
}: FrameParts) {
  let owed = false;
  /** The effect was busy at the end of the last tick: the tick that finds it stopped still draws, so that the steps
   * between the last draw and the moment it stopped are taken and shown. */
  let wasBusy = false;
  const moving = () => ripples.list.length > 0 || scroll.moving;

  return {
    /** A draw is owed to the next tick, whatever moves: something changed that the effects do not know of. */
    owe(): void {
      owed = true;
    },

    tick(): FrameResult {
      if (!active()) {
        wasBusy = false;
        return { draw: false, more: false };
      }
      const now = clock.now();
      // Moving at the start of the tick counts too: the frame in which a ripple vanishes must still be drawn.
      const was = moving() || wasBusy;
      ripples.expire(now);
      // Easing at rest would only move the scroll sum's own time stamp, which the next scroll's first step reads.
      if (scroll.moving) scroll.ease(now);
      // An ambient effect moves by itself, so it is always drawn and always asks for the next frame.
      wasBusy = busy();
      const more = moving() || wasBusy || ambient();
      const draw = was || more || owed;
      owed = false;
      return { draw, more };
    },
  };
}
