// The generic effect core: everything that moves a page into the canvas and draws it through an effect, and nothing
// that is only the brochure's. It decides, once, whether this browser can draw the page through a shader; where it can,
// it moves the page into the canvas, feeds the pointer and the scroll to the effect sums, and uploads and draws when the
// browser says the page changed. Where it cannot, or where the GPU later fails, the page is put back as plain HTML
// and `onState` says why. What differs by page is handed in as options (the root, how its blocks are measured, how its
// colours are read, the clock), and what differs by effect is behind the modules it is given: it knows none by name.
// Without it split from the brochure's file, a second page could not carry an effect without carrying the brochure.
import { distanceOf } from '../canvas/field';
import { createRenderer, type Renderer } from '../canvas/renderer';
import { gridSize } from '../canvas/sizing';
import { probe, support } from '../canvas/support';
import { createPins, type Pins } from '../canvas/pins';
import { carryBodyBox, setCarriers, setMasked, unwrap, wrap, type Wrapped } from '../canvas/wrap';
import type { Clock } from '../clock';
import { uniformBoxes, type Block } from '../effects/boxes';
import { DEFAULT_EFFECT, EFFECTS, effectInfo, type EffectId } from '../effects/catalog';
import type { Colour } from '../effects/colour';
import { createFrame, type FrameResult } from '../effects/frame';
import { onSettingChange, startsOn } from '../effects/preference';
import { createRipples } from '../effects/ripples';
import { createScroll } from '../effects/scroll';
import {
  clampSetting,
  defaultsFor,
  findSetting,
  paramsFor,
  PARAM_FLOATS,
  SETTINGS,
  type SettingValues,
} from '../effects/settings';
import type { Tints } from '../effects/tints';
import { groundRects } from '../effects/ground-map';
import { packUniforms, UNIFORM_FLOATS } from '../effects/uniforms';
import { createTimings, type Work } from '../timings';
import type { Band } from './bands';
import { plainGroundLine, type GroundReading } from './ground';
import type { EffectHooks, EffectModule, Hold, Point, PointerAt, View } from './module';

export type { Tints };

/** What the control is to show: where the page stands and what the visitor and the system want. */
export interface ControlState {
  /** Effects are wanted on: the state a control shows, which the page catches up with. */
  wanted: boolean;
  /** Why effects are unavailable, or null. */
  reason: string | null;
  /** The effect chosen, which the page catches up with. */
  effect: EffectId;
  /** Effects whose pipeline would not build, with why. */
  failed: ReadonlyMap<EffectId, string>;
}

export interface MountOptions {
  /** The node that moves into the canvas, wrapped in place. `document.body` is the default root: it cannot itself go
   * inside a canvas in `body`, so its children (but for running scripts) are moved into a new element instead. */
  root: HTMLElement;
  /** The effects this page can draw: the core imports none. */
  modules: readonly EffectModule[];
  /** The page's blocks as rectangles in page coordinates, read from the scrolling element while the page is in it. */
  measure(container: HTMLElement): Block[];
  /** The ground, read just before the page is wrapped (while the root still stands where the page put it). A value that
   * cannot be read throws, which stops effects. `blocked` is why the effects that paint their own ground (the masked
   * ones) cannot run on this page, or null: they are then refused, with that reason, and the rest run. */
  ground(): GroundReading;
  /**
   * The elements that paint the ground the page shows, found again on a page that has changed (the generic path: a walk
   * down from the root). Given the colours the carriers were read with. A page with none, as the brochure, has no reader.
   */
  carriers?(root: HTMLElement, colours: readonly string[]): readonly HTMLElement[];
  /**
   * The bands of colour the last `measure` found (the generic path: full-width blocks of plain colour, each ground in its
   * own colour), in document order. A page with none, as the brochure, has no reader.
   */
  bands?(): readonly Band[];
  /** Each effect's colours, read when the page is wrapped. */
  tints(): Tints;
  clock: Clock;
  /** The clock is held and stepped by a test: the loop does not run, and a frame takes every simulation step it is owed. */
  stepped?: boolean;
  /** Told whenever the control's words, or the menu's effect, may have changed. */
  onState(state: ControlState): void;
  /** The effect every page starts with. Ripples where none is said; it must be among the modules. */
  first?: EffectId;
  /** Shader text by effect, in place of the real files: for a test to make one fail. */
  sources?: Partial<Record<EffectId, string>>;
}

export interface MountState {
  wrapped: boolean;
  reason: string | null;
  uploads: number;
  frames: number;
  ripples: number;
  scroll: number;
  grid: [number, number];
  sizedBy: 'device-pixel box' | 'pixel ratio' | null;
  effect: EffectId;
  failed: Partial<Record<EffectId, string>>;
  blocks: number;
  time: number;
}

export interface Mount {
  /** Decides support, follows the system's reduced-motion setting, and makes the first request. Call once. */
  start(): Promise<void>;
  /** The visitor's own press: from here on the system's reduced-motion setting no longer moves the state. */
  on(): Promise<void>;
  off(): Promise<void>;
  toggle(): Promise<void>;
  /** Asks for effects on or off and resolves when the page stands as asked. It is not the visitor's choice. */
  request(on: boolean, first?: boolean): Promise<void>;
  /** The menu's pick: the effect to draw. Where effects are off this turns them on, as the visitor's own act. */
  choose(id: EffectId): Promise<void>;
  /** Keeps one setting's value (held to its range), whether effects are on or off, and returns what was kept. */
  setSetting(id: EffectId, name: string, value: number): number;
  /** The values kept for an effect: the object itself, which changes as settings move. */
  settings(id: EffectId): SettingValues;
  state(): MountState;
  /** The hooks of an effect's module, for the page's test API; none for an effect not in the registry. */
  hooks(id: EffectId): EffectHooks | undefined;
  /** Holds the light at a point (CSS pixels from the canvas's corner), or lets go. Returns the view the hooks read. */
  holdLight(point: Point | null): View | null;
  /** Holds one effect's input, for a test. */
  hold(id: EffectId, value: Hold): void;
  /** The view a hook is handed now, or null where the page is not in the canvas. */
  view(): View | null;
  blocks(): Block[];
  /** One frame's decision, for the test API's stepping. */
  frame(): FrameResult;
  /** One draw, if the page is in the canvas. */
  render(): void;
  /** The distance field at points of the view (CSS pixels from the canvas's corner); null where none is made. */
  halo(points: [number, number][], which?: 'all' | 'text'): Promise<number[] | null>;
  /** The ground texture as last drawn, 8-bit RGBA by pixel in rows of `width`; null where none is made. For tests. */
  readGround(): Promise<{ width: number; height: number; data: Uint8Array } | null>;
  /** What a test asks of the simulation, read back from the GPU. */
  read(request: unknown): Promise<unknown>;
  loseDevice(): void;
  timings(): Work[];
  /** Puts the page back and lets go of every listener. */
  destroy(): void;
}

/** Everything made when the page moves into the canvas, so that taking it out again has one list to empty. */
interface Session {
  wrapped: Wrapped;
  renderer: Renderer;
  abort: AbortController;
  observer: ResizeObserver;
  /** Watches the root for changes that move its blocks (see `open`). */
  mutations: MutationObserver;
  /** The `position: fixed` elements held in place against the scroll. */
  pins: Pins;
  /** The frame asked for to measure again after one, or 0. */
  remeasuring: number;
  /** The page's blocks in page coordinates, measured on wrap, on resize and when a `<details>` toggles. */
  blocks: Block[];
  /** The page's bands of colour, read after each measure and marked with the carriers (drawing them is a later part). */
  bands: readonly Band[];
  /** The ground colour, read when the page was wrapped. */
  ground: Colour;
  /** What the carriers were read with, to know a new element that carries the same. */
  carrierColours: readonly string[];
  tints: Tints;
}

function sameBlocks(a: readonly Block[], b: readonly Block[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i];
      return p.kind === q.kind && p.x === q.x && p.y === q.y && p.width === q.width && p.height === q.height;
    })
  );
}

export function mount(options: MountOptions): Mount {
  const { root, modules, clock } = options;
  const first = options.first ?? DEFAULT_EFFECT;
  const held = options.stepped === true;
  const ids = modules.map((m) => m.info.id);
  /** Each effect's settings for the visit: the defaults until the visitor moves one. Nothing is saved. Ripples' own
   * are read by the core, whether or not its module was handed in. */
  const settings = Object.fromEntries(EFFECTS.map((e) => [e.id, defaultsFor(e.id)])) as Record<EffectId, SettingValues>;
  const shaderParams = new Float32Array(PARAM_FLOATS);
  const ripples = createRipples(() => clampSetting('ripples', 'life', settings.ripples.life));
  const scroll = createScroll();
  const hooks = new Map<EffectId, EffectHooks>(
    modules.map((m) => [m.info.id, m.setup({ clock, settings: settings[m.info.id] })]),
  );
  const hooksList = [...hooks.values()];
  // The effect the visitor has chosen, which the page catches up with as `wanted` and `session` are.
  let effect: EffectId = first;
  const failed = new Map<EffectId, string>();
  const frame = createFrame({
    ripples,
    scroll,
    clock,
    ambient: () => (session ? effectInfo(session.renderer.effect).ambient : false),
    busy: () => busyNow(),
    active: () => session !== undefined,
  });
  /** The effect drawn has something of its own moving (its `busy` hook). */
  function busyNow(): boolean {
    return session ? (hooks.get(session.renderer.effect)?.busy?.(clock.now()) ?? false) : false;
  }
  const uniforms = new Float32Array(UNIFORM_FLOATS);
  const timings = createTimings();

  let session: Session | undefined;
  let reason: string | null = null;
  let uploads = 0;
  let frames = 0;
  let sizedBy: MountState['sizedBy'] = null;
  let raf = 0;
  /** Where the pointer is, in device pixels from the canvas's corner, or null. */
  let pointer: Point | null = null;
  /** The effect last drawn, and the time it began, for the effects that start from their choosing. */
  let drawnEffect: EffectId = first;
  let drawnSince = 0;
  /** The test API's hold on the light, in CSS pixels from the canvas's corner, or null. */
  let heldLight: Point | null = null;
  /** How far the page was scrolled when it was last copied into the texture: the simulations move by this, so that the
   * content they lie on and the cells they hold never disagree by a frame. */
  let textureScroll = { x: 0, y: 0 };
  /** The most simulation steps one real frame takes; a held clock takes them all, so that a stepped test is exact. */
  const LIVE_STEPS = 4;

  // What the visitor and the system want, which the page catches up with: `wanted` is the state the control shows,
  // and `session` is what stands. `chosen` is set by the visitor's own press, and from then on the system's
  // reduced-motion setting no longer moves `wanted`.
  let wanted = false;
  let chosen = false;
  let draining: Promise<void> | undefined;
  let reduced: MediaQueryList | undefined;
  let onReduced: (() => void) | undefined;

  function notify(): void {
    options.onState({ wanted, reason, effect, failed });
  }
  function showUnavailable(why: string): void {
    reason = why;
    notify();
  }

  function viewOf(current: Session): View {
    const { canvas, container } = current.wrapped;
    return {
      clock,
      canvas,
      container,
      blocks: current.blocks,
      textureScroll,
      heldLight,
      pointer,
      since: clock.now() - drawnSince,
      limit: held ? 1_000_000 : LIVE_STEPS,
    };
  }

  function pack(current: Session): void {
    const { canvas, container } = current.wrapped;
    const effectNow = current.renderer.effect;
    if (effectNow !== drawnEffect) {
      drawnEffect = effectNow;
      drawnSince = clock.now();
      // A simulation starts over from nothing, at this scroll, each time its effect is chosen.
      for (const h of hooksList) h.reset?.(textureScroll);
    }
    const colours = current.tints[effectNow];
    const own = hooks.get(effectNow)?.uniforms?.(viewOf(current));
    packUniforms(uniforms, {
      width: canvas.width,
      height: canvas.height,
      time: clock.now(),
      scale: canvas.width / Math.max(1, canvas.clientWidth),
      scroll: scroll.amount,
      ripples: ripples.list,
      pointer,
      frame: frames,
      page: { x: container.scrollLeft, y: container.scrollTop },
      ground: current.ground,
      tint: colours?.tint,
      tint2: colours?.tint2,
      tintLight: colours?.tintLight,
      tint2Light: colours?.tint2Light,
      light: own?.light,
      boxes: uniformBoxes(current.blocks, container.scrollTop),
      params: paramsFor(effectNow, settings[effectNow], shaderParams),
      tubes: own?.tubes ?? [],
      webs: own?.webs ?? [],
    });
  }

  /** The steps of the simulation of the effect drawn, for the time that has passed and the page's move. */
  function simulate(current: Session): void {
    const plan = hooks.get(current.renderer.effect)?.simulate?.(viewOf(current));
    if (plan) current.renderer.simulate(plan);
  }

  /** The counts, which make the simulation again where they change: handed to the renderer, which applies them at the next upload. */
  function applyAmounts(renderer: Renderer): void {
    for (const id of ids) {
      const count = SETTINGS[id].find((s) => s.rebuild);
      if (count) renderer.setAmount(id, settings[id][count.name]);
    }
  }

  function setSetting(id: EffectId, name: string, value: number): number {
    const s = findSetting(id, name);
    if (!s) throw new Error(`${id} has no setting named ${name}`);
    const kept = clampSetting(id, name, value);
    settings[id][name] = kept;
    // A count is handed to the renderer, which makes the simulation again at the next upload; a paint is asked for so
    // that what the new value draws is drawn even by an effect that is not ambient.
    if (s.rebuild && session) applyAmounts(session.renderer);
    session?.wrapped.canvas.requestPaint();
    return kept;
  }

  function render(current: Session): void {
    pack(current);
    simulate(current);
    if (current.renderer.draw(uniforms)) frames++;
  }

  // Real time only: an animation-frame loop that runs while something moves and not a frame longer. In test mode
  // nothing runs by itself and the test steps the clock.
  function schedule(): void {
    if (held || raf !== 0) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!session) return;
      const began = performance.now();
      const result = frame.tick();
      if (result.draw) render(session);
      timings.record('tick', began, performance.now() - began);
      if (result.more) schedule();
    });
  }

  let syncing: Promise<void> | undefined;
  /**
   * Carries the page to the effect chosen, one build at a time: the one before keeps drawing while the next is
   * built, a build that fails is given up with its reason (and the effect before it stays), and a choice that
   * changes while one is in flight is followed. The texture is painted with or without its ground by effect, so the
   * class is changed and a paint asked for, and the renderer changes effect when that paint is uploaded.
   */
  function syncEffect(): Promise<void> {
    syncing ??= (async () => {
      for (;;) {
        const current = session;
        if (!current || current.renderer.effect === effect) return;
        const target = effect;
        const why = await current.renderer.prepare(target);
        if (session !== current) return;
        if (why !== null) {
          failed.set(target, why);
          if (effect === target) effect = current.renderer.effect;
          notify();
          continue;
        }
        if (effect !== target) continue;
        setMasked(effectInfo(target).masked);
        const switched = current.renderer.use(target);
        current.wrapped.canvas.requestPaint();
        await switched;
        if (session !== current) return;
        schedule();
      }
    })().finally(() => {
      syncing = undefined;
      if (session && session.renderer.effect !== effect) void syncEffect();
    });
    return syncing;
  }

  async function choose(id: EffectId): Promise<void> {
    if (reason !== null || failed.has(id)) return;
    effect = id;
    notify();
    if (!wanted) {
      // The visitor's own press, which the system's reduced-motion setting then no longer overrules.
      chosen = true;
      await request(true);
    }
    // A wrap already in flight is waited for, so that what resolves is the effect drawn.
    await draining;
    await syncEffect();
  }

  function liveSession(): Session | undefined {
    return session;
  }

  function teardown(): void {
    const current = session;
    if (!current) return;
    session = undefined;
    current.abort.abort();
    current.observer.disconnect();
    current.mutations.disconnect();
    current.pins.destroy();
    if (current.remeasuring !== 0) cancelAnimationFrame(current.remeasuring);
    if (raf !== 0) cancelAnimationFrame(raf);
    raf = 0;
    unwrap(current.wrapped);
    current.renderer.destroy();
    ripples.clear();
    scroll.reset();
    for (const h of hooksList) h.clear?.();
    heldLight = null;
  }

  function fail(why: string): void {
    teardown();
    showUnavailable(why);
  }

  function open(wrapped: Wrapped, renderer: Renderer, reading: GroundReading): Session {
    const { canvas, container } = wrapped;
    const abort = new AbortController();
    const { signal } = abort;
    const current: Session = {
      wrapped,
      renderer,
      abort,
      observer: new ResizeObserver(onResize),
      mutations: new MutationObserver(onMutation),
      pins: createPins(container, wrapped.site),
      remeasuring: 0,
      blocks: [],
      bands: [],
      ground: reading.colour,
      carrierColours: reading.carrierColours ?? [],
      tints: options.tints(),
    };
    session = current;
    applyAmounts(renderer);
    // The elements marked as ground are the carriers (found again first, so that the measure sees them as the canvas
    // does, and a page that replaces its `main` has the new one marked) and the bands the measure then finds (marked
    // after it, since they come out of it; a band marked now is read by its kept colour on the next measure). Each
    // call marks exactly its set and says whether the marks changed. A mark is an attribute the observer below does not
    // watch (it takes `class` and `style` only), so marking starts no measure.
    const hasGround = options.carriers !== undefined || options.bands !== undefined;
    const mark = (carriers: readonly HTMLElement[], bands: readonly Band[]): boolean =>
      hasGround && setCarriers(wrapped, [...carriers, ...bands.map((b) => b.el)]);
    let carrierEls: readonly HTMLElement[] = [];
    const remeasure = (): boolean => {
      carrierEls = options.carriers?.(wrapped.site, current.carrierColours) ?? [];
      const before = mark(carrierEls, current.bands);
      current.blocks = options.measure(container);
      current.bands = options.bands?.() ?? [];
      const after = mark(carrierEls, current.bands);
      for (const h of hooksList) h.remeasure?.(current.blocks, container);
      return before || after;
    };
    remeasure();

    // A page that changes under the effect (a class turned on, a node added, a style set) has moved its blocks. The
    // root is watched, and the blocks are read again at most once an animation frame, and only while effects are on
    // (this is closed with the session). Nothing the wrap or the effects do is seen: the canvas, its container, `html`
    // and the style are outside the root, and the root's own attributes are not set by them. Reading changes nothing,
    // so a measure cannot start another.
    function onMutation(records: MutationRecord[]): void {
      current.pins.rescan(records);
      if (current.remeasuring !== 0) return;
      current.remeasuring = requestAnimationFrame(() => {
        current.remeasuring = 0;
        if (session !== current) return;
        const before = current.blocks;
        const marked = remeasure();
        // Painted again only where the blocks moved or the ground's carriers did: a change that moved none has nothing new to draw.
        if (marked || !sameBlocks(before, current.blocks)) canvas.requestPaint();
      });
    }

    function onResize(entries: ResizeObserverEntry[]): void {
      const entry = entries[entries.length - 1];
      const boxes = entry.devicePixelContentBoxSize as readonly ResizeObserverSize[] | undefined;
      const grid = gridSize({
        cssWidth: entry.contentRect.width,
        cssHeight: entry.contentRect.height,
        devicePixelRatio: window.devicePixelRatio,
        deviceBox: boxes?.[0] ? { inline: boxes[0].inlineSize, block: boxes[0].blockSize } : undefined,
        maxSide: renderer.maxSide,
      });
      sizedBy = grid.by;
      // A media query may have changed the box the default root carries from `body`.
      if (wrapped.taken) carryBodyBox(wrapped.site);
      // Setting a canvas's size clears it, so a paint is asked for at once to fill it again.
      if (canvas.width !== grid.width || canvas.height !== grid.height) {
        canvas.width = grid.width;
        canvas.height = grid.height;
      }
      remeasure();
      canvas.requestPaint();
    }

    // The pointer as every effect is told of it: in the view, in the page, and when.
    const pointerAt = (event: PointerEvent): PointerAt => {
      const r = canvas.getBoundingClientRect();
      const view = { x: event.clientX - r.left, y: event.clientY - r.top };
      return {
        view,
        page: { x: view.x + container.scrollLeft, y: view.y + container.scrollTop },
        now: clock.now(),
        pressed: event.buttons !== 0,
        touch: event.pointerType === 'touch',
      };
    };

    // The browser says the page changed: hover, typing, scrolling, layout. Nothing here may change the page, or it
    // would be painted again next frame, for ever.
    canvas.addEventListener(
      'paint',
      () => {
        const began = performance.now();
        try {
          pack(current);
          const page = { x: container.scrollLeft, y: container.scrollTop };
          const view = { width: canvas.clientWidth, height: canvas.clientHeight };
          const ground = { base: current.ground, rects: groundRects(current.bands, page, view) };
          if (renderer.upload(container, uniforms, ground)) {
            uploads++;
            textureScroll = { x: container.scrollLeft, y: container.scrollTop };
            render(current);
          }
          timings.record('paint', began, performance.now() - began);
        } catch (error) {
          fail(
            `The page could not be handed to the graphics card: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      },
      { signal },
    );
    container.addEventListener(
      'scroll',
      () => {
        scroll.scrolled(container.scrollTop, clock.now());
        schedule();
      },
      { passive: true, signal },
    );
    // `toggle` does not bubble, but it can be caught on the way down.
    container.addEventListener('toggle', remeasure, { capture: true, signal });
    window.addEventListener(
      'pointermove',
      (event) => {
        const r = canvas.getBoundingClientRect();
        const scale = canvas.width / Math.max(1, r.width);
        pointer = { x: (event.clientX - r.left) * scale, y: (event.clientY - r.top) * scale };
        const at = pointerAt(event);
        for (const h of hooksList) h.pointerMove?.(at);
        // A move that set the effect moving (a swipe that breaks grains, a wet brush) starts the loop, as a ripple does.
        if (ripples.move(at.view.x, at.view.y, r.width, r.height, at.now) || busyNow()) schedule();
      },
      { passive: true, signal },
    );
    window.addEventListener(
      'pointerdown',
      (event) => {
        const r = canvas.getBoundingClientRect();
        const at = pointerAt(event);
        ripples.press(at.view.x / r.width, at.view.y / r.height, at.now);
        for (const h of hooksList) h.pointerDown?.(at);
        schedule();
      },
      { passive: true, signal },
    );
    // A press ends where the button is let go, wherever the pointer has gone.
    for (const type of ['pointerup', 'pointercancel'])
      window.addEventListener(type, () => hooksList.forEach((h) => h.pointerUp?.()), { signal });
    document.documentElement.addEventListener(
      'pointerleave',
      () => {
        pointer = null;
        hooksList.forEach((h) => h.pointerLeave?.());
      },
      { signal },
    );
    void renderer.lost.then((message) => {
      if (session === current)
        fail(`The graphics device was lost (${message}), so the page was put back as plain HTML.`);
    });

    current.observer.observe(canvas, { box: 'device-pixel-content-box' });
    current.mutations.observe(wrapped.site, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });
    canvas.requestPaint();
    return current;
  }

  /** Refuses the masked effects, with the reason, where the ground cannot be drawn flat (and says why, once). */
  let refusal: string | null = null;
  const refusedIds = new Set<EffectId>();
  function refuseMasked(why: string | null): void {
    for (const id of refusedIds) failed.delete(id);
    refusedIds.clear();
    if (why !== null) {
      for (const m of modules) {
        if (!effectInfo(m.info.id).masked) continue;
        failed.set(m.info.id, why);
        refusedIds.add(m.info.id);
      }
      if (refusal !== why) {
        const first = modules.find((m) => effectInfo(m.info.id).masked);
        if (first) console.info(plainGroundLine(effectInfo(first.info.id).label));
      }
    }
    refusal = why;
    notify();
  }

  async function enable(firstLoad: boolean): Promise<void> {
    if (session || reason !== null) return;
    // The ground is read first, while the page is still where it was: once it is in the canvas the container is among
    // its ancestors. A page whose ground cannot be drawn flat refuses the masked effects, and where the first is one,
    // nothing starts.
    let reading: GroundReading;
    try {
      reading = options.ground();
    } catch (error) {
      showUnavailable(`Effects could not start: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    refuseMasked(reading.blocked);
    const refused = failed.get(first);
    if (refused !== undefined) {
      showUnavailable(refused);
      return;
    }
    // The GPU is asked next, still before the page has moved, so that a refusal moves nothing.
    let renderer: Renderer;
    try {
      renderer = await createRenderer({ modules, first, sources: options.sources });
    } catch (error) {
      showUnavailable(
        `The graphics card could not be set up: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    // A press while the graphics card was being asked for may have taken the want back: nothing has moved yet.
    if (!wanted) {
      renderer.destroy();
      return;
    }
    const made: { wrapped?: Wrapped } = {};
    try {
      // Every page starts as its first effect, with that effect's ground; the effect chosen is switched to once it is up.
      made.wrapped = wrap(root, {
        toAddress: firstLoad,
        ground: reading.colour,
        masked: effectInfo(first).masked,
        carriers: reading.carriers,
      });
      renderer.attach(made.wrapped.canvas);
      open(made.wrapped, renderer, reading);
      void syncEffect();
      // The loop is otherwise started by the pointer, a scroll or a switch of effect: a page that starts on an ambient
      // effect (each drop-in file does) would stand on its first frame until the visitor moved the mouse.
      schedule();
    } catch (error) {
      // `open` may have got as far as the session before it threw, so ask what stands now.
      if (liveSession()) teardown();
      else {
        if (made.wrapped) unwrap(made.wrapped);
        renderer.destroy();
      }
      showUnavailable(`Effects could not start: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function disable(): void {
    if (session) teardown();
  }

  /**
   * Asks for effects on or off and resolves when the page stands as asked. Wrapping is async, so asks that come while
   * one is being carried out only change what is wanted; the one loop below carries them out one at a time, and
   * never starts a second wrap while one is in flight.
   */
  function request(on: boolean, firstLoad = false): Promise<void> {
    wanted = on;
    notify();
    // `finally` on the promise, not inside the function: a drain that finishes without waiting must not clear
    // `draining` before the assignment below has set it.
    draining ??= (async () => {
      while (reason === null && wanted !== (session !== undefined)) {
        if (wanted) await enable(firstLoad);
        else disable();
      }
    })().finally(() => {
      draining = undefined;
      // A press that came after the loop looked, and before this ran, asked a drain that was already finishing.
      if (reason === null && wanted !== (session !== undefined)) void request(wanted);
      else notify();
    });
    return draining;
  }

  const press = (on: boolean): Promise<void> => {
    chosen = true;
    return request(on);
  };

  return {
    async start() {
      const result = support(probe());
      if (!result.ok) {
        showUnavailable(result.reason);
        return;
      }
      const query = matchMedia('(prefers-reduced-motion: reduce)');
      reduced = query;
      onReduced = () => {
        const next = onSettingChange({
          reduced: query.matches,
          chosen,
          current: wanted,
          still: effectInfo(effect).still,
        });
        if (next !== wanted) void request(next);
      };
      query.addEventListener('change', onReduced);
      // Where motion is not wanted the page stays plain, and the control says off until it is pressed, unless the first
      // effect is still.
      if (startsOn(query.matches, effectInfo(effect).still)) await request(true, true);
      else await request(false);
    },
    on: () => press(true),
    off: () => press(false),
    toggle: () => press(!wanted),
    request,
    choose,
    setSetting,
    settings: (id) => settings[id],
    state: () => ({
      wrapped: session !== undefined,
      reason,
      uploads,
      frames,
      ripples: ripples.list.length,
      scroll: scroll.amount,
      grid: session ? [session.wrapped.canvas.width, session.wrapped.canvas.height] : [0, 0],
      sizedBy,
      effect: session ? session.renderer.effect : effect,
      failed: Object.fromEntries(failed),
      blocks: session ? session.blocks.length : 0,
      time: clock.now(),
    }),
    hooks: (id) => hooks.get(id),
    holdLight(point) {
      heldLight = point;
      return session ? viewOf(session) : null;
    },
    hold: (id, value) => hooks.get(id)?.hold?.(value),
    view: () => (session ? viewOf(session) : null),
    blocks: () => (session ? session.blocks : []),
    frame: () => frame.tick(),
    render() {
      if (session) render(session);
    },
    halo: async (points, which) => {
      const current = session;
      const made = await current?.renderer.readHalo(which);
      if (!current || !made) return null;
      const scale = current.wrapped.canvas.width / Math.max(1, current.wrapped.canvas.clientWidth);
      return points.map(([x, y]) => {
        // The field is at half the canvas's size.
        const px = Math.min(made.width - 1, Math.max(0, Math.round((x * scale) / 2)));
        const py = Math.min(made.height - 1, Math.max(0, Math.round((y * scale) / 2)));
        return distanceOf(made.data[py * made.width + px]);
      });
    },
    readGround: async () => (await session?.renderer.readGround()) ?? null,
    read: (request) => (session ? session.renderer.read(request) : Promise.resolve(null)),
    loseDevice: () => session?.renderer.device.destroy(),
    timings: () => timings.list(),
    destroy() {
      teardown();
      if (reduced && onReduced) reduced.removeEventListener('change', onReduced);
      reduced = undefined;
      onReduced = undefined;
    },
  };
}
