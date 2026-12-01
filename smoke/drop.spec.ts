// The drop-in files on pages that are not the brochure (plans/drop-in.md, part 5). Each of the nine files,
// dist/fx/fx-<id>.js, is loaded by one script tag on a fixture in fixtures/: light.html (white, black text, a fixed
// header, a sticky aside, cards, a form, an image, a <dialog>, a `window` scroll listener, #section links), dark.html (the
// same on a dark ground), root.html (data-fx-root), control.html (data-fx-control), gradient.html and two.html.
//
// THE FIXTURES' LOADER. One page serves all nine files, so each fixture ends with three lines of inline script that
// write the tag: `?fx=<id>`, and any `?data-<setting>=<n>` as an attribute of it. What the browser fetches is a classic
// `<script src="/dist/fx/fx-<id>.js" defer>` and nothing else of the effects'; the first test holds that by the network log.
//
// REAL TIME. The drop-in has no stepped clock, so every wait here is for a condition: `window.fx.state()`, a frame the
// page has drawn, a picture that differs from the plain one. Run after `npm run build:drop` (`npm run drop` builds first).
// Where a test records what the page does with the effect on (the host-page tests), it holds what happens, and the
// finding is in the test's name; those are the readme's "what breaks" list, not a wish for what should happen.
import { expect, test, type Page } from '@playwright/test';
import { EFFECTS } from '../src/effects/catalog';
import { FLAKE_BYTES, FLAKES, FLAKES_MAX, FLAKES_MIN } from '../src/effects/snow';
import { luminanceCap, luminanceFloor, parseHex } from '../test/contrast';
import { arm, decided, openFx, setUpMs } from './drop-site';
import { best, BUDGET, round } from './frame-gate';
import {
  brightShare,
  capReport,
  diff,
  expectRest,
  groundChange,
  patchMeans,
  regionDiff,
  REMOVALS,
  shot,
  slabEdgeReport,
  textOnGround,
  type CssRect,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

const LIT = ['godrays', 'neon', 'caustics', 'smoke', 'water'] as const;

/** Resolves after `n` animation frames. */
function frames(page: Page, n: number): Promise<void> {
  return page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
  }, n);
}

function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

/** The scroll container the wrap makes, and what the page itself scrolls. */
function container(page: Page) {
  return {
    top: () => page.evaluate(() => document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]')?.scrollTop ?? -1),
    to: (top: number) =>
      page.evaluate((t) => {
        const el = document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]');
        if (el) el.scrollTop = t;
      }, top),
  };
}

const canvases = (page: Page) => page.locator('canvas[data-htmlgpu-fx]').count();

// ------------------------------------------------------------------------------------ criteria 1 and 3: every file

for (const fixture of ['light.html', 'dark.html'] as const) {
  for (const { id, masked } of EFFECTS) {
    test(`${fixture} with fx-${id}.js: one request for the file, wrapped, drawing, and set up within 300 ms`, async ({
      page,
    }) => {
      const requests: string[] = [];
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (url.protocol.startsWith('http') && url.pathname !== '/favicon.ico') requests.push(url.pathname);
      });
      const { logs, errors } = await openFx(page, fixture, id);

      // Criterion 1: the page, and the one file, and nothing else.
      expect(requests.filter((p) => !p.startsWith('/@vite') && !p.startsWith('/node_modules'))).toEqual([
        `/fixtures/${fixture}`,
        `/dist/fx/fx-${id}.js`,
      ]);

      // Criterion 3: wrapped, and drawing.
      expect(await page.evaluate(() => window.fx?.state())).toEqual({
        effect: id,
        on: true,
        running: true,
        reason: null,
      });
      expect(
        await page.evaluate(() => ({
          canvases: document.querySelectorAll('canvas[data-htmlgpu-fx="canvas"]').length,
          html: document.documentElement.getAttribute('data-htmlgpu-fx'),
          inside: document.querySelector('[data-htmlgpu-fx="page"] h1') !== null,
        })),
      ).toEqual({ canvases: 1, html: masked ? 'masked' : 'on', inside: true });
      // Drawing: the page is seen only through the canvas, so the heading's pixels are the heading's, and not the ground's.
      const h1 = (await rectsOf(page, 'h1'))[0];
      const picture = await shot(page);
      // Ink: the heading's glyphs are far from the ground whatever the effect has laid on it (black on white, or light on dark).
      const share = await brightShare(page, picture, h1, 1, fixture === 'light.html' ? 100 : 180);
      const ink = fixture === 'light.html' ? 1 - share : share;
      // About 0.05 of a wide block is glyphs (measured 0.049 to 0.050 on every effect); a heading not drawn reads 0.
      expect(ink, `the share of the heading's box that is ink, ${ink}`).toBeGreaterThan(0.03);

      const ms = await setUpMs(page);
      console.log(`${fixture} ${id}: set-up ${round(ms)} ms from DOMContentLoaded to the first frame`);
      expect(ms, 'set-up, ms').toBeLessThan(BUDGET.setUp);
      expect(errors).toEqual([]);
      expect(logs).toEqual([]);
    });
  }
}

// ------------------------------------------------------------------------- an ambient effect moves before the pointer does

// A drop-in file starts on its own effect, with no switch from another to start the loop: an ambient one must still be
// drawn frame after frame with no pointer, scroll or press (it stood still, on its first frame, until the pointer moved).
// Counted as command buffers handed to the GPU, which every draw is, so an effect that looks the same frame to frame
// (webs at rest) is held as well as one that moves.
test.describe('an ambient effect is drawn frame after frame before the pointer moves', () => {
  for (const { id } of EFFECTS.filter((e) => e.ambient)) {
    test(`${id}: draws with no pointer, scroll or press`, async ({ page }) => {
      await page.addInitScript(() => {
        const w = window as unknown as { __submits: number };
        w.__submits = 0;
        const proto = GPUQueue.prototype;
        const submit = Reflect.get(proto, 'submit') as (
          this: GPUQueue,
          buffers: Iterable<GPUCommandBuffer>,
        ) => undefined;
        proto.submit = function (this: GPUQueue, buffers: Iterable<GPUCommandBuffer>) {
          w.__submits++;
          return submit.call(this, buffers);
        };
      });
      await openFx(page, 'light.html', id);
      const before = await page.evaluate(() => (window as unknown as { __submits: number }).__submits);
      await frames(page, 30);
      const after = await page.evaluate(() => (window as unknown as { __submits: number }).__submits);
      // At least one a frame for most of 30 frames; standing still, it is none.
      expect(after - before, `GPU submits over 30 animation frames`).toBeGreaterThanOrEqual(20);
    });
  }
});

// ------------------------------------------------------------------------------- criterion 4: untouched where it cannot run

test.describe('untouched where it cannot run', () => {
  const REMOVED = [
    ...REMOVALS,
    {
      piece: 'adapter',
      script: () => {
        navigator.gpu.requestAdapter = () => Promise.resolve(null);
      },
    },
  ] as { piece: string; script: () => void }[];

  async function before(page: Page): Promise<void> {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __body: string }).__body = document.body.outerHTML;
      });
    });
  }
  const unchanged = (page: Page) =>
    page.evaluate(() => ({
      same: document.body.outerHTML === (window as unknown as { __body: string }).__body,
      canvases: document.querySelectorAll('canvas').length,
      marks:
        document.querySelectorAll('[data-htmlgpu-fx]').length +
        (document.documentElement.hasAttribute('data-htmlgpu-fx') ? 1 : 0),
      sheets: document.adoptedStyleSheets.length,
    }));

  for (const { piece, script } of REMOVED) {
    test(`without ${piece}: the body is the same as before, and one line says why`, async ({ page }) => {
      await page.addInitScript(script);
      await before(page);
      const { logs, errors } = await openFx(page, 'light.html', 'snow', { expect: 'decided' });
      await frames(page, 10);
      expect(await unchanged(page)).toEqual({ same: true, canvases: 0, marks: 0, sheets: 0 });
      const state = await page.evaluate(() => window.fx?.state());
      expect(state?.running).toBe(false);
      expect(state?.reason ?? '').not.toBe('');
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatch(/^info: \[fx\] Effects are off: [a-z]/);
      expect(errors).toEqual([]);
    });
  }

  test('with reduced motion on at load: the body is the same, the effect is off, and it is the visitor’s to start', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await before(page);
    const { logs, errors } = await openFx(page, 'light.html', 'snow', { expect: 'decided' });
    await frames(page, 10);
    expect(await unchanged(page)).toEqual({ same: true, canvases: 0, marks: 0, sheets: 0 });
    expect(await page.evaluate(() => window.fx?.state())).toEqual({
      effect: 'snow',
      on: false,
      running: false,
      reason: null,
    });
    // Nothing is wrong, so nothing is said: the line is for a browser that cannot, and this one can.
    expect(logs).toEqual([]);
    // The visitor's own press starts it.
    await page.evaluate(() => window.fx?.on());
    expect(await page.evaluate(() => window.fx?.state().running)).toBe(true);
    expect(await canvases(page)).toBe(1);
    expect(errors).toEqual([]);
  });

  // plans/quiet-effects.md, criterion 4: a still effect has no motion of its own, so it starts on under reduced motion,
  // and Dappled shade, which moves, starts off as Snow does.
  for (const id of ['shadows', 'paper'] as const) {
    test(`with reduced motion on at load: ${id} is still, so it starts on and draws`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const { errors } = await openFx(page, 'light.html', id);
      expect(await page.evaluate(() => window.fx?.state())).toEqual({
        effect: id,
        on: true,
        running: true,
        reason: null,
      });
      expect(await canvases(page)).toBe(1);
      expect(errors).toEqual([]);
    });
  }

  test('with reduced motion on at load: dapple moves, so it starts off and the page is untouched', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await before(page);
    const { errors } = await openFx(page, 'light.html', 'dapple', { expect: 'decided' });
    await frames(page, 10);
    expect(await unchanged(page)).toEqual({ same: true, canvases: 0, marks: 0, sheets: 0 });
    expect(await page.evaluate(() => window.fx?.state().on)).toBe(false);
    expect(errors).toEqual([]);
  });

  // plans/scroll-stretch.md, criterion 7: Scroll stretch moves with the scroll, so it starts off under reduced motion.
  test('with reduced motion on at load: stretch moves, so it starts off and the page is untouched', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await before(page);
    const { errors } = await openFx(page, 'light.html', 'stretch', { expect: 'decided' });
    await frames(page, 10);
    expect(await unchanged(page)).toEqual({ same: true, canvases: 0, marks: 0, sheets: 0 });
    expect(await page.evaluate(() => window.fx?.state().on)).toBe(false);
    expect(errors).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ criterion 5: root

test.describe('data-fx-root', () => {
  test('wraps only the main: every node outside it is the same node, and it is clickable only once effects are off', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        const root = document.querySelector('main');
        const outside = Array.from(document.body.querySelectorAll('*')).filter((e) => !root?.contains(e) && e !== root);
        const w = window as unknown as Record<string, unknown>;
        w.__outside = outside;
        w.__attrs = outside.map((e) =>
          e
            .getAttributeNames()
            .map((n) => `${n}=${e.getAttribute(n)}`)
            .join(' '),
        );
        w.__main = root;
        w.__mainHtml = root?.innerHTML;
        w.outsideClicks = 0;
        w.fixedClicks = 0;
        document.getElementById('outside')?.addEventListener('click', () => (w.outsideClicks as number)++);
        document.getElementById('outside-fixed')?.addEventListener('click', () => (w.fixedClicks as number)++);
      });
    });
    const { errors } = await openFx(page, 'root.html', 'ripples');
    const on = await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      const outside = w.__outside as Element[];
      const root = w.__main as Element;
      const now = Array.from(document.body.querySelectorAll('*')).filter((e) => !root.contains(e) && e !== root);
      const added = now
        .filter((e) => !outside.includes(e))
        .map((e) => `${e.localName}[${e.getAttribute('data-htmlgpu-fx')}]`);
      return {
        everyOutsideNodeStillThere: outside.every((e) => e.isConnected),
        sameOrder: outside.every((e, i) => now.filter((n) => outside.includes(n))[i] === e),
        // The attributes of every node outside, as they were (the layout div holds the canvas now, but its own attributes are unchanged).
        attrs: outside.map((e) =>
          e
            .getAttributeNames()
            .map((n) => `${n}=${e.getAttribute(n)}`)
            .join(' '),
        ),
        was: w.__attrs as string[],
        added,
        sameMain: document.querySelector('[data-htmlgpu-fx="page"] main') === root,
        // The one change inside the root: a fixed element carries the attribute that says it is held in place (src/canvas/pins.ts).
        mainContent: root.innerHTML.replace(/ data-htmlgpu-fx-pin="\d+"/g, '') === w.__mainHtml,
        pinned: document.getElementById('inside-fixed')?.hasAttribute('data-htmlgpu-fx-pin'),
        // What is not the root's, and is wrapped: nothing: the header is still in the body, not in the canvas.
        headerInCanvas: document.querySelector('[data-htmlgpu-fx="page"] header') !== null,
        asideInCanvas: document.querySelector('[data-htmlgpu-fx="page"] aside') !== null,
        htmlMarked: document.documentElement.hasAttribute('data-htmlgpu-fx'),
        bodyOverflow: getComputedStyle(document.body).overflowY,
        canvasBox: (() => {
          const r = document.querySelector('canvas[data-htmlgpu-fx="canvas"]')?.getBoundingClientRect();
          return r ? [r.x, r.y, r.width, r.height] : null;
        })(),
      };
    });
    expect(on.everyOutsideNodeStillThere).toBe(true);
    expect(on.sameOrder).toBe(true);
    expect(on.attrs).toEqual(on.was);
    expect(
      on.added,
      'nodes outside the root that were not there before: the canvas, and the container the root now sits in',
    ).toEqual(['canvas[canvas]', 'div[page]']);
    expect(on.sameMain && on.mainContent).toBe(true);
    expect(on.pinned).toBe(true);
    expect([on.headerInCanvas, on.asideInCanvas]).toEqual([false, false]);
    // What is outside the root is not wholly untouched: `html` is marked, and the body stops scrolling. Held as recorded.
    expect(on.htmlMarked).toBe(true);
    expect(on.bodyOverflow).toBe('hidden');
    // The canvas is the whole window, whatever the root's size (Chris, 2026-11-28).
    expect(on.canvasBox).toEqual([0, 0, 1280, 800]);

    // The clickable thing outside the root, in the page's flow, is covered by the full-window canvas: a mouse click
    // reaches the root's content and not the button. Keyboard focus and Enter still reach it. A button that is itself
    // positioned (the fixed header's) is painted above the canvas and works. This is why the readme says that
    // anything the visitor must click has to be inside the root.
    const centre = async (id: string) =>
      page.evaluate((i) => {
        const b = document.getElementById(i)?.getBoundingClientRect();
        if (!b) throw new Error(`no #${i}`);
        return [b.x + b.width / 2, b.y + b.height / 2] as const;
      }, id);
    const clicks = () =>
      page.evaluate(() => (window as unknown as { outsideClicks: number; fixedClicks: number }).outsideClicks);
    const fixedClicks = () => page.evaluate(() => (window as unknown as { fixedClicks: number }).fixedClicks);
    const [ox, oy] = await centre('outside');
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.localName, [ox, oy])).not.toBe('button');
    await page.mouse.click(ox, oy);
    await frames(page, 3);
    expect(await clicks(), 'clicks on the button outside the root, effects on').toBe(0);
    await page.evaluate(() => document.getElementById('outside')?.focus());
    await page.keyboard.press('Enter');
    expect(await clicks(), 'the same button by keyboard, effects on').toBe(1);
    const [fx, fy] = await centre('outside-fixed');
    await page.mouse.click(fx, fy);
    expect(await fixedClicks(), 'clicks on a fixed button outside the root, effects on').toBe(1);

    await page.evaluate(() => window.fx?.off());
    await page.mouse.click(ox, oy);
    expect(await clicks(), 'clicks on the button outside the root, effects off').toBe(2);
    // Off puts everything back: the main is where it was, and nothing is marked.
    expect(
      await page.evaluate(() => {
        const w = window as unknown as Record<string, unknown>;
        const outside = w.__outside as Element[];
        const now = Array.from(document.body.querySelectorAll('*')).filter(
          (e) => !(w.__main as Element).contains(e) && e !== w.__main,
        );
        return {
          same: now.length === outside.length && now.every((e, i) => e === outside[i]),
          marks: document.querySelectorAll('[data-htmlgpu-fx]').length,
          html: document.documentElement.hasAttribute('data-htmlgpu-fx'),
          mainParent: (w.__main as Element).parentElement?.className,
        };
      }),
    ).toEqual({ same: true, marks: 0, html: false, mainParent: 'layout' });
    expect(errors).toEqual([]);
  });

  test('a root that matches nothing wraps nothing, and says so', async ({ page }) => {
    const { logs } = await arm(page);
    await page.route('**/fixtures/root.html*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll('data-fx-root="main"', 'data-fx-root="#nope"');
      await route.fulfill({ response, body });
    });
    await page.goto('/fixtures/root.html?fx=ripples');
    await decided(page);
    expect(await canvases(page)).toBe(0);
    expect(logs).toEqual(['warning: [fx] data-fx-root="#nope" matches nothing; the effect does not start.']);
  });
});

// --------------------------------------------------------------------------------------------- criterion 6: the control

test.describe('data-fx-control', () => {
  async function watchEvents(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const w = window as unknown as { events: unknown[] };
      w.events = [];
      document.addEventListener('fx:state', (e) => w.events.push((e as CustomEvent).detail));
    });
  }
  const aria = (page: Page) => page.locator('#fx-toggle').getAttribute('aria-pressed');

  test('the page’s own button is hidden until effects can run, then toggles and says so with aria-pressed', async ({
    page,
  }) => {
    await watchEvents(page);
    const { logs, errors } = await arm(page);
    await page.goto('/fixtures/control.html?fx=snow');
    // The button is in the page's HTML hidden, and the script shows it only once effects can run.
    await page.waitForFunction(() => window.fx?.state().running === true);
    await page.locator('#fx-toggle:not([hidden])').waitFor();
    expect(await aria(page)).toBe('true');
    expect(await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"] #fx-toggle') !== null)).toBe(
      true,
    );

    // A real press by the mouse, on a control that is drawn in the canvas.
    await page.locator('#fx-toggle').click();
    await page.waitForFunction(() => window.fx?.state().on === false && window.fx.state().running === false);
    expect(await aria(page)).toBe('false');
    expect(await canvases(page)).toBe(0);
    await page.locator('#fx-toggle').click();
    await page.waitForFunction(() => window.fx?.state().running === true);
    expect(await aria(page)).toBe('true');
    expect(await canvases(page)).toBe(1);

    // And by keyboard.
    await page.locator('#fx-toggle').focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.fx?.state().on === false);
    expect(await aria(page)).toBe('false');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => window.fx?.state().running === true);
    expect(await aria(page)).toBe('true');

    // window.fx and the event: each change of state is announced with the state that `state()` then gives.
    await page.evaluate(() => window.fx?.off());
    expect(await page.evaluate(() => window.fx?.state())).toEqual({
      effect: 'snow',
      on: false,
      running: false,
      reason: null,
    });
    await page.evaluate(() => window.fx?.toggle());
    expect(await page.evaluate(() => window.fx?.state())).toEqual({
      effect: 'snow',
      on: true,
      running: true,
      reason: null,
    });
    await page.evaluate(() => window.fx?.on());
    const events = await page.evaluate(() => (window as unknown as { events: unknown[] }).events);
    expect(events.at(0)).toEqual({ effect: 'snow', on: true, running: true, reason: null });
    expect(events.at(-1)).toEqual(await page.evaluate(() => window.fx?.state()));
    // Every one is a change, and there are no repeats.
    expect(events.length).toBeGreaterThanOrEqual(7);
    for (let i = 1; i < events.length; i++) expect(JSON.stringify(events[i])).not.toBe(JSON.stringify(events[i - 1]));
    expect(logs).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('ten quick presses leave one canvas, and nine leave none', async ({ page }) => {
    const { errors } = await openFx(page, 'control.html', 'caustics');
    await page.locator('#fx-toggle:not([hidden])').waitFor();
    await page.evaluate(() => {
      const b = document.getElementById('fx-toggle');
      for (let i = 0; i < 10; i++) b?.click();
    });
    await page.waitForFunction(
      () => window.fx?.state().running === true && document.querySelectorAll('canvas[data-htmlgpu-fx]').length === 1,
    );
    await frames(page, 5);
    expect(await canvases(page)).toBe(1);
    expect(await aria(page)).toBe('true');
    await page.evaluate(() => {
      const b = document.getElementById('fx-toggle');
      for (let i = 0; i < 9; i++) b?.click();
    });
    await page.waitForFunction(() => window.fx?.state().on === false && window.fx.state().running === false);
    await frames(page, 5);
    expect(await canvases(page)).toBe(0);
    expect(await aria(page)).toBe('false');
    expect(errors).toEqual([]);
  });

  for (const { piece, script } of REMOVALS) {
    test(`without ${piece}: the button stays hidden, with no aria-pressed`, async ({ page }) => {
      await page.addInitScript(script);
      await watchEvents(page);
      const { logs } = await openFx(page, 'control.html', 'snow', { expect: 'decided' });
      await frames(page, 10);
      expect(await page.locator('#fx-toggle').getAttribute('hidden')).not.toBeNull();
      expect(await aria(page)).toBeNull();
      expect(await page.locator('#fx-toggle').isVisible()).toBe(false);
      expect(await page.evaluate(() => window.fx?.state().reason ?? '')).not.toBe('');
      expect(logs).toHaveLength(1);
    });
  }
});

// ---------------------------------------------------------------------------------------------------- criterion 7: off

test.describe('off puts the page back', () => {
  test('five turns leave the node order, scroll place and focus as they were, with one canvas and no listener behind', async ({
    page,
  }) => {
    // A count of the listeners that stand on `window`, `document` and media queries: the ones a wrap would add and might
    // leave. The page's own scroll listener is among them, and stays.
    await page.addInitScript(() => {
      const table = new Map<EventTarget, Map<string, Set<unknown>>>();
      const track = (t: unknown) =>
        t === window || t === document || (typeof MediaQueryList !== 'undefined' && t instanceof MediaQueryList);
      const key = (type: string, o: unknown) =>
        `${type}:${typeof o === 'object' ? Boolean((o as { capture?: boolean } | null)?.capture) : Boolean(o)}`;
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const add = EventTarget.prototype.addEventListener;
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const remove = EventTarget.prototype.removeEventListener;
      EventTarget.prototype.addEventListener = function (
        type: string,
        fn: EventListenerOrEventListenerObject | null,
        o?: boolean | AddEventListenerOptions,
      ) {
        if (track(this) && fn && !(typeof o === 'object' && o.once)) {
          const m = table.get(this) ?? new Map<string, Set<unknown>>();
          table.set(this, m);
          const s = m.get(key(type, o)) ?? new Set<unknown>();
          m.set(key(type, o), s);
          s.add(fn);
          // A listener added with an AbortSignal (as the wrap's are) goes when the signal aborts.
          if (typeof o === 'object' && o.signal) o.signal.addEventListener('abort', () => s.delete(fn), { once: true });
        }
        return add.call(this, type, fn, o);
      };
      EventTarget.prototype.removeEventListener = function (
        type: string,
        fn: EventListenerOrEventListenerObject | null,
        o?: boolean | EventListenerOptions,
      ) {
        table.get(this)?.get(key(type, o))?.delete(fn);
        return remove.call(this, type, fn, o);
      };
      (window as unknown as { listeners: () => number }).listeners = () => {
        let n = 0;
        table.forEach((m) => m.forEach((s) => (n += s.size)));
        return n;
      };
    });
    const { errors } = await openFx(page, 'light.html', 'caustics');
    const listeners = () => page.evaluate(() => (window as unknown as { listeners: () => number }).listeners());
    const standingOn = await listeners();

    await page.evaluate(() => window.fx?.off());
    await page.evaluate(() => {
      window.scrollTo(0, 400);
      document.getElementById('name')?.focus();
      (window as unknown as { before: Node[] }).before = Array.from(document.body.childNodes);
    });
    const standingOff = await listeners();

    const onCounts: number[] = [];
    const offCounts: number[] = [];
    for (let turn = 1; turn <= 5; turn++) {
      await page.evaluate(() => window.fx?.on());
      expect(await canvases(page), `canvases on turn ${turn}`).toBe(1);
      // The wrap's sheet, and the one that holds the fixed header in place (made once an element is pinned).
      expect(await page.evaluate(() => document.adoptedStyleSheets.length), `style sheets on turn ${turn}`).toBe(2);
      if (turn === 1) {
        // Carried in: the scroll place is the container's, and the focus is still on the field.
        expect(await container(page).top()).toBe(400);
        expect(await page.evaluate(() => document.activeElement?.id)).toBe('name');
      }
      const on = await listeners();
      onCounts.push(on);
      expect(on, `listeners standing, on, turn ${turn}`).toBe(standingOn);
      await page.evaluate(() => window.fx?.off());
      expect(await canvases(page), `canvases off turn ${turn}`).toBe(0);
      const off = await listeners();
      offCounts.push(off);
      expect(off, `listeners standing, off, turn ${turn}`).toBe(standingOff);
    }
    console.log(
      `listeners: ${standingOn} on at the start, ${standingOff} off, ${onCounts.join(', ')} on and ${offCounts.join(', ')} off in turns 1 to 5`,
    );
    const after = await page.evaluate(() => {
      const before = (window as unknown as { before: Node[] }).before;
      const now = Array.from(document.body.childNodes);
      return {
        same: now.length === before.length && now.every((n, i) => n === before[i]),
        scroll: window.scrollY,
        focused: document.activeElement?.id,
        marks: document.querySelectorAll('[data-htmlgpu-fx]').length,
        html: document.documentElement.hasAttribute('data-htmlgpu-fx'),
        sheets: document.adoptedStyleSheets.length,
      };
    });
    expect(after).toEqual({ same: true, scroll: 400, focused: 'name', marks: 0, html: false, sheets: 0 });
    expect(errors).toEqual([]);
  });
});

// ----------------------------------------------------------------------------------------------- criterion 8: settings

test.describe('settings attributes', () => {
  /** The flakes a snow file made, read from the size of the buffer it gave the GPU (the drop-in has no test API). */
  async function flakeBuffers(page: Page, query: string): Promise<{ sizes: number[]; warnings: string[] }> {
    await page.addInitScript(() => {
      const w = window as unknown as { buffers: number[] };
      w.buffers = [];
      // eslint-disable-next-line @typescript-eslint/unbound-method
      const create = GPUDevice.prototype.createBuffer;
      GPUDevice.prototype.createBuffer = function (descriptor: GPUBufferDescriptor) {
        w.buffers.push(descriptor.size);
        return create.call(this, descriptor);
      };
    });
    const { logs } = await arm(page);
    const warnings: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'warning') warnings.push(m.text());
    });
    await page.goto(`/fixtures/light.html?fx=snow${query}`);
    await page.waitForFunction(() => window.fx?.state().running === true);
    await frames(page, 5);
    expect(logs.filter((l) => l.startsWith('error'))).toEqual([]);
    return { sizes: await page.evaluate(() => (window as unknown as { buffers: number[] }).buffers), warnings };
  }

  test('with no attribute the flakes are the default, a valid value changes them, and a value out of range is clamped', async ({
    page,
    browser,
  }) => {
    // At 1280 by 800 the count is the setting itself.
    const none = await flakeBuffers(page, '');
    expect(none.sizes).toContain(FLAKES * FLAKE_BYTES);
    expect(none.warnings).toEqual([]);

    const cases: [string, number][] = [
      ['&data-flakes=900', 900],
      ['&data-flakes=99999', FLAKES_MAX],
      ['&data-flakes=-5', FLAKES_MIN],
      ['&data-flakes=1234', 1200],
    ];
    for (const [query, count] of cases) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const fresh = await context.newPage();
      const made = await flakeBuffers(fresh, query);
      expect(made.sizes, `${query}: a buffer of ${count} flakes`).toContain(count * FLAKE_BYTES);
      if (count !== FLAKES) expect(made.sizes, `${query}: and not the default's`).not.toContain(FLAKES * FLAKE_BYTES);
      expect(made.warnings, query).toEqual([]);
      await context.close();
    }
  });

  test('an unknown name warns once and changes nothing, and so does a value that is not a number', async ({
    page,
    browser,
  }) => {
    const unknown = await flakeBuffers(page, '&data-wobble=3');
    expect(unknown.sizes).toContain(FLAKES * FLAKE_BYTES);
    expect(unknown.warnings).toEqual(['[fx] fx-snow.js has no setting called data-wobble; it is ignored.']);
    expect(unknown.warnings).toHaveLength(1);

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const text = await context.newPage();
    const nan = await flakeBuffers(text, '&data-flakes=lots');
    expect(nan.sizes).toContain(FLAKES * FLAKE_BYTES);
    expect(nan.warnings).toEqual(['[fx] data-flakes="lots" is not a number; it is ignored.']);
    await context.close();
  });

  // plans/scroll-stretch.md, criterion 6: the bend is no longer a Ripples setting, so data-bend is an unknown name.
  test('data-bend on fx-ripples.js is warned of once and ignored', async ({ page }) => {
    const { logs, errors } = await openFx(page, 'light.html', 'ripples', { query: '&data-bend=2' });
    await frames(page, 5);
    const seen = logs.filter((l) => l.includes('data-bend'));
    expect(seen).toEqual(['warning: [fx] fx-ripples.js has no setting called data-bend; it is ignored.']);
    expect(errors).toEqual([]);
  });
});

// -------------------------------------------------------------------------------------------- criterion 9: ground and light

test.describe('the lit effects, through the drop-in files, on a light and a dark ground', () => {
  test.use({ deviceScaleFactor: 2 });
  const view: CssRect[] = [{ x: 0, y: 0, width: 1280, height: 800 }];

  const grounds = {
    'light.html': {
      ground: [255, 255, 255] as [number, number, number],
      floor: true,
      text: luminanceFloor('#000000', 7),
      slab: luminanceFloor('#000000', 3),
    },
    'dark.html': {
      ground: [...parseHex('#0f1a24')] as [number, number, number],
      floor: false,
      text: luminanceCap('#f2efe6', 7),
      slab: luminanceCap('#d8dee6', 3),
    },
  } as const;

  for (const fixture of ['light.html', 'dark.html'] as const) {
    for (const id of LIT) {
      test(`${fixture} with ${id}: changes the ground, keeps text at 7:1 within 5 px and a slab's edge at 3:1`, async ({
        page,
      }) => {
        test.setTimeout(150_000);
        const g = grounds[fixture];
        // The plain picture is the same page at rest in the canvas: Ripples, with nothing pressed. A page in the canvas
        // is laid out a little differently from the plain page (see the host-page tests), so the plain page is not the
        // comparison; the page in the canvas is.
        await openFx(page, fixture, 'ripples');
        await frames(page, 5);
        const plain = await shot(page);

        await page.goto(`/fixtures/${fixture}?fx=${id}`);
        await page.waitForFunction(() => window.fx?.state().running === true && window.__first !== undefined);
        // Godrays' light is at the pointer, and a pointer over a card is behind a slab: put it on open ground.
        await page.mouse.move(1100, 650);
        const stir = async () => {
          if (id === 'smoke' || id === 'water') {
            for (let i = 0; i < 6; i++) await page.mouse.move(300 + i * 90, 150 + (i % 2) * 60);
          }
          await frames(page, 20);
        };

        // Wait for the effect to show: a picture that differs from the plain one by enough.
        let lit = await shot(page);
        let d = await diff(page, plain, lit);
        const changed = () => (g.floor ? d.maxDelta >= 8 : d.count > 2000);
        for (let attempt = 0; attempt < 40 && !changed(); attempt++) {
          await stir();
          lit = await shot(page);
          d = await diff(page, plain, lit);
        }
        expect(changed(), `the ground changed: ${d.maxDelta} levels at most, ${d.count} pixels`).toBe(true);

        // Then held to the contrast, as drawn, over several pictures of the moving effect.
        // The blocks the page draws edges for: cards, the field and buttons, and the aside and header with their borders.
        const slabs = await rectsOf(page, '.card, input, button, aside, header');
        let worstText = g.floor ? 1 : 0;
        let worstEdge = g.floor ? 1 : 0;
        let overText = 0;
        let overEdge = 0;
        let checked = 0;
        let checkedEdge = 0;
        let biggest = d.maxDelta;
        for (let sample = 0; sample < 4; sample++) {
          if (sample > 0) {
            await stir();
            lit = await shot(page);
            biggest = Math.max(biggest, (await diff(page, plain, lit)).maxDelta);
          }
          const r = await capReport(page, plain, lit, {
            rects: view,
            scale: 2,
            ground: g.ground,
            cap: g.text,
            reach: 5,
            slabs,
            floor: g.floor,
          });
          const e = await slabEdgeReport(page, plain, lit, {
            slabs,
            scale: 2,
            ground: g.ground,
            cap: g.slab,
            reach: 2,
            floor: g.floor,
          });
          overText += r.over;
          overEdge += e.over;
          checked = Math.min(sample === 0 ? Infinity : checked, r.checked);
          checkedEdge = Math.min(sample === 0 ? Infinity : checkedEdge, e.checked);
          worstText = g.floor ? Math.min(worstText, r.worst) : Math.max(worstText, r.worst);
          worstEdge = g.floor ? Math.min(worstEdge, e.worst) : Math.max(worstEdge, e.worst);
        }
        console.log(
          `${fixture} ${id}: largest change ${biggest} levels; near text ${checked} pixels checked, ${g.floor ? 'darkest' : 'brightest'} ${worstText.toFixed(4)} (${g.floor ? 'floor' : 'cap'} ${g.text.toFixed(4)}); beside a slab ${checkedEdge} checked, ${worstEdge.toFixed(4)} (${g.slab.toFixed(4)})`,
        );
        expect(checked, 'ground pixels near text that were checked').toBeGreaterThan(2000);
        // On a dark ground Godrays keeps the exemption Chris gave it (2026-11-28): its light is at the mouse, and not
        // dimmed beside text. On a light ground it is capped as the others are.
        if (fixture === 'dark.html' && id === 'godrays')
          expect(overText, 'the exemption: light let through beside text').toBeGreaterThan(0);
        else
          expect(
            overText,
            `pixels near text past the 7:1 limit ${g.text.toFixed(4)} (worst ${worstText.toFixed(4)})`,
          ).toBe(0);
        expect(checkedEdge, 'ground pixels beside a slab that were checked').toBeGreaterThan(200);
        expect(
          overEdge,
          `pixels beside a slab past the 3:1 limit ${g.slab.toFixed(4)} (worst ${worstEdge.toFixed(4)})`,
        ).toBe(0);
      });
    }
  }
});

// ------------------------------------------------------------------------------------------ criterion 10: gradient ground

test.describe('a gradient on the body', () => {
  for (const { id, masked, label } of EFFECTS) {
    if (masked) {
      test(`${id} does not start, and says why once`, async ({ page }) => {
        const { logs, errors } = await openFx(page, 'gradient.html', id, { expect: 'decided' });
        await frames(page, 10);
        const state = await page.evaluate(() => window.fx?.state());
        expect(state?.running).toBe(false);
        expect(state?.reason).toMatch(/image or gradient/);
        expect(await canvases(page)).toBe(0);
        expect(await page.locator('[data-htmlgpu-fx]').count()).toBe(0);
        expect(logs).toEqual([
          `info: [fx] ${label} needs a plain background colour; this page has a gradient or image behind it.`,
        ]);
        expect(errors).toEqual([]);
      });
    } else {
      test(`${id} runs: it draws the page's own pixels`, async ({ page }) => {
        const { logs, errors } = await openFx(page, 'gradient.html', id);
        expect(await page.evaluate(() => window.fx?.state())).toEqual({
          effect: id,
          on: true,
          running: true,
          reason: null,
        });
        expect(await canvases(page)).toBe(1);
        expect(logs).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  }
});

// ------------------------------------------------------------------------------------------------ criterion 11: two files

test.describe('two drop-in scripts', () => {
  test('the second does nothing and warns', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(new URL(r.url()).pathname));
    const { logs, errors } = await openFx(page, 'two.html', 'ripples', { query: '&fx2=snow' });
    await frames(page, 10);
    // Both files were fetched (the page asked for them), and only the first ran.
    expect(requests).toContain('/dist/fx/fx-ripples.js');
    expect(requests).toContain('/dist/fx/fx-snow.js');
    expect(await page.evaluate(() => window.fx?.effect)).toBe('ripples');
    expect(await page.evaluate(() => window.fx?.state())).toEqual({
      effect: 'ripples',
      on: true,
      running: true,
      reason: null,
    });
    expect(await canvases(page)).toBe(1);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toBe('warning: [fx] An effect is already running on this page; fx-snow.js does nothing.');
    expect(errors).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------ criterion 12: the host page

test.describe('what a page loses when the effect is on, recorded (the readme’s "what breaks")', () => {
  /** Where things are on light.html, in the view. */
  const places = (page: Page) =>
    page.evaluate(() => {
      const top = (s: string) => Math.round(document.querySelector(s)?.getBoundingClientRect().top ?? Number.NaN);
      return {
        header: top('header'),
        aside: top('#aside'),
        headerPosition: getComputedStyle(document.querySelector('header') as Element).position,
        scrollY: window.scrollY,
        scrollEvents: (window as unknown as { scrollEvents: number }).scrollEvents,
      };
    });

  async function scrollBy(page: Page, y: number): Promise<void> {
    await page.mouse.move(400, 400);
    await page.mouse.wheel(0, y);
    await page.waitForFunction(
      (want) => (document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0) >= want,
      y,
    );
    await frames(page, 3);
  }

  /** The fixed header's top, and the page's scroll, read in one animation frame. */
  const headerTop = (page: Page) =>
    page.evaluate(() => Math.round(document.querySelector('header')?.getBoundingClientRect().top ?? Number.NaN));

  test('a fixed header stays pinned to the view, as on the plain page', async ({ page }) => {
    await openFx(page, 'light.html', 'ripples');
    expect((await places(page)).headerPosition).toBe('fixed');
    await scrollBy(page, 600);
    expect((await places(page)).headerPosition).toBe('fixed');
    // The container is its containing block, so it is held in place by cancelling the scroll (the CSS `translate`).
    expect(Math.abs(await headerTop(page))).toBeLessThanOrEqual(1);
    for (const at of [1, 350, 1700, 0]) {
      await container(page).to(at);
      await frames(page, 2);
      expect(Math.abs(await headerTop(page)), `at ${at}`).toBeLessThanOrEqual(1);
    }
    // The page's own transform is not touched: only `translate` is.
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('header') as Element).transform)).toBe(
      'none',
    );

    await page.evaluate(() => window.fx?.off());
    // Unwrapped, nothing of it is left on the header.
    expect(
      await page.evaluate(() => {
        const h = document.querySelector('header') as HTMLElement;
        return [h.getAttributeNames().filter((n) => n.startsWith('data-htmlgpu')), getComputedStyle(h).translate];
      }),
    ).toEqual([[], 'none']);
    await page.evaluate(() => window.scrollTo(0, 600));
    await frames(page, 3);
    expect((await places(page)).header).toBe(0);
  });

  test('a fixed header is held at the top in every frame of a wheel scroll', async ({ page }) => {
    await openFx(page, 'light.html', 'ripples');
    await page.mouse.move(400, 400);
    await page.evaluate(() => {
      const seen: { top: number; scroll: number }[] = [];
      (window as unknown as { seen: typeof seen }).seen = seen;
      const el = document.querySelector('[data-htmlgpu-fx="page"]') as HTMLElement;
      const tick = () => {
        seen.push({
          top: document.querySelector('header')?.getBoundingClientRect().top ?? Number.NaN,
          scroll: el.scrollTop,
        });
        requestAnimationFrame(tick);
      };
      tick();
    });
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 90);
      await frames(page, 2);
    }
    await page.waitForFunction(
      () => (document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0) >= 700,
    );
    const seen = await page.evaluate(() => (window as unknown as { seen: { top: number; scroll: number }[] }).seen);
    expect(new Set(seen.map((s) => Math.round(s.scroll))).size, 'frames at different places').toBeGreaterThan(3);
    for (const s of seen) expect(Math.abs(s.top), `at scroll ${s.scroll}`).toBeLessThanOrEqual(1);
  });

  test('a sticky aside still sticks', async ({ page }) => {
    await openFx(page, 'light.html', 'ripples');
    const at = (await places(page)).aside;
    await scrollBy(page, 600);
    expect((await places(page)).aside).toBe(at);
    expect(at).toBe(80);
  });

  test('a scroll listener on window stops firing, and window.scrollY stays 0, because the page scrolls inside the canvas', async ({
    page,
  }) => {
    await openFx(page, 'light.html', 'ripples');
    await scrollBy(page, 600);
    const on = await places(page);
    expect([on.scrollEvents, on.scrollY]).toEqual([0, 0]);
    // Even asked to, the window does not scroll.
    await page.evaluate(() => window.scrollTo(0, 300));
    await frames(page, 3);
    expect((await places(page)).scrollY).toBe(0);
    expect(await container(page).top()).toBe(600);

    await page.evaluate(() => window.fx?.off());
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.waitForFunction(() => (window as unknown as { scrollEvents: number }).scrollEvents > 0);
    expect((await places(page)).scrollY).toBe(500);
  });

  test('a <dialog> opened with showModal() is drawn, with its backdrop, and its buttons work', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFx(page, 'light.html', 'ripples');
    await container(page).to(700);
    await frames(page, 3);
    await page.locator('#open-dialog').click();
    expect(await page.evaluate(() => (document.getElementById('dialog') as HTMLDialogElement).open)).toBe(true);
    expect(await page.evaluate(() => document.querySelector(':modal')?.id)).toBe('dialog');
    await frames(page, 5);
    const dialog = (await rectsOf(page, '#dialog'))[0];
    const picture = await shot(page);
    // Drawn: inside, white; and the backdrop dims the white page around it (the browser's own, which is not white).
    const [inside, backdrop] = await patchMeans(
      page,
      picture,
      [
        [dialog.x + 6, dialog.y + 6],
        [640, 700],
      ],
      2,
      1,
    );
    expect(inside, 'inside the dialog').toBeGreaterThan(250);
    expect(backdrop, 'the backdrop beside it').toBeLessThan(245);
    // Used: its close button, clicked by the mouse, closes it.
    await page.locator('#close-dialog').click();
    expect(await page.evaluate(() => (document.getElementById('dialog') as HTMLDialogElement).open)).toBe(false);
  });

  test('a #section link scrolls the page to the section', async ({ page }) => {
    await openFx(page, 'light.html', 'ripples');
    await page.locator('header a[href="#s3"]').click();
    await page.waitForFunction(
      () => (document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0) > 1000,
    );
    const s3 = await page.evaluate(() =>
      Math.round(document.getElementById('s3')?.getBoundingClientRect().top ?? Number.NaN),
    );
    // The section is at the top of the view (give or take a pixel of rounding), the address has the hash, and the window did not move.
    expect(Math.abs(s3)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => location.hash)).toBe('#s3');
    expect((await places(page)).scrollY).toBe(0);
  });

  test('an address with #s3 on load opens the page at the section', async ({ page }) => {
    await openFx(page, 'light.html', 'ripples', { query: '#s3' });
    await page.waitForFunction(
      () => (document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0) > 1000,
    );
    const s3 = await page.evaluate(() =>
      Math.round(document.getElementById('s3')?.getBoundingClientRect().top ?? Number.NaN),
    );
    expect(Math.abs(s3)).toBeLessThanOrEqual(1);
  });

  test('body’s margin and padding are carried, so the content sits where the plain page puts it; `body > x` rules no longer match', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openFx(page, 'light.html', 'ripples');
    await page.evaluate(() => window.fx?.off());
    await page.addStyleTag({
      content:
        'body { margin: 24px; border-left: 6px solid #000; } @media (max-width: 900px) { body { margin: 10px 30px; padding-top: 40px; } }',
    });
    const measure = () =>
      page.evaluate(() => {
        const h1 = document.querySelector('h1')?.getBoundingClientRect();
        const end = document.getElementById('end')?.getBoundingClientRect();
        return {
          x: h1?.x ?? Number.NaN,
          y: h1?.y ?? Number.NaN,
          width: h1?.width ?? Number.NaN,
          footerRule: getComputedStyle(document.querySelector('footer') as Element).borderTopWidth,
          childSelector: document.querySelectorAll('body > header, body > .layout, body > footer').length,
          endX: end?.x ?? Number.NaN,
        };
      });
    const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), what).toBeLessThanOrEqual(1);
    const plain = await measure();
    // Plain: 24 (margin) + 6 (border) + 24 (the layout's own padding) from the left; 24 + 72 from the top.
    expect(plain).toMatchObject({ footerRule: '1px', childSelector: 3 });
    near(plain.x, 54, 'plain x');
    expect(plain.y).toBeGreaterThan(90);
    await page.evaluate(() => window.fx?.on());
    const wrapped = await measure();
    near(wrapped.x, plain.x, 'x');
    near(wrapped.y, plain.y, 'y');
    near(wrapped.width, plain.width, 'width');
    // The one known limit: a rule that says `body > footer` no longer matches, because the footer's parent is the wrapper.
    expect(wrapped.footerRule).toBe('0px');
    expect(wrapped.childSelector).toBe(0);
    // A media query that changes them is followed on resize.
    await page.evaluate(() => window.fx?.off());
    await page.setViewportSize({ width: 800, height: 800 });
    const narrow = await measure();
    near(narrow.x, 30 + 6 + 24, 'narrow plain x');
    await page.evaluate(() => window.fx?.on());
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.setViewportSize({ width: 800, height: 800 });
    await frames(page, 5);
    const narrowOn = await measure();
    near(narrowOn.x, narrow.x, 'narrow x');
    near(narrowOn.y, narrow.y, 'narrow y');
    // Off puts them back.
    await page.evaluate(() => window.fx?.off());
    expect(await measure()).toEqual(narrow);
  });

  test('a fixed element inside data-fx-root stays pinned too, and the one outside it was never moved', async ({
    page,
  }) => {
    await openFx(page, 'root.html', 'ripples');
    const top = () =>
      page.evaluate(() => ({
        inside: Math.round(document.getElementById('inside-fixed')?.getBoundingClientRect().top ?? Number.NaN),
        outside: Math.round(document.getElementById('outside-fixed')?.getBoundingClientRect().top ?? Number.NaN),
      }));
    const plain = await top();
    expect(plain.inside).toBe(100);
    for (const at of [200, 900, 0]) {
      await container(page).to(at);
      await frames(page, 2);
      const now = await top();
      expect(Math.abs(now.inside - 100), `inside at ${at}`).toBeLessThanOrEqual(1);
      expect(now.outside, `outside at ${at}`).toBe(plain.outside);
    }
  });
});

// A page that changes a style every frame: held to the frame gate's budget, by its method (smoke/frame-gate.ts), at
// 2560 by 1600. The change moves the aside's opacity and offset on every animation frame, so the page's observer finds
// the root changed each time and measures and uploads each frame.
test.describe('a page that changes a style every frame', () => {
  test.use({ viewport: { width: 2560, height: 1600 }, deviceScaleFactor: 1 });
  for (const id of ['ripples', 'caustics'] as const) {
    test(`${id}: frame gaps while the page restyles an element every frame`, async ({ page }) => {
      const { errors } = await openFx(page, 'light.html', id);
      await page.evaluate(() => {
        const aside = document.getElementById('aside') as HTMLElement;
        let i = 0;
        const tick = () => {
          i++;
          aside.style.opacity = String(0.85 + 0.15 * Math.abs(Math.sin(i / 17)));
          aside.style.transform = `translateX(${i % 5}px)`;
          requestAnimationFrame(tick);
        };
        tick();
      });
      await frames(page, 30);
      const still = await best(page, false);
      const scrolled = await best(page, true);
      console.log(`restyled every frame ${JSON.stringify({ id, still, scrolling: scrolled })}`);
      expect(errors).toEqual([]);
      expect(still.median, `${id} still: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(still.p95, `${id} still: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
      expect(scrolled.median, `${id} scrolling: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(scrolled.p95, `${id} scrolling: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
    });
  }
});

// ------------------------------------------------------------------------ a ground painted by a wrapper (covering-ground)

// plans/covering-ground.md: fixtures/sheet.html has a teal `body` and a white <main> over about 85% of the page, so the
// ground the page shows is the sheet's, not the body's. Read from the root and its ancestors alone, the drop-in took the
// ground to be teal, counted the whole sheet as one slab, and drew its opaque white over every flake.
test.describe('a ground painted by a wrapper, not by body (plans/covering-ground.md)', () => {
  test.use({ deviceScaleFactor: 1 });
  const MARK = 'data-htmlgpu-fx';
  const OPEN_WHITE: CssRect = { x: 620, y: 300, width: 620, height: 480 };
  const WHITE = 'rgb(255, 255, 255)';
  const CLEAR = 'rgba(0, 0, 0, 0)';

  /** What main and the page say of themselves, while the effect is on and after. */
  const sheetState = (page: Page) =>
    page.evaluate((mark) => {
      const main = document.querySelector('main');
      return {
        marked: Array.from(document.querySelectorAll(`[${mark}="ground"]`)).map((e) => e.localName),
        mainMark: main?.getAttribute(mark) ?? null,
        mainBackground: main ? getComputedStyle(main).backgroundColor : null,
        html: document.documentElement.getAttribute(mark),
        sheets: document.adoptedStyleSheets.length,
        anyMark: document.querySelectorAll(`[${mark}]`).length,
      };
    }, MARK);

  /** Pictures of the open white of the sheet until enough of it differs from `plain`, as snow's flakes make it; at most `seconds`. */
  async function flakesOver(page: Page, plain: Buffer, seconds = 14): Promise<number> {
    let differing = 0;
    for (let i = 0; i < seconds * 2 && differing <= 200; i++) {
      await page.waitForTimeout(500);
      differing = (await regionDiff(page, plain, await shot(page), [OPEN_WHITE], 0, 1)).differing;
    }
    return differing;
  }

  test('criterion 2: snow over a white sheet on a teal body draws flakes over the open white, and leaves the text as it is', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openFx(page, 'sheet.html', 'ripples');
    await frames(page, 5);
    const plain = await shot(page);
    const { logs, errors } = await openFx(page, 'sheet.html', 'snow');
    await page.mouse.move(1200, 120);
    const differing = await flakesOver(page, plain);
    console.log(`sheet.html snow: ${differing} pixels differ from the plain page in the open white`);
    expect(differing, 'pixels of the sheet’s open white that snow changed').toBeGreaterThan(200);
    // The text on the sheet keeps its 7:1: black, drawn exactly as the plain page draws it. (Snow is not capped beside
    // text as the lit effects are, so the ground beside a letter is not held; the letters are.)
    const lit = await shot(page);
    const text = await textOnGround(page, plain, lit, [[0, 0, 0]], await rectsOf(page, '.card, input, button'), 1);
    expect(text.text, 'black text pixels on the sheet').toBeGreaterThan(500);
    expect(text.differing, `text pixels drawn differently (first at ${JSON.stringify(text.where)})`).toBe(0);
    expect(logs.filter((l) => !/images? come/.test(l))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('criterion 4: while it runs, main is marked as the ground and clear; turned off, no mark, no sheet, and main is white again', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __body: string }).__body = document.body.outerHTML;
      });
    });
    await openFx(page, 'sheet.html', 'snow');
    expect(await sheetState(page)).toMatchObject({
      marked: ['header', 'main', 'footer'],
      mainMark: 'ground',
      mainBackground: CLEAR,
      html: 'masked',
      sheets: 1,
    });
    await page.evaluate(() => window.fx?.off());
    await frames(page, 3);
    expect(await sheetState(page)).toEqual({
      marked: [],
      mainMark: null,
      mainBackground: WHITE,
      html: null,
      sheets: 0,
      anyMark: 0,
    });
    expect(
      await page.evaluate(() => document.body.outerHTML === (window as unknown as { __body: string }).__body),
      'the body is the same as it was',
    ).toBe(true);
    // And again: five turns leave nothing behind.
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => window.fx?.on());
      await frames(page, 2);
      expect((await sheetState(page)).marked).toEqual(['header', 'main', 'footer']);
      await page.evaluate(() => window.fx?.off());
      await frames(page, 2);
    }
    expect((await sheetState(page)).anyMark).toBe(0);
  });

  test('criterion 5: Ripples, which paints no ground of its own, leaves main its background, and the page at rest is the plain page', async ({
    page,
  }) => {
    await openFx(page, 'sheet.html', 'ripples');
    await frames(page, 5);
    const state = await sheetState(page);
    expect(state.mainBackground).toBe(WHITE);
    expect(state.html).toBe('on');
    const on = await shot(page);
    await page.evaluate(() => window.fx?.off());
    await frames(page, 5);
    const off = await shot(page);
    expectRest(await diff(page, off, on));
  });

  test('criterion 6: a main that the page replaces is marked within two frames, and flakes are drawn over it again', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await openFx(page, 'sheet.html', 'ripples', { query: '' });
    await frames(page, 5);
    const plain = await shot(page);
    // Counts animation frames from the page's start, and notes the frame the replacement was seen in and the frame the
    // new main was first found marked.
    await page.addInitScript(() => {
      let n = 0;
      let seen = -1;
      let marked = -1;
      const tick = () => {
        n++;
        const w = window as unknown as { swapped?: number; __swap: { seen: number; marked: number } };
        if (w.swapped !== undefined && seen < 0) seen = n;
        const el = document.getElementById('sheet');
        if (seen >= 0 && marked < 0 && el?.getAttribute('data-htmlgpu-fx') === 'ground') marked = n;
        w.__swap = { seen, marked };
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await openFx(page, 'sheet.html', 'snow', { query: '&swap' });
    await page.waitForFunction(() => (window as unknown as { swapped?: number }).swapped !== undefined, undefined, {
      timeout: 10_000,
    });
    await frames(page, 6);
    const swap = await page.evaluate(() => (window as unknown as { __swap: { seen: number; marked: number } }).__swap);
    console.log(`swap: replacement seen in frame ${swap.seen}, new main marked in frame ${swap.marked}`);
    expect(swap.marked, 'the new main was found marked').toBeGreaterThan(0);
    expect(swap.marked - swap.seen, 'frames from the replacement to its mark').toBeLessThanOrEqual(2);
    const state = await sheetState(page);
    expect(state.marked, 'one main marked, the old one gone, with the header and footer').toEqual([
      'header',
      'main',
      'footer',
    ]);
    expect(state.mainBackground).toBe(CLEAR);
    expect(await page.evaluate(() => window.fx?.state().running)).toBe(true);
    const differing = await flakesOver(page, plain);
    console.log(`sheet.html?swap snow: ${differing} pixels differ in the open white after the swap`);
    expect(differing, 'pixels of the new sheet’s open white that snow changed').toBeGreaterThan(200);
  });

  test('criterion 14, the nested case: a grey wrapper round the sheet is cleared too, and its margin is drawn grey, as the plain page draws it', async ({
    page,
  }) => {
    // The plain page: the grey is seen round the white sheet, and the header is teal.
    await openFx(page, 'sheet.html', 'ripples', { query: '&nested' });
    await page.evaluate(() => window.fx?.off());
    await frames(page, 5);
    const plain = await shot(page);
    const at: [number, number][] = [
      [30, 400],
      [640, 40],
      [640, 230],
    ];
    const [plainMargin, plainHeader] = await patchMeans(page, plain, at, 3, 1);
    expect(plainMargin, 'the grey margin on the plain page').toBeCloseTo(221, 0);

    await openFx(page, 'sheet.html', 'snow', { query: '&nested' });
    const state = await sheetState(page);
    expect(state.marked, 'the teal header, the grey wrapper, the sheet and the teal footer').toEqual([
      'header',
      'div',
      'main',
      'footer',
    ]);
    const lit = await shot(page);
    const [margin, header] = await patchMeans(page, lit, at, 3, 1);
    console.log(
      `sheet.html?nested snow: margin ${margin.toFixed(1)} (plain ${plainMargin.toFixed(1)}), header ${header.toFixed(1)}`,
    );
    // The margin is its own grey, as the plain page draws it (a flake may land on a patch: a few levels at most).
    expect(Math.abs(margin - plainMargin), 'the margin as drawn against the plain page, in levels').toBeLessThanOrEqual(
      3,
    );
    expect(margin, 'and not the sheet’s white').toBeLessThan(230);
    expect(header, 'the header as drawn').toBeCloseTo(plainHeader, -1);
    // The margin as a whole: a strip of it down the left, drawn grey but for flakes.
    const strip = await groundChange(page, plain, lit, {
      rects: [{ x: 0, y: 300, width: 40, height: 400 }],
      scale: 1,
      ground: [221, 221, 221],
    });
    expect(strip.count, 'the margin strip was read').toBeGreaterThan(1000);
    expect(strip.meanLuminance, 'the margin strip is grey, not white').toBeLessThan(0.85);
  });

  test('criterion 8: two pictures from other sites are counted in one line; a page with none says nothing', async ({
    page,
  }) => {
    const { logs } = await openFx(page, 'sheet.html', 'ripples');
    await frames(page, 5);
    expect(logs.filter((l) => /image/.test(l))).toEqual([
      'info: [fx] 2 images come from another site and are not drawn while the effect is on (the browser leaves them out of the canvas).',
    ]);
    const plain = await openFx(page, 'light.html', 'ripples');
    await frames(page, 5);
    expect(plain.logs.filter((l) => /image/.test(l))).toEqual([]);
  });
});

test.describe('bands of colour are marked with the carriers (plans/ground-map.md, part 2)', () => {
  const MARK = 'data-htmlgpu-fx';
  const BANDS = ['hero', 'grey', 'foot'];
  const CLEAR = 'rgba(0, 0, 0, 0)';

  /** Which ids are marked, each one's computed background, and the page's marks and sheets. */
  const bandState = (page: Page) =>
    page.evaluate((mark) => {
      const ids = ['hero', 'grey', 'foot', 'swapband', 'white'];
      return {
        marked: Array.from(document.querySelectorAll(`[${mark}="ground"]`)).map((e) => e.id),
        backgrounds: Object.fromEntries(
          ids.map((id) => {
            const el = document.getElementById(id);
            return [id, el ? getComputedStyle(el).backgroundColor : null];
          }),
        ),
        html: document.documentElement.getAttribute(mark),
        sheets: document.adoptedStyleSheets.length,
        anyMark: document.querySelectorAll(`[${mark}]`).length,
      };
    }, MARK);
  const markOf = (page: Page, id: string) =>
    page.evaluate(([i, mark]) => document.getElementById(i)?.getAttribute(mark) ?? null, [id, MARK]);

  test('criterion 11: while a masked effect runs the bands are marked and clear; off, every mark, the sheet and the clearing are gone and the page is the plain page', async ({
    page,
  }) => {
    await openFx(page, 'bands.html', 'ripples');
    await frames(page, 4);
    const own = (await bandState(page)).backgrounds;
    await page.evaluate(() => window.fx?.off());
    await frames(page, 4);
    const plain = await shot(page);

    await openFx(page, 'bands.html', 'snow');
    await frames(page, 4);
    const on = await bandState(page);
    expect(on.marked.filter((id) => id !== '')).toEqual(expect.arrayContaining(BANDS));
    expect(on.html).toBe('masked');
    for (const id of BANDS) expect(on.backgrounds[id], `${id} is cleared while a masked effect runs`).toBe(CLEAR);
    expect(on.backgrounds.white, 'a plain section is not a band').toBe(own.white);
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.fx?.off());
      await frames(page, 3);
      await page.evaluate(() => window.fx?.on());
      await frames(page, 3);
    }
    await page.evaluate(() => window.fx?.off());
    await frames(page, 4);
    const off = await bandState(page);
    expect(off).toEqual({ marked: [], backgrounds: own, html: null, sheets: 0, anyMark: 0 });
    expectRest(await diff(page, plain, await shot(page)));
  });

  for (const id of ['ripples', 'rain', 'stretch']) {
    test(`criterion 12: ${id}, which paints no ground of its own, clears no band`, async ({ page }) => {
      await openFx(page, 'bands.html', 'ripples');
      const own = (await bandState(page)).backgrounds;
      await page.evaluate(() => window.fx?.off());
      await frames(page, 4);
      const plain = await shot(page);
      await openFx(page, 'bands.html', id);
      await frames(page, 5);
      const state = await bandState(page);
      expect(state.html).toBe('on');
      expect(state.backgrounds, 'every band keeps its own background').toEqual(own);
      if (id !== 'rain') {
        const shown = await shot(page);
        await page.evaluate(() => window.fx?.off());
        await frames(page, 4);
        expectRest(await diff(page, await shot(page), shown));
        expectRest(await diff(page, plain, shown));
      }
    });
  }

  test('criterion 13, marking: a band the page adds is marked within two frames', async ({ page }) => {
    await page.addInitScript(() => {
      let n = 0;
      let seen = -1;
      let marked = -1;
      const tick = () => {
        n++;
        const w = window as unknown as { swapped?: number; __swap: { seen: number; marked: number } };
        if (w.swapped !== undefined && seen < 0) seen = n;
        const el = document.getElementById('swapband');
        if (seen >= 0 && marked < 0 && el?.getAttribute('data-htmlgpu-fx') === 'ground') marked = n;
        w.__swap = { seen, marked };
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await openFx(page, 'bands.html', 'snow', { query: '&swap' });
    expect((await bandState(page)).marked).not.toContain('swapband');
    await page.waitForFunction(() => (window as unknown as { swapped?: number }).swapped !== undefined, undefined, {
      timeout: 10_000,
    });
    await frames(page, 6);
    const swap = await page.evaluate(() => (window as unknown as { __swap: { seen: number; marked: number } }).__swap);
    console.log(`bands swap: new band added in frame ${swap.seen}, marked in frame ${swap.marked}`);
    expect(swap.marked, 'the new band was found marked').toBeGreaterThan(0);
    expect(swap.marked - swap.seen, 'frames from the addition to its mark').toBeLessThanOrEqual(2);
    const state = await bandState(page);
    expect(state.marked).toEqual(expect.arrayContaining([...BANDS, 'swapband']));
    expect(state.backgrounds.swapband).toBe(CLEAR);
    // Nothing is measured again once it is marked: the marks stand still.
    expect((await bandState(page)).marked).toEqual(state.marked);
    // And off puts the new band's own colour back.
    await page.evaluate(() => window.fx?.off());
    await frames(page, 4);
    const off = await bandState(page);
    expect(off.anyMark).toBe(0);
    expect(off.backgrounds.swapband).toBe('rgb(29, 107, 58)');
  });

  for (const variant of ['gradient', 'inset', 'radius']) {
    test(`criterion 13: with ?${variant} the hero is a card and is not marked; the grey section still is`, async ({
      page,
    }) => {
      const { errors } = await openFx(page, 'bands.html', 'snow', { query: `&${variant}` });
      await frames(page, 4);
      expect(await markOf(page, 'hero')).toBeNull();
      expect(await markOf(page, 'grey')).toBe('ground');
      expect(await markOf(page, 'foot')).toBe('ground');
      // A gradient is an image: its background colour is clear to begin with.
      if (variant !== 'gradient') expect((await bandState(page)).backgrounds.hero).not.toBe(CLEAR);
      expect(errors).toEqual([]);
    });
  }
});

// plans/ground-map.md, part 4: the shaders read the ground at each pixel. On fixtures/bands.html a dark hero (#0f1a24) fills a
// 1200 px column on a white page, a light grey section (#e4e7ea) holds white cards, a white section follows and a teal footer ends
// the page. The plain picture is the same page at rest in the canvas (Ripples, nothing pressed). A hero drawn in the page's white
// ground (the hole) reads as nearly every pixel of it changed and a mean luminance near 1, so each test asks for some change and
// for the rest to stay as dark as the hero is.
test.describe('the shaders read the ground at each pixel (plans/ground-map.md, part 4)', () => {
  test.use({ deviceScaleFactor: 1 });
  const HERO: [number, number, number] = [15, 26, 36];
  const GREY: [number, number, number] = [228, 231, 234];
  const WHITE: [number, number, number] = [255, 255, 255];

  const rectOf = async (page: Page, selector: string): Promise<CssRect> => (await rectsOf(page, selector))[0];
  async function scrollTo(page: Page, selector: string, at: number): Promise<void> {
    await page.evaluate(
      async ([sel, offset]) => {
        const box = document.querySelector<HTMLElement>('[data-htmlgpu-fx="page"]');
        const el = document.querySelector(sel);
        if (!box || !el) throw new Error('no page in the canvas');
        box.scrollTop += el.getBoundingClientRect().top - offset;
        for (let i = 0; i < 6; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
      },
      [selector, at] as [string, number],
    );
  }
  /** The same page at rest in the canvas, as the plain picture (the first view, or the white section scrolled to). */
  async function plainPicture(page: Page, whiteSection = false, query = ''): Promise<Buffer> {
    await openFx(page, 'bands.html', 'ripples', { query });
    await frames(page, 5);
    if (whiteSection) await scrollTo(page, '#white', 150);
    return shot(page);
  }

  test('criterion 6: snow over the hero draws flakes over its open ground, which stays the hero’s dark', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const plain = await plainPicture(page);
    const { logs, errors } = await openFx(page, 'bands.html', 'snow');
    await page.mouse.move(1200, 120);
    const hero = await rectOf(page, '#hero');
    let moved = await groundChange(page, plain, await shot(page), { rects: [hero], scale: 1, ground: HERO });
    for (let i = 0; i < 28 && moved.changed <= 200; i++) {
      await page.waitForTimeout(500);
      moved = await groundChange(page, plain, await shot(page), { rects: [hero], scale: 1, ground: HERO });
    }
    console.log(
      `bands snow: ${moved.changed} of ${moved.count} hero ground pixels differ, mean luminance ${moved.meanLuminance.toFixed(4)}`,
    );
    expect(moved.changed, 'hero ground pixels that snow changed').toBeGreaterThan(200);
    expect(
      moved.changed / moved.count,
      'the share of the hero’s ground changed: flakes, not a repainted hero',
    ).toBeLessThan(0.2);
    expect(moved.meanLuminance, 'the hero’s ground is still dark').toBeLessThan(0.1);
    expect(logs.filter((l) => !/images? come/.test(l))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('criterion 10: with caustics the hero’s open ground is drawn over, not left as a hole', async ({ page }) => {
    test.setTimeout(120_000);
    const plain = await plainPicture(page);
    await openFx(page, 'bands.html', 'caustics');
    await page.mouse.move(640, 250);
    await frames(page, 30);
    const hero = await rectOf(page, '#hero');
    const moved = await groundChange(page, plain, await shot(page), { rects: [hero], scale: 1, ground: HERO });
    console.log(
      `bands caustics: ${moved.changed} of ${moved.count} hero ground pixels differ, up ${moved.up}, mean luminance ${moved.meanLuminance.toFixed(4)}`,
    );
    expect(moved.changed, 'hero ground pixels the effect changed').toBeGreaterThan(1000);
    expect(moved.up, 'lightened, as a lit effect lightens a dark ground').toBeGreaterThanOrEqual(8);
    expect(moved.meanLuminance, 'and still dark: not the page’s white').toBeLessThan(0.2);
  });

  test('criterion 9, Shadows: a card on the grey band casts a shadow below it, none above, as on a light ground', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const plain = await plainPicture(page);
    await openFx(page, 'bands.html', 'shadows', { query: '&data-depth=16&data-strength=2' });
    await frames(page, 10);
    const lit = await shot(page);
    const card = await rectOf(page, '.card');
    const below: CssRect = { x: card.x, y: card.y + card.height, width: card.width, height: 14 };
    const above: CssRect = { x: card.x, y: card.y - 14, width: card.width, height: 12 };
    const under = await groundChange(page, plain, lit, { rects: [below], scale: 1, ground: GREY });
    const over = await groundChange(page, plain, lit, { rects: [above], scale: 1, ground: GREY });
    console.log(
      `bands shadows: below the card ${under.changed} of ${under.count} changed, down ${under.down}; above ${over.changed}`,
    );
    expect(under.down, 'the ground under the card is darkened').toBeLessThanOrEqual(-3);
    expect(under.up, 'and not lightened').toBeLessThanOrEqual(2);
    expect(under.changed, 'pixels of it changed').toBeGreaterThan(100);
    // (A soft shadow's edge can reach a pixel or two above; the brochure's "none above" is held to 5 CSS px of text, not here.)
    expect(over.changed, 'above the card hardly anything changed').toBeLessThanOrEqual(20);
    // The grey is not drawn as the page's white: the whole section's open ground stays grey but for the shadows.
    const grey = await rectOf(page, '#grey');
    const section = await groundChange(page, plain, lit, { rects: [grey], scale: 1, ground: GREY });
    expect(section.meanLuminance, 'the grey section keeps its ground').toBeLessThan(0.85);
    expect(section.changed / section.count, 'only the shadows changed').toBeLessThan(0.2);
  });

  test('criterion 9, Paper: the grain on the hero is a few levels at most, and the hero is not repainted', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const plain = await plainPicture(page);
    await openFx(page, 'bands.html', 'paper', { query: '&data-grain=2&data-fibres=2' });
    await frames(page, 10);
    const hero = await rectOf(page, '#hero');
    const moved = await groundChange(page, plain, await shot(page), { rects: [hero], scale: 1, ground: HERO });
    console.log(
      `bands paper: hero up ${moved.up}, down ${moved.down}, mean luminance ${moved.meanLuminance.toFixed(4)}`,
    );
    expect(Math.max(moved.up, -moved.down), 'the largest change to the hero’s ground, in levels').toBeLessThanOrEqual(
      8,
    );
    expect(Math.max(moved.up, -moved.down), 'the grain is there').toBeGreaterThanOrEqual(1);
    expect(moved.meanLuminance, 'the hero is not drawn white').toBeLessThan(0.1);
  });

  test('criterion 9, Dappled shade: sun on the hero, shade on the white page', async ({ page }) => {
    test.setTimeout(150_000);
    const plainTop = await plainPicture(page);
    await scrollTo(page, '#white', 150);
    const plainWhite = await shot(page);
    await openFx(page, 'bands.html', 'dapple', { query: '&data-strength=2' });
    await frames(page, 20);
    const hero = await rectOf(page, '#hero');
    const sun = await groundChange(page, plainTop, await shot(page), { rects: [hero], scale: 1, ground: HERO });
    await scrollTo(page, '#white', 150);
    await frames(page, 10);
    const white = await rectOf(page, '#white');
    const shade = await groundChange(page, plainWhite, await shot(page), {
      rects: [{ ...white, height: Math.min(white.height, 800 - white.y) }],
      scale: 1,
      ground: WHITE,
    });
    console.log(`bands dapple: hero up ${sun.up} down ${sun.down}; white down ${shade.down} up ${shade.up}`);
    expect(sun.up, 'sun lightens the hero').toBeGreaterThanOrEqual(8);
    expect(sun.down, 'and shades none of it').toBeGreaterThanOrEqual(-2);
    expect(sun.meanLuminance, 'the hero is not drawn white').toBeLessThan(0.2);
    expect(shade.down, 'shade darkens the white page').toBeLessThanOrEqual(-8);
    expect(shade.up, 'and lightens none of it').toBeLessThanOrEqual(2);
  });

  /** How many half-seconds to wait for flakes to show. */
  const POLL = 28;

  /** Snow pictures until the grey section's open ground shows enough flakes; at most POLL half-seconds. */
  async function snowOverGrey(page: Page, plain: Buffer) {
    const grey = await rectOf(page, '#grey');
    let moved = await groundChange(page, plain, await shot(page), { rects: [grey], scale: 1, ground: GREY });
    for (let i = 0; i < POLL && moved.changed <= 200; i++) {
      await page.waitForTimeout(500);
      moved = await groundChange(page, plain, await shot(page), { rects: [grey], scale: 1, ground: GREY });
    }
    return moved;
  }

  for (const variant of ['gradient', 'inset', 'radius']) {
    test(`criterion 13, drawing: with ?${variant} the hero is a card (snow stays off its face) and the grey band takes snow over its grey`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const plain = await plainPicture(page, false, `&${variant}`);
      const { logs, errors } = await openFx(page, 'bands.html', 'snow', { query: `&${variant}` });
      await page.mouse.move(1200, 120);
      const moved = await snowOverGrey(page, plain);
      const hero = await rectOf(page, '#hero');
      const face = { x: hero.x + 40, y: hero.y + 40, width: hero.width - 80, height: hero.height - 80 };
      const lit = await shot(page);
      const onFace = await regionDiff(page, plain, lit, [face], 0, 1, 2);
      console.log(
        `bands ?${variant} snow: grey ${moved.changed} of ${moved.count} changed, mean luminance ${moved.meanLuminance.toFixed(4)}; hero face ${onFace.differing} differ`,
      );
      expect(moved.changed, 'grey ground pixels that snow changed').toBeGreaterThan(200);
      expect(moved.changed / moved.count, 'flakes, not a repainted band').toBeLessThan(0.2);
      expect(moved.meanLuminance, 'the grey band is still grey').toBeLessThan(0.85);
      expect(onFace.differing, 'pixels of the hero card’s face that snow changed').toBeLessThanOrEqual(50);
      expect(await page.evaluate(() => window.fx?.state().running), 'effects are running').toBe(true);
      expect(
        logs.filter((l) => !/images? come/.test(l)),
        'no [fx] refusal line',
      ).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('criterion 13, drawing: with ?swap snow is drawn over the new band, which stays its own green', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const SWAP: [number, number, number] = [29, 107, 58];
    const waitSwap = () =>
      page.waitForFunction(() => (window as unknown as { swapped?: number }).swapped !== undefined, undefined, {
        timeout: 10_000,
      });
    await openFx(page, 'bands.html', 'ripples', { query: '&swap' });
    await waitSwap();
    await scrollTo(page, '#swapband', 100);
    await frames(page, 5);
    const plain = await shot(page);
    await openFx(page, 'bands.html', 'snow', { query: '&swap' });
    await waitSwap();
    await frames(page, 6);
    await scrollTo(page, '#swapband', 100);
    await page.mouse.move(1200, 120);
    const band = await rectOf(page, '#swapband');
    const area = { ...band, height: Math.min(band.height, 800 - band.y) };
    let moved = await groundChange(page, plain, await shot(page), { rects: [area], scale: 1, ground: SWAP });
    for (let i = 0; i < POLL && moved.changed <= 200; i++) {
      await page.waitForTimeout(500);
      moved = await groundChange(page, plain, await shot(page), { rects: [area], scale: 1, ground: SWAP });
    }
    console.log(
      `bands swap snow: ${moved.changed} of ${moved.count} new-band ground pixels differ, mean luminance ${moved.meanLuminance.toFixed(4)}`,
    );
    expect(moved.count, 'the new band’s open ground was read').toBeGreaterThan(10_000);
    expect(moved.changed, 'new-band ground pixels that snow changed').toBeGreaterThan(200);
    expect(moved.changed / moved.count, 'flakes, not a repainted band').toBeLessThan(0.2);
    expect(moved.meanLuminance, 'the band is still green, not the page’s white').toBeLessThan(0.25);
  });
});
