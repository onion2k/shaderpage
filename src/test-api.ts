// `window.site`, present only with `?test` in the address: the page's clock is held from the start, no animation
// loop runs, and a test moves time by `step`, reads what happened in `state`, and turns the effects on and off or
// loses the GPU device through the same functions the page itself uses. With `?test=live` the clock and the loop are
// the real ones and `step` is not offered. Without `?test` none of it exists and time is real. This is why a picture
// taken here is the same every run.
import type { heldClock } from './clock';
import type { Block } from './effects/boxes';
import type { EffectId } from './effects/catalog';
import type { SettingValues } from './effects/settings';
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
  /** The effect now drawn while wrapped, else the one chosen. */
  effect: EffectId;
  /** Effects whose pipeline would not build, with why. */
  failed: Partial<Record<EffectId, string>>;
  /** How many blocks were measured. */
  blocks: number;
  /** The clock's seconds. */
  time: number;
  /** Each effect's settings for the visit, by effect. */
  settings: Record<EffectId, SettingValues>;
  /** Every web, in page coordinates, and whether it is torn and not yet whole again. */
  webs: {
    kind: 'fan' | 'bridge';
    x: number;
    y: number;
    sx: 1 | -1;
    sy: 1 | -1;
    width: number;
    height: number;
    radius: number;
    torn: boolean;
  }[];
}

/** What `light` hands back: whether the light is held, and the neon tubes in view as they are drawn, in view coordinates. */
export interface LightHold {
  held: boolean;
  tubes: { x1: number; y1: number; x2: number; y2: number; level: number; cool: number }[];
}

/** What main.ts hands over: the held clock, the frame decision, a draw, and the page's own on and off. */
export interface SiteHooks {
  clock: ReturnType<typeof heldClock> | undefined;
  frame(): FrameResult;
  render(): void;
  state(): SiteState;
  effects(on: boolean): Promise<void>;
  effect(id: EffectId): Promise<void>;
  settings(id: EffectId, values: SettingValues): SettingValues;
  blocks(): Block[];
  light(point: { x: number; y: number } | null): LightHold;
  halo(points: [number, number][], which?: 'all' | 'text'): Promise<number[] | null>;
  gust(point: { x: number; y: number } | null): void;
  wind(strength: number | null): void;
  pour(point: { x: number; y: number } | null): void;
  scatter(on: boolean): void;
  pointer(kind: 'move' | 'down' | 'up' | 'leave', point: { x: number; y: number }, pressed: boolean): void;
  read(request: unknown): Promise<unknown>;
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
    /** Chooses an effect as the menu does, and resolves once it is the one drawn (or has failed to build). */
    effect: (id: EffectId) => hooks.effect(id),
    /** Sets some of an effect's settings through the function the sliders call (values are held to their range), and returns that effect's values. */
    settings: (id: EffectId, values: SettingValues) => hooks.settings(id, values),
    /** The blocks as last measured, in page coordinates. */
    blocks: () => hooks.blocks(),
    /**
     * Holds the godray light at a point, CSS pixels from the canvas's corner, and every neon tube at its brightest,
     * for a test of the brightest the page gets. With no point it lets go. Returns the neon tubes in view as drawn.
     */
    light: (x?: number, y?: number) => hooks.light(x === undefined || y === undefined ? null : { x, y }),
    /** The distance field's value at each point, CSS px to the nearest solid pixel (up to 48), points in CSS px from the canvas's corner; null where none is made. */
    halo: (points: [number, number][], which?: 'all' | 'text') => hooks.halo(points, which),
    /** Holds a gust of smoke at a point (CSS pixels from the canvas's corner), blown every step; with no point it lets go. */
    gust: (x?: number, y?: number) => hooks.gust(x === undefined || y === undefined ? null : { x, y }),
    /** Holds a gust of wind on the snow at this strength (CSS px a second, signed: negative blows left), full and over the whole view, whatever the timeline says; with no strength it lets go. */
    wind: (strength?: number) => hooks.wind(strength === undefined ? null : strength),
    /** The smoke's density over a box (CSS pixels of the view), read back from the GPU: `{ sum, max, cells, mean }`. */
    /** Holds the pointer's pour at a point (CSS pixels from the canvas's corner), as if the button were held there; with no point it lets go. */
    pour: (x?: number, y?: number) => hooks.pour(x === undefined || y === undefined ? null : { x, y }),
    /** The water pool counted on the GPU, and the particles in each rectangle of the view (CSS pixels): see `Census`. */
    water: (rects: { x: number; y: number; width: number; height: number }[]) => hooks.read({ rects }),
    /** The snow read back from the GPU: for each rectangle of the view (CSS pixels) the flakes settled in it (still for 0.5 s), and the flakes in all. */
    snow: (rects: { x: number; y: number; width: number; height: number }[]) => hooks.read({ rects }),
    smoke: (box: { x: number; y: number; width: number; height: number }) => hooks.read({ box }),
    /** Dissolve's grains read back from the GPU and counted: `{ content, home, loose, resting, returning, most, inSolid, supported }`. Null where Dissolve is not drawn. */
    grains: () => hooks.read({ grains: true }),
    /** Holds Dissolve's grains loose, never sent home, or lets go (and they go home as the rule says). */
    scatter: (on: boolean) => hooks.scatter(on),
    /** The ink over a box of the view (CSS pixels), read back from the GPU: `{ sum, max, cells, mean, inSolid, wet }`. Null where Ink bleed is not drawn. */
    ink: (box: { x: number; y: number; width: number; height: number }) => hooks.read({ ink: box }),
    /** The garden's growth in each rectangle of the page (CSS pixels of the page, not the view), 0..1: `{ cols, rows, rects: [{ max, mean }] }`. Null where Garden is not drawn. */
    garden: (rects: { x: number; y: number; width: number; height: number }[]) => hooks.read({ garden: rects }),
    /**
     * A pointer's path, fed to the effects' pointer hooks at stepped times: the points (CSS pixels from the canvas's
     * corner, `down` where a button is held) are spread evenly over `seconds`, stepping the clock between them, so a
     * sweep and the picture after it are the same every run. A run of `down` points is one press. The pointer is left
     * at the last point; `leave()` takes it away.
     */
    sweep(points: { x: number; y: number; down?: boolean }[], seconds = 0): void {
      const gap = points.length > 1 ? seconds / (points.length - 1) : 0;
      let down = false;
      for (const [i, p] of points.entries()) {
        if (i > 0 && gap > 0) api.step(gap);
        const want = p.down === true;
        const at = { x: p.x, y: p.y };
        if (want && !down) hooks.pointer('down', at, true);
        else hooks.pointer('move', at, want);
        if (!want && down) hooks.pointer('up', at, false);
        down = want;
      }
      const last = points.at(-1);
      if (down && last) hooks.pointer('up', { x: last.x, y: last.y }, false);
      api.step(0);
    },
    /** Takes the pointer out of the view, as leaving the window does. */
    leave: () => hooks.pointer('leave', { x: 0, y: 0 }, false),
    loseDevice: () => hooks.loseDevice(),
    /** Milliseconds of script in the paint handler and in the loop's tick, the last `TIMINGS_KEPT` of them. */
    timings: () => hooks.timings(),
  };
  Object.assign(window, { site: api });
}
