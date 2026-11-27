// `window.site`, present only with `?test` in the address: the page's clock is held from the start, no animation
// loop runs, and a test moves time by `step`, reads what happened in `state`, and turns the effects on and off or
// loses the GPU device through the same functions the page itself uses. With `?test=live` the clock and the loop are
// the real ones and `step` is not offered. Without `?test` none of it exists and time is real. This is why a picture
// taken here is the same every run.
import type { heldClock } from './clock';
import type { FrameResult } from './effects/frame';
import type { Work } from './timings';

export interface SiteState {
  wrapped: boolean;
  /** Why the effects are unavailable, or null. */
  reason: string | null;
  /** Times the page was copied into the texture. */
  uploads: number;
  /** Times the shader drew. */
  frames: number;
  ripples: number;
  scroll: number;
  /** The canvas grid in device pixels while wrapped, else [0, 0]. */
  grid: [number, number];
  sizedBy: 'device-pixel box' | 'pixel ratio' | null;
}

/** What main.ts hands over: the held clock, the frame decision, a draw, and the page's own on and off. */
export interface SiteHooks {
  clock: ReturnType<typeof heldClock> | undefined;
  frame(): FrameResult;
  render(): void;
  state(): SiteState;
  effects(on: boolean): Promise<void>;
  loseDevice(): void;
  timings(): Work[];
}

/**
 * A real frame is never longer than the scroll sum's own limit on one easing step (0.1 s), so a long step is made as
 * a run of frames no longer than that, and settles the scroll effect as the same time passing would. Without this
 * `step(1)` would ease for a tenth of a second and leave the page mid-scroll.
 */
const LONGEST_FRAME = 0.1;

export function installTestApi(hooks: SiteHooks): void {
  const { clock } = hooks;
  const api = {
    /** Moves the clock and runs the frame decision, drawing once if any frame of it says to. Returns whether it drew. */
    step(seconds: number): boolean {
      if (!clock)
        throw new Error('step needs the held clock: this page was opened with ?test=live and runs in real time');
      let left = seconds;
      let draw = false;
      do {
        const piece = Math.min(left, LONGEST_FRAME);
        clock.step(piece);
        left -= piece;
        if (hooks.frame().draw) draw = true;
      } while (left > 0);
      if (draw) hooks.render();
      return draw;
    },
    state: () => hooks.state(),
    effects: (on: boolean) => hooks.effects(on),
    loseDevice: () => hooks.loseDevice(),
    /** Milliseconds of script in the paint handler and in the loop's tick, the last `TIMINGS_KEPT` of them. */
    timings: () => hooks.timings(),
  };
  Object.assign(window, { site: api });
}
