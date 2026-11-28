// The one place that touches the page, and the one place that wires the rest together. It reveals the small form and
// answers it; it decides, once, whether this browser can draw the page through the shader; and where it can, it moves
// the page into the canvas, feeds the pointer and the scroll to the effect sums, and uploads and draws when the
// browser says the page changed. Where it cannot, or where the GPU later fails, the page is put back as plain HTML
// and the effects control says why. Without this file the page is still whole: it just never moves.
import { distanceOf } from './canvas/field';
import { gridSize } from './canvas/sizing';
import { probe, support } from './canvas/support';
import { createRenderer, type Renderer } from './canvas/renderer';
import { unwrap, wrap, type Wrapped } from './canvas/wrap';
import { heldClock, realClock } from './clock';
import { corners, tubeLines, uniformBoxes, type Block, type Line } from './effects/boxes';
import { DEFAULT_EFFECT, EFFECTS, effectInfo, isEffectId, type EffectId } from './effects/catalog';
import { parseColour, type Colour } from './effects/colour';
import { createFrame } from './effects/frame';
import { godrayLightAt, neonLevel, NEON_BRIGHTEST, placeTubes, tubesInView } from './effects/light';
import { createRipples } from './effects/ripples';
import {
  clampSetting,
  defaultsFor,
  findSetting,
  paramsFor,
  PARAM_FLOATS,
  SETTINGS,
  type SettingValues,
} from './effects/settings';
import { onSettingChange, startsOn } from './effects/preference';
import { createScroll } from './effects/scroll';
import { createSmoke, fuelCells } from './effects/smoke';
import { createSnow } from './effects/snow';
import { TINTS } from './effects/tints';
import { packUniforms, UNIFORM_FLOATS } from './effects/uniforms';
import { createWater } from './effects/water';
import { createWebs, extraCorners } from './effects/webs';
import { reply } from './hello';
import { measureBlocks } from './measure';
import { createMenu } from './menu';
import { createTimings } from './timings';
import type { SiteHooks, SiteState } from './test-api';

function wireHello(): void {
  const form = document.querySelector<HTMLFormElement>('#hello-form');
  const fallback = document.querySelector<HTMLElement>('#hello-fallback');
  const input = document.querySelector<HTMLInputElement>('#name');
  const out = document.querySelector<HTMLElement>('#reply');
  if (!form || !fallback || !input || !out) return;
  form.hidden = false;
  fallback.hidden = true;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    out.textContent = reply(input.value);
    if (input.value.trim() === '') input.focus();
  });
}

/** Everything made when the page moves into the canvas, so that taking it out again has one list to empty. */
interface Session {
  wrapped: Wrapped;
  renderer: Renderer;
  abort: AbortController;
  observer: ResizeObserver;
  /** The page's blocks in page coordinates, measured on wrap, on resize and when a `<details>` toggles. */
  blocks: Block[];
  /** The neon tubes' lines, in page coordinates, made again whenever the blocks are. */
  lines: Line[];
  /** The `--ground` token, read when the page was wrapped. */
  ground: Colour;
  /** Each effect's own colours, from their tokens, read when the page was wrapped. */
  tints: Partial<Record<EffectId, { tint: Colour; tint2?: Colour }>>;
}

/** The ground colour as the stylesheet says it. A value that cannot be read stops effects, rather than being guessed. */
function readGround(): Colour {
  const text = getComputedStyle(document.documentElement).getPropertyValue('--ground');
  const colour = parseColour(text);
  if (!colour) throw new Error(`the --ground token, "${text.trim()}", is not a colour the shaders can read`);
  return colour;
}

/** A token's colour, from the stylesheet. */
function readToken(name: string): Colour {
  const text = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`);
  const colour = parseColour(text);
  if (!colour) throw new Error(`the --${name} token, "${text.trim()}", is not a colour the shaders can read`);
  return colour;
}

/** The colours each effect is handed, as `TINTS` names the tokens. */
function readTints(): Session['tints'] {
  const out: Session['tints'] = {};
  for (const [id, names] of Object.entries(TINTS)) {
    out[id as EffectId] = { tint: readToken(names.tint), tint2: names.tint2 ? readToken(names.tint2) : undefined };
  }
  return out;
}

function start(): void {
  wireHello();

  const site = document.querySelector<HTMLElement>('#site');
  const control = document.querySelector<HTMLButtonElement>('#effects');
  const note = document.querySelector<HTMLElement>('#effects-note');
  if (!site || !control || !note) return;

  // `?test` holds the clock and stepped by the test; `?test=live` has the same `window.site` with real time and the
  // real animation-frame loop, so that what a visitor gets can be measured too.
  const params = new URLSearchParams(location.search);
  const testMode = params.has('test');
  const held = testMode && params.get('test') !== 'live' ? heldClock() : undefined;
  const clock = held ?? realClock();
  /** Each effect's settings for the visit: the defaults until the visitor moves one. Nothing is saved. */
  const settings = Object.fromEntries(EFFECTS.map((e) => [e.id, defaultsFor(e.id)])) as Record<EffectId, SettingValues>;
  const shaderParams = new Float32Array(PARAM_FLOATS);
  const ripples = createRipples(() => clampSetting('ripples', 'life', settings.ripples.life));
  const scroll = createScroll();
  const webs = createWebs(() => settings.cobwebs.regrow);
  const snow = createSnow();
  const smoke = createSmoke();
  const water = createWater();
  // The effect the visitor has chosen, which the page catches up with as `wanted` and `session` are.
  let effect: EffectId = DEFAULT_EFFECT;
  const failed = new Map<EffectId, string>();
  const frame = createFrame({
    ripples,
    scroll,
    clock,
    ambient: () => (session ? effectInfo(session.renderer.effect).ambient : false),
    active: () => session !== undefined,
  });
  const uniforms = new Float32Array(UNIFORM_FLOATS);
  const timings = createTimings();

  const menu = createMenu((id) => void choose(id), {
    values: (id) => settings[id],
    set: (id, name, value) => setSetting(id, name, value),
    reset: (id) => {
      for (const s of SETTINGS[id]) setSetting(id, s.name, s.default);
      menu?.refresh(id);
    },
  });
  menu?.choose(DEFAULT_EFFECT);
  // `?test&break=snow` makes that effect's shader text invalid, so that a failed build can be seen in the menu.
  const broken = testMode ? params.get('break') : null;
  const sources = broken && isEffectId(broken) ? { [broken]: 'this is not a shader' } : undefined;

  let session: Session | undefined;
  let reason: string | null = null;
  let uploads = 0;
  let frames = 0;
  let sizedBy: SiteState['sizedBy'] = null;
  let raf = 0;
  /** Where the pointer is, in device pixels from the canvas's corner, or null. */
  let pointer: { x: number; y: number } | null = null;
  /** Where the pointer last was in page coordinates, and when, for the speed of a sweep. */
  let lastSweep: { x: number; y: number; at: number } | null = null;
  /** The effect last drawn, and the time it began, for the neon's flicker-on. */
  let drawnEffect: EffectId = DEFAULT_EFFECT;
  let drawnSince = 0;
  /** The test API's hold on the light, in CSS pixels from the canvas's corner, or null. */
  let heldLight: { x: number; y: number } | null = null;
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

  // The control's three states: on and off are one toggle button, and unavailable is disabled with its reason.
  function showState(): void {
    menu?.show(reason === null);
    if (reason !== null) {
      control!.hidden = false;
      control!.disabled = true;
      control!.removeAttribute('aria-pressed');
      control!.textContent = 'Effects: unavailable in this browser';
      note!.textContent = reason;
      note!.hidden = false;
      return;
    }
    control!.hidden = false;
    control!.disabled = false;
    control!.setAttribute('aria-pressed', String(wanted));
    control!.textContent = wanted ? 'Effects: on' : 'Effects: off';
    note!.hidden = true;
    note!.textContent = '';
  }
  function showUnavailable(why: string): void {
    reason = why;
    showState();
  }

  /** The tubes to draw, in page coordinates, each as lit as the clock (or the test API's hold) says. */
  function tubesNow(current: Session) {
    const { canvas, container } = current.wrapped;
    const since = clock.now() - drawnSince;
    return tubesInView(current.lines, container.scrollTop, canvas.clientHeight).map(({ index, line, cool }) => ({
      x1: line.x1,
      y1: line.y1,
      x2: line.x2,
      y2: line.y2,
      level: heldLight ? NEON_BRIGHTEST : neonLevel(index, since, settings.neon.flicker),
      cool,
    }));
  }

  function pack(current: Session): void {
    const { canvas, container } = current.wrapped;
    const effectNow = current.renderer.effect;
    if (effectNow !== drawnEffect) {
      drawnEffect = effectNow;
      drawnSince = clock.now();
      // A simulation starts over from nothing, at this scroll, each time its effect is chosen.
      snow.reset(textureScroll.x, textureScroll.y);
      smoke.reset(textureScroll.x, textureScroll.y);
      water.reset(textureScroll.x, textureScroll.y);
    }
    const colours = current.tints[effectNow];
    const light = heldLight
      ? { x: heldLight.x / Math.max(1, canvas.clientWidth), y: heldLight.y / Math.max(1, canvas.clientHeight) }
      : godrayLightAt(clock.now() - drawnSince, pointer, canvas);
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
      light,
      boxes: uniformBoxes(current.blocks, container.scrollTop),
      params: paramsFor(effectNow, settings[effectNow], shaderParams),
      tubes: effectNow === 'neon' ? tubesNow(current) : [],
      webs:
        effectNow === 'cobwebs'
          ? webs.visible(clock.now(), container.scrollTop, canvas.clientHeight).map((w) => ({
              x: w.x,
              y: w.y,
              radius: w.kind === 'bridge' ? w.width : w.radius * w.reach,
              seed: w.seed,
              sx: w.kind === 'bridge' ? (0 as const) : w.sx,
              sy: w.kind === 'bridge' ? w.height : w.sy,
              alpha: w.alpha,
              sag: w.sag,
            }))
          : [],
    });
  }

  /** The steps of the simulation of the effect drawn, for the time that has passed and the page's move. */
  function simulate(current: Session): void {
    const limit = held ? 1_000_000 : LIVE_STEPS;
    const effectNow = current.renderer.effect;
    if (effectNow === 'snow') current.renderer.simulate(snow.plan(clock.now(), textureScroll, limit, snowLook()));
    if (effectNow === 'water') {
      const { canvas, container } = current.wrapped;
      current.renderer.simulate(
        water.plan(
          clock.now(),
          textureScroll,
          canvas.clientWidth,
          limit,
          {
            viewHeight: canvas.clientHeight,
            scrollTop: container.scrollTop,
            blocks: current.blocks,
          },
          waterLook(),
        ),
      );
    }
    if (effectNow === 'smoke') {
      // The flames burn at the fuel lines in view, at full strength when the test API holds the light at its brightest.
      const fuel = fuelCells(current.blocks, textureScroll.y, current.wrapped.canvas.clientHeight);
      current.renderer.simulate(
        smoke.plan(clock.now(), textureScroll, fuel, heldLight ? 1 : settings.smoke.fire, limit, settings.smoke.rise),
      );
    }
  }

  /**
   * Keeps one setting's value (held to its range), whether effects are on or off. It is the one function the sliders
   * and the test API call. A count is handed to the renderer, which makes the simulation again at the next upload; a
   * paint is asked for so that what the new value draws is drawn even by an effect that is not ambient.
   */
  function setSetting(id: EffectId, name: string, value: number): number {
    const s = findSetting(id, name);
    if (!s) throw new Error(`${id} has no setting named ${name}`);
    const kept = clampSetting(id, name, value);
    settings[id][name] = kept;
    if (s.rebuild && session) applyAmounts(session.renderer);
    session?.wrapped.canvas.requestPaint();
    return kept;
  }

  /** The values of the drawn effects' settings that the simulations are handed each frame. */
  const snowLook = () => ({ size: settings.snow.size, wind: settings.snow.wind, glints: settings.snow.glints });
  const waterLook = () => ({ flow: settings.water.flow, thickness: settings.water.thickness });
  /** The counts, which make the simulation again where they change: handed to the renderer, which applies them at the next upload. */
  function applyAmounts(renderer: Renderer): void {
    renderer.setAmount('snow', settings.snow.flakes);
    renderer.setAmount('water', settings.water.amount);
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

  function setMasked(id: EffectId): void {
    document.documentElement.classList.toggle('fx-masked', effectInfo(id).masked);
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
          menu?.fail(target, why);
          if (effect === target) effect = current.renderer.effect;
          menu?.choose(effect);
          continue;
        }
        if (effect !== target) continue;
        setMasked(target);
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

  /** The menu's pick, or the test API's: the effect to draw. Where effects are off this turns them on. */
  async function choose(id: EffectId): Promise<void> {
    if (reason !== null || failed.has(id)) return;
    effect = id;
    menu?.choose(id);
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
    if (raf !== 0) cancelAnimationFrame(raf);
    raf = 0;
    unwrap(current.wrapped);
    current.renderer.destroy();
    ripples.clear();
    scroll.reset();
    webs.set([]);
    lastSweep = null;
    heldLight = null;
    document.documentElement.classList.remove('fx-masked');
  }

  function fail(why: string): void {
    teardown();
    showUnavailable(why);
  }

  function open(wrapped: Wrapped, renderer: Renderer): Session {
    const { canvas, container } = wrapped;
    const abort = new AbortController();
    const { signal } = abort;
    const current: Session = {
      wrapped,
      renderer,
      abort,
      observer: new ResizeObserver(onResize),
      blocks: [],
      lines: [],
      ground: readGround(),
      tints: readTints(),
    };
    session = current;
    applyAmounts(renderer);
    const remeasure = () => {
      current.blocks = measureBlocks(container);
      current.lines = placeTubes(tubeLines(current.blocks, 0, Infinity), current.blocks);
      webs.set(
        [...corners(current.blocks, 0, Infinity), ...extraCorners(current.blocks, container.scrollWidth)],
        current.blocks,
      );
    };
    remeasure();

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
      // Setting a canvas's size clears it, so a paint is asked for at once to fill it again.
      if (canvas.width !== grid.width || canvas.height !== grid.height) {
        canvas.width = grid.width;
        canvas.height = grid.height;
      }
      remeasure();
      canvas.requestPaint();
    }

    // The browser says the page changed: hover, typing, scrolling, layout. Nothing here may change the page, or it
    // would be painted again next frame, for ever.
    canvas.addEventListener(
      'paint',
      () => {
        const began = performance.now();
        try {
          pack(current);
          if (renderer.upload(container, uniforms)) {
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
        // A quick move through a web tears it: the page's own coordinates, and the clock's own seconds.
        const here = {
          x: event.clientX - r.left + container.scrollLeft,
          y: event.clientY - r.top + container.scrollTop,
        };
        const now = clock.now();
        if (lastSweep) webs.sweep(lastSweep, here, now, now - lastSweep.at);
        lastSweep = { ...here, at: now };
        snow.brush({ x: event.clientX - r.left, y: event.clientY - r.top }, clock.now());
        smoke.stir({ x: event.clientX - r.left, y: event.clientY - r.top }, now);
        if (event.buttons !== 0) water.pour({ x: event.clientX - r.left, y: event.clientY - r.top });
        if (ripples.move(event.clientX - r.left, event.clientY - r.top, r.width, r.height, clock.now())) schedule();
      },
      { passive: true, signal },
    );
    window.addEventListener(
      'pointerdown',
      (event) => {
        const r = canvas.getBoundingClientRect();
        ripples.press((event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height, clock.now());
        smoke.press({ x: event.clientX - r.left, y: event.clientY - r.top });
        water.pour({ x: event.clientX - r.left, y: event.clientY - r.top });
        // A tap on a touch screen has no move to sweep with: it tears the web it is on.
        if (event.pointerType === 'touch') {
          webs.tearAt(
            { x: event.clientX - r.left + container.scrollLeft, y: event.clientY - r.top + container.scrollTop },
            clock.now(),
          );
        }
        schedule();
      },
      { passive: true, signal },
    );
    // The pour stops where the press does, wherever the pointer has gone.
    for (const type of ['pointerup', 'pointercancel'])
      window.addEventListener(type, () => water.pour(null), { signal });
    document.documentElement.addEventListener(
      'pointerleave',
      () => {
        pointer = null;
        lastSweep = null;
        snow.leave();
        smoke.leave();
        water.pour(null);
      },
      { signal },
    );
    void renderer.lost.then((message) => {
      if (session === current)
        fail(`The graphics device was lost (${message}), so the page was put back as plain HTML.`);
    });

    current.observer.observe(canvas, { box: 'device-pixel-content-box' });
    canvas.requestPaint();
    return current;
  }

  async function enable(first: boolean): Promise<void> {
    if (session || reason !== null) return;
    // The GPU is asked first, while the page is still where it was, so that a refusal moves nothing.
    let renderer: Renderer;
    try {
      renderer = await createRenderer({ sources });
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
      // Every page starts as Ripples, with its ground; the effect chosen is switched to once it is up.
      setMasked(DEFAULT_EFFECT);
      made.wrapped = wrap(site!, { toAddress: first });
      renderer.attach(made.wrapped.canvas);
      open(made.wrapped, renderer);
      void syncEffect();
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
  function request(on: boolean, first = false): Promise<void> {
    wanted = on;
    showState();
    // `finally` on the promise, not inside the function: a drain that finishes without waiting must not clear
    // `draining` before the assignment below has set it.
    draining ??= (async () => {
      while (reason === null && wanted !== (session !== undefined)) {
        if (wanted) await enable(first);
        else disable();
      }
    })().finally(() => {
      draining = undefined;
      // A press that came after the loop looked, and before this ran, asked a drain that was already finishing.
      if (reason === null && wanted !== (session !== undefined)) void request(wanted);
      else showState();
    });
    return draining;
  }

  const hooks: SiteHooks = {
    clock: held,
    frame: () => frame.tick(),
    render: () => {
      if (session) render(session);
    },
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
      settings: Object.fromEntries(EFFECTS.map((e) => [e.id, { ...settings[e.id] }])) as SiteState['settings'],
      webs: webs.list(clock.now()).map((w) => ({
        kind: w.kind,
        x: w.x,
        y: w.y,
        sx: w.sx,
        sy: w.sy,
        width: w.width,
        height: w.height,
        radius: w.radius,
        torn: w.torn,
      })),
    }),
    effects: (on) => request(on),
    effect: (id) => choose(id),
    settings: (id, values) => {
      for (const [name, value] of Object.entries(values)) setSetting(id, name, value);
      menu?.refresh(id);
      return { ...settings[id] };
    },
    blocks: () => (session ? session.blocks : []),
    light: (point) => {
      heldLight = point;
      const current = session;
      if (!current || !point) return { held: point !== null, tubes: [] };
      const top = current.wrapped.container.scrollTop;
      return {
        held: true,
        tubes: tubesNow(current).map((t) => ({
          x1: t.x1,
          y1: t.y1 - top,
          x2: t.x2,
          y2: t.y2 - top,
          level: t.level,
          cool: t.cool,
        })),
      };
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
    gust: (point) => smoke.hold(point),
    wind: (strength) => snow.hold(strength),
    pour: (point) => water.pour(point),
    read: (request) => (session ? session.renderer.read(request) : Promise.resolve(null)),
    loseDevice: () => session?.renderer.device.destroy(),
    timings: () => timings.list(),
  };

  async function run(): Promise<void> {
    if (testMode) {
      const { installTestApi } = await import('./test-api');
      installTestApi(hooks);
    }
    const result = support(probe());
    if (!result.ok) {
      showUnavailable(result.reason);
      return;
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    // The visitor's own press: from here on the system's setting no longer moves the control.
    control!.addEventListener('click', () => {
      chosen = true;
      void request(!wanted);
    });
    reduced.addEventListener('change', () => {
      const next = onSettingChange({ reduced: reduced.matches, chosen, current: wanted });
      if (next !== wanted) void request(next);
    });
    // Where motion is not wanted the page stays plain, and the control says off until it is pressed.
    if (startsOn(reduced.matches)) await request(true, true);
    else await request(false);
  }
  void run();
}

start();
