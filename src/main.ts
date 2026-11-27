// The one place that touches the page, and the one place that wires the rest together. It reveals the small form and
// answers it; it decides, once, whether this browser can draw the page through the shader; and where it can, it moves
// the page into the canvas, feeds the pointer and the scroll to the effect sums, and uploads and draws when the
// browser says the page changed. Where it cannot, or where the GPU later fails, the page is put back as plain HTML
// and the effects control says why. Without this file the page is still whole: it just never moves.
import { gridSize } from './canvas/sizing';
import { probe, support } from './canvas/support';
import { createRenderer, type Renderer } from './canvas/renderer';
import { unwrap, wrap, type Wrapped } from './canvas/wrap';
import { heldClock, realClock } from './clock';
import { createFrame } from './effects/frame';
import { createRipples } from './effects/ripples';
import { onSettingChange, startsOn } from './effects/preference';
import { createScroll } from './effects/scroll';
import { packUniforms, UNIFORM_FLOATS } from './effects/uniforms';
import { reply } from './hello';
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
  const ripples = createRipples();
  const scroll = createScroll();
  const frame = createFrame({ ripples, scroll, clock });
  const uniforms = new Float32Array(UNIFORM_FLOATS);
  const timings = createTimings();

  let session: Session | undefined;
  let reason: string | null = null;
  let uploads = 0;
  let frames = 0;
  let sizedBy: SiteState['sizedBy'] = null;
  let raf = 0;

  // What the visitor and the system want, which the page catches up with: `wanted` is the state the control shows,
  // and `session` is what stands. `chosen` is set by the visitor's own press, and from then on the system's
  // reduced-motion setting no longer moves `wanted`.
  let wanted = false;
  let chosen = false;
  let draining: Promise<void> | undefined;

  // The control's three states: on and off are one toggle button, and unavailable is disabled with its reason.
  function showState(): void {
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

  function render(current: Session): void {
    const { canvas } = current.wrapped;
    packUniforms(uniforms, {
      width: canvas.width,
      height: canvas.height,
      time: clock.now(),
      scale: canvas.width / Math.max(1, canvas.clientWidth),
      scroll: scroll.amount,
      ripples: ripples.list,
    });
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
  }

  function fail(why: string): void {
    teardown();
    showUnavailable(why);
  }

  function open(wrapped: Wrapped, renderer: Renderer): Session {
    const { canvas, container } = wrapped;
    const abort = new AbortController();
    const { signal } = abort;
    const current: Session = { wrapped, renderer, abort, observer: new ResizeObserver(onResize) };
    session = current;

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
      canvas.requestPaint();
    }

    // The browser says the page changed: hover, typing, scrolling, layout. Nothing here may change the page, or it
    // would be painted again next frame, for ever.
    canvas.addEventListener(
      'paint',
      () => {
        const began = performance.now();
        try {
          if (renderer.upload(container)) {
            uploads++;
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
    window.addEventListener(
      'pointermove',
      (event) => {
        const r = canvas.getBoundingClientRect();
        if (ripples.move(event.clientX - r.left, event.clientY - r.top, r.width, r.height, clock.now())) schedule();
      },
      { passive: true, signal },
    );
    window.addEventListener(
      'pointerdown',
      (event) => {
        const r = canvas.getBoundingClientRect();
        ripples.press((event.clientX - r.left) / r.width, (event.clientY - r.top) / r.height, clock.now());
        schedule();
      },
      { passive: true, signal },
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
      renderer = await createRenderer();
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
      made.wrapped = wrap(site!, { toAddress: first });
      renderer.attach(made.wrapped.canvas);
      open(made.wrapped, renderer);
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
    }),
    effects: (on) => request(on),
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
