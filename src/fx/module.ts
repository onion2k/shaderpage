// What one effect is, as the core is handed it: its facts, its shader text, the GPU kit of its simulation if it has
// one, and a `setup` that makes the effect's own state and returns the hooks the core calls. The core (mount.ts) knows
// no effect by name: everything an effect does that another does not, whether keeping a flake list or tearing a web,
// is behind one of these. Each module's file imports only its own shaders and kit, so a page that wants one effect
// carries one. Types only here: no runtime import, so that this file costs nothing.
import type { SimKit, SimPlan } from '../canvas/sim-gpu';
import type { Clock } from '../clock';
import type { Block } from '../effects/boxes';
import type { EffectInfo } from '../effects/catalog';
import type { SettingValues } from '../effects/settings';
import type { UniformValues } from '../effects/uniforms';

export interface Point {
  x: number;
  y: number;
}

/** What a module is handed once, when the core is made. */
export interface SetupContext {
  clock: Clock;
  /** This effect's settings for the visit, live: the object is changed in place as a setting moves. */
  settings: SettingValues;
}

/** What a hook may read of the frame being made. */
export interface View {
  clock: Clock;
  canvas: HTMLCanvasElement;
  /** The scrolling element the page is in while it is in the canvas. */
  container: HTMLElement;
  /** The page's blocks, in page coordinates. */
  blocks: readonly Block[];
  /** How far the page was scrolled when it was last copied into the texture. */
  textureScroll: Point;
  /** The test API's hold on the light, CSS pixels from the canvas's corner, or null. */
  heldLight: Point | null;
  /** Where the pointer is, in device pixels from the canvas's corner, or null. */
  pointer: Point | null;
  /** Seconds since this effect began to be drawn. */
  since: number;
  /** The most simulation steps this frame may take. */
  limit: number;
}

/** The pointer, as an effect is told of it. */
export interface PointerAt {
  /** CSS pixels from the canvas's corner. */
  view: Point;
  /** CSS pixels from the page's corner (the view plus the scroll). */
  page: Point;
  now: number;
  /** A button or a finger is down. */
  pressed: boolean;
  /** A tap on a touch screen. */
  touch: boolean;
}

/** What a test may hold on an effect: a point (a gust, a pour), a strength (the wind) or nothing. */
export type Hold = Point | number | null;

/** A neon tube as it is drawn, in page coordinates. */
export interface DrawnTube {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  level: number;
  cool: number;
}

/** A web as the test API reports it. */
export interface WebReport {
  kind: 'fan' | 'bridge';
  x: number;
  y: number;
  sx: 1 | -1;
  sy: 1 | -1;
  width: number;
  height: number;
  radius: number;
  torn: boolean;
}

/** Every hook is optional: an effect with nothing of its own to keep returns none. */
export interface EffectHooks {
  /** The effect is being drawn from now: its simulation starts over, from this scroll offset. Called on every module. */
  reset?(scroll: Point): void;
  /** The blocks were measured again. */
  remeasure?(blocks: readonly Block[], container: HTMLElement): void;
  /** Effects were turned off: let go of what was kept for the page. */
  clear?(): void;
  /** What this effect adds to the uniforms. */
  uniforms?(view: View): Pick<UniformValues, 'light' | 'tubes' | 'webs'>;
  /**
   * Something of this effect's own is moving, so frames are wanted though it is not ambient: worked out from the clock
   * on the script side, never read from the GPU, so that a stepped test gets the same frames every run.
   */
  busy?(now: number): boolean;
  /** The simulation's plan for this frame. */
  simulate?(view: View): SimPlan;
  pointerMove?(at: PointerAt): void;
  pointerDown?(at: PointerAt): void;
  pointerUp?(): void;
  pointerLeave?(): void;
  /** For a test: hold this effect's input. */
  hold?(value: Hold): void;
  /** For a test: the neon tubes as drawn now. */
  tubes?(view: View): DrawnTube[];
  /** For a test: the webs and whether each is torn. */
  webs?(now: number): WebReport[];
}

export interface EffectModule {
  info: EffectInfo;
  /** The whole text of the effect's shader module, ready to compile. */
  source(): string;
  /** The effect's simulation on the GPU, for the three that have one. */
  kit?: SimKit;
  setup(context: SetupContext): EffectHooks;
}
