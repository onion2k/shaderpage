// Criteria 2 to 7, 10 and 11 of plans/shader-brochure.md, and the edge cases of turning the canvas on and off, in
// Chrome, headless, on this machine's GPU. Time is held (`?test`) and stepped; every control is worked as a user
// does it (mouse, keyboard, wheel), and a call to window.site is used only to move time and to read what was done.
import { expect, test, type Page } from '@playwright/test';
import { support } from '../src/canvas/support';
import {
  diff,
  effects,
  expectRest,
  REST,
  open,
  scrollRange,
  scrollTo,
  scrollTop,
  settle,
  shot,
  state,
  step,
  watchErrors,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const ALL = { drawableCanvas: true, updateElementGeometry: true, gpu: true, queueDraw: true };

function reasonWithout(piece: keyof typeof ALL): string {
  const result = support({ ...ALL, [piece]: false });
  if (result.ok) throw new Error('support said ok with a piece missing');
  return result.reason;
}

async function noSidewaysScroll(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-htmlgpu-fx="page"]') ?? document.documentElement;
    return el.scrollWidth <= el.clientWidth;
  });
}

/** The top of an element, relative to the top of the view. */
function topOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) throw new Error(`no ${s}`);
    return el.getBoundingClientRect().top;
  }, selector);
}

test.describe('criterion 2: a browser without a piece stays plain and says why', () => {
  const REMOVALS: { piece: keyof typeof ALL; script: () => void }[] = [
    {
      piece: 'drawableCanvas',
      script: () => {
        delete (HTMLCanvasElement.prototype as { content?: string }).content;
      },
    },
    {
      piece: 'updateElementGeometry',
      script: () => {
        delete (HTMLCanvasElement.prototype as { updateElementGeometry?: unknown }).updateElementGeometry;
      },
    },
    {
      piece: 'gpu',
      script: () => {
        delete (Navigator.prototype as { gpu?: unknown }).gpu;
      },
    },
    {
      piece: 'queueDraw',
      script: () => {
        delete (GPUQueue.prototype as { drawElementImageToTexture?: unknown }).drawElementImageToTexture;
      },
    },
  ];

  for (const { piece, script } of REMOVALS) {
    test(`without ${piece}`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.addInitScript(script);
      await open(page, { expect: 'plain' });

      const control = page.locator('#effects');
      await expect(control).toBeVisible();
      await expect(control).toBeDisabled();
      await expect(control).toHaveText('Effects: unavailable in this browser');
      await expect(page.locator('#effects-note')).toBeVisible();
      await expect(page.locator('#effects-note')).toHaveText(reasonWithout(piece));
      await expect(control).toHaveAttribute('aria-describedby', 'effects-note');

      const s = await state(page);
      expect(s.wrapped).toBe(false);
      expect(s.reason).toBe(reasonWithout(piece));
      expect(await page.locator('canvas').count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-htmlgpu-fx'))).toBe(false);

      await page.getByLabel('Your name').fill('Ada');
      await page.getByRole('button', { name: 'Say hello' }).click();
      await expect(page.getByRole('status')).toHaveText('Hello, Ada. Nothing was sent: this page has no server.');
      expect(errors).toEqual([]);
    });
  }
});

test.describe('criterion 3: with support the page is inside the canvas', () => {
  test('wrapped, the control reads on, no errors, and the shader compiles', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    expect((await state(page)).wrapped).toBe(true);
    expect((await state(page)).reason).toBeNull();
    await expect(page.locator('#effects')).toHaveText('Effects: on');
    await expect(page.locator('#effects')).toBeEnabled();
    expect(await page.locator('canvas').count()).toBe(1);
    expect(await page.locator('canvas > [data-htmlgpu-fx="page"] #site').count()).toBe(1);
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-htmlgpu-fx'))).toBe(true);
    expect(await page.locator('#effects-note').isVisible()).toBe(false);

    // The shader is compiled again here, by a device of the test's own, so that the claim does not rest on the code
    // being tested: a compile error in ripples.wgsl or common.wgsl is named by line.
    const messages = await page.evaluate(async () => {
      const path = '/src/fx/effects/ripples.ts';
      const { ripplesModule } = (await import(/* @vite-ignore */ path)) as { ripplesModule: { source: () => string } };
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('no adapter');
      const device = await adapter.requestDevice();
      const module = device.createShaderModule({ code: ripplesModule.source() });
      const info = await module.getCompilationInfo();
      device.destroy();
      return info.messages.map((m) => `${m.type} line ${m.lineNum}: ${m.message}`);
    });
    expect(messages).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('criterion 4: at rest, the canvas page is the plain page', () => {
  /** Rest, then the plain page of the same place: the picture with effects on, and the one with them off. */
  async function onAndOff(page: Page, where: 'the top' | 'half-way down') {
    await open(page);
    if (where === 'half-way down') {
      await scrollTo(page, Math.round((await scrollRange(page)) / 2));
      await step(page, 1);
    }
    const top = await scrollTop(page);
    const on = await shot(page);
    await effects(page, false);
    expect(await page.locator('canvas').count()).toBe(0);
    expect(Math.abs((await scrollTop(page)) - top)).toBeLessThanOrEqual(1);
    return { on, off: await shot(page) };
  }

  test('at the top of the page at ratio 2, exactly zero differing pixels', async ({ page }) => {
    const { on, off } = await onAndOff(page, 'the top');
    const d = await diff(page, on, off);
    expect(d, `differing pixels of ${d.width}x${d.height}, and the largest channel difference`).toMatchObject({
      count: 0,
      maxDelta: 0,
    });
  });

  test('half-way down, within the rest tolerance', async ({ page }) => {
    const { on, off } = await onAndOff(page, 'half-way down');
    expectRest(await diff(page, on, off));
  });

  test('the tolerance still catches what it is for: a ripple 0.35 s in, and a page 1 CSS px out of place', async ({
    page,
  }) => {
    await open(page);
    await page.mouse.move(640, 400);
    await settle(page);
    await step(page, 3);
    const rest = await shot(page);

    await page.mouse.click(1000, 300);
    await settle(page);
    await step(page, 0.35);
    const ripple = await diff(page, rest, await shot(page));
    expect(ripple.high, 'a ripple must be far over the 120 pixels the rest tolerance allows').toBeGreaterThan(
      REST.maxOverTwo * 20,
    );
    await step(page, 3);

    const at = await scrollTop(page);
    await scrollTo(page, at + 1);
    await step(page, 1);
    const out = await diff(page, rest, await shot(page));
    expect(out.high, 'a page 1 CSS px out must be far over the tolerance').toBeGreaterThan(REST.maxOverTwo * 20);
    expect(out.maxDelta).toBeGreaterThan(REST.maxLevels);
  });
});

test.describe('criterion 5: a press starts a ripple that expires', () => {
  test('differs at 0.35 s, and is the rest picture again after 2.2 s more', async ({ page }) => {
    await open(page);
    const rest = await shot(page);
    expect(await page.evaluate(() => document.elementFromPoint(1000, 300)?.className)).toBe('hero');
    await page.mouse.click(1000, 300);
    await settle(page);
    await step(page, 0.35);
    expect((await state(page)).ripples).toBeGreaterThanOrEqual(1);
    const mid = await shot(page);
    expect((await diff(page, rest, mid)).count).toBeGreaterThan(0);

    await step(page, 2.2);
    expect((await state(page)).ripples).toBe(0);
    const after = await shot(page);
    expect(await diff(page, rest, after)).toMatchObject({ count: 0 });
  });
});

test.describe('criterion 6: scrolling at speed changes the picture and it settles', () => {
  test('two wheel moves of 200 px, 0.1 s apart', async ({ page }) => {
    await open(page);
    await page.mouse.move(640, 400);
    await settle(page);
    await step(page, 3); // the move's own ripple is gone
    expect((await state(page)).ripples).toBe(0);
    const rest = await shot(page);

    const before = await scrollTop(page);
    await page.mouse.wheel(0, 200);
    await settle(page);
    await step(page, 0.1);
    await page.mouse.wheel(0, 200);
    await settle(page);
    expect((await scrollTop(page)) - before).toBeGreaterThanOrEqual(399);
    await step(page, 0.016);
    const moving = await state(page);
    expect(moving.scroll).toBeGreaterThan(0.5);
    const mid = await shot(page);

    await step(page, 1);
    expect((await state(page)).scroll).toBe(0);
    const settled = await shot(page);
    expect((await diff(page, mid, settled)).count).toBeGreaterThan(0);
    await step(page, 0.5);
    expect(await diff(page, settled, await shot(page))).toMatchObject({ count: 0 });
    // Not the same picture as before the scroll either: the page has moved.
    expect((await diff(page, rest, settled)).count).toBeGreaterThan(0);
  });
});

test.describe('criterion 7: the page stays a page while ripples are alive', () => {
  test('click, type, Tab, a section link, the wheel and a <details>', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await page.mouse.click(1000, 300);
    await settle(page);
    expect((await state(page)).ripples).toBeGreaterThan(0);

    // A click reaches the form's button, and its reply shows.
    await page.getByRole('button', { name: 'Say hello' }).click();
    await expect(page.getByRole('status')).toHaveText('Type a name first.');

    // Typing reaches the field.
    const field = page.getByLabel('Your name');
    await field.click();
    await page.keyboard.type('Ada');
    await expect(field).toHaveValue('Ada');

    // Tab moves focus to the next control, with a visible ring.
    await page.keyboard.press('Tab');
    const next = await page.evaluate(() => ({
      text: document.activeElement?.textContent.trim(),
      visible: document.activeElement?.matches(':focus-visible'),
    }));
    expect(next).toEqual({ text: 'Say hello', visible: true });
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status')).toHaveText('Hello, Ada. Nothing was sent: this page has no server.');

    // A section link puts its section at the top of the view.
    await page.getByRole('navigation').getByRole('link', { name: 'Questions', exact: true }).click();
    await expect.poll(() => topOf(page, '#questions')).toBeLessThanOrEqual(1);
    expect(Math.abs(await topOf(page, '#questions'))).toBeLessThanOrEqual(1);

    // The wheel scrolls the container.
    const before = await scrollTop(page);
    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scrollTop(page)).toBeGreaterThan(before + 100);

    // A <details> opens.
    const first = page.locator('details').first();
    await first.scrollIntoViewIfNeeded();
    await first.locator('summary').click();
    await expect(first).toHaveJSProperty('open', true);

    expect((await state(page)).wrapped).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe('criterion 10: at rest nothing is drawn and nothing is uploaded', () => {
  test('60 stepped frames change neither count', async ({ page }) => {
    await open(page);
    await step(page, 3);
    const before = await state(page);
    for (let i = 0; i < 60; i++) {
      expect(await page.evaluate(() => window.site?.step(1 / 60))).toBe(false);
    }
    await settle(page);
    const after = await state(page);
    expect([after.frames, after.uploads]).toEqual([before.frames, before.uploads]);
    expect(after.frames).toBeGreaterThan(0);
    expect(after.uploads).toBeGreaterThan(0);
  });

  test('a ripple does draw, so the counts are alive', async ({ page }) => {
    await open(page);
    await step(page, 3);
    const before = await state(page);
    await page.mouse.click(1000, 300);
    await settle(page);
    await step(page, 0.1);
    expect((await state(page)).frames).toBeGreaterThan(before.frames);
  });
});

test.describe('criterion 11: the grid follows the canvas', () => {
  const SIZES = [
    { name: '1280x800', width: 1280, height: 800 },
    { name: '390x844', width: 390, height: 844 },
    { name: '320x640', width: 320, height: 640 },
  ];

  async function gridMatches(page: Page) {
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas');
      const s = window.site?.state();
      if (!c || !s) return false;
      return (
        s.grid[0] === Math.round(c.clientWidth * devicePixelRatio) &&
        s.grid[1] === Math.round(c.clientHeight * devicePixelRatio)
      );
    });
    return page.evaluate(() => {
      const c = document.querySelector('canvas');
      if (!c) throw new Error('no canvas');
      return {
        css: [c.clientWidth, c.clientHeight],
        ratio: devicePixelRatio,
        element: [c.width, c.height],
        state: window.site?.state().grid,
      };
    });
  }

  async function looksPlain(page: Page) {
    await settle(page);
    await step(page, 3);
    const on = await shot(page);
    await effects(page, false);
    const off = await shot(page);
    await effects(page, true);
    await page.waitForFunction(() => window.site?.state().wrapped === true);
    await settle(page);
    return diff(page, on, off);
  }

  test('through three viewport sizes in one page', async ({ page }) => {
    await open(page);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      const g = await gridMatches(page);
      expect(g.state).toEqual([Math.round(g.css[0] * g.ratio), Math.round(g.css[1] * g.ratio)]);
      expect(g.element).toEqual(g.state);
      expect(g.css).toEqual([size.width, size.height]);
      expect(await looksPlain(page), `${size.name}: pixels differing`).toMatchObject({ count: 0 });
      expect(await noSidewaysScroll(page)).toBe(true);
    }
  });

  test.describe('at 200% zoom, stood in for by 640x400 at a ratio of 4', () => {
    test.use({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 4 });
    test('the grid is the canvas times the ratio', async ({ page }) => {
      await open(page);
      const g = await gridMatches(page);
      expect(g.ratio).toBe(4);
      expect(g.state).toEqual([2560, 1600]);
    });

    test('the picture is the page, within the rest tolerance', async ({ page }) => {
      await open(page);
      await gridMatches(page);
      expectRest(await looksPlain(page));
    });
  });
});

test.describe('edge cases of the canvas', () => {
  test('a lost device leaves the page unwrapped, working, and the control unavailable with a reason', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => window.site?.loseDevice());
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await expect(page.locator('#effects')).toBeDisabled();
    await expect(page.locator('#effects')).toHaveText('Effects: unavailable in this browser');
    await expect(page.locator('#effects-note')).toBeVisible();
    expect(((await state(page)).reason ?? '').length).toBeGreaterThan(10);
    await expect(page.locator('#effects-note')).toHaveText((await state(page)).reason ?? '');
    expect(await page.locator('canvas').count()).toBe(0);
    expect(await page.evaluate(() => document.querySelector('#site')?.parentElement?.tagName)).toBe('BODY');
    await page.getByLabel('Your name').fill('Ada');
    await page.getByRole('button', { name: 'Say hello' }).click();
    await expect(page.getByRole('status')).toHaveText('Hello, Ada. Nothing was sent: this page has no server.');
  });

  test('a set-up that fails after the page has moved puts it back', async ({ page }) => {
    await page.addInitScript(() => {
      const original = Reflect.get(HTMLCanvasElement.prototype, 'getContext') as (...a: unknown[]) => unknown;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        if (id === 'webgpu') return null;
        return original.call(this, id, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await open(page, { expect: 'plain' });
    await expect(page.locator('#effects')).toBeDisabled();
    await expect(page.locator('#effects-note')).toBeVisible();
    expect((await state(page)).wrapped).toBe(false);
    expect(await page.locator('canvas').count()).toBe(0);
    expect(await page.evaluate(() => document.querySelector('#site')?.parentElement?.tagName)).toBe('BODY');
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-htmlgpu-fx'))).toBe(false);
    await page.getByLabel('Your name').fill('Ada');
    await page.getByRole('button', { name: 'Say hello' }).click();
    await expect(page.getByRole('status')).toHaveText('Hello, Ada. Nothing was sent: this page has no server.');
  });

  test('five off-and-on turns leave one canvas, and nothing doubled', async ({ page }) => {
    // A listener left on the window by an earlier turn would throw (it measures a canvas that is gone), so none may.
    const errors = watchErrors(page);
    await open(page);
    await step(page, 3);

    async function measure() {
      const s0 = await state(page);
      await page.mouse.click(1000, 300);
      await settle(page);
      const s1 = await state(page);
      await step(page, 3);
      const first = page.locator('details').first();
      const uploadsBefore = (await state(page)).uploads;
      await first.locator('summary').click();
      await settle(page);
      const uploadsAfter = (await state(page)).uploads;
      await first.locator('summary').click();
      await settle(page);
      return { ripplesPerClick: s1.ripples - s0.ripples, uploadsForOpen: uploadsAfter - uploadsBefore };
    }
    const once = await measure();
    expect(once.ripplesPerClick).toBeGreaterThan(0);
    expect(once.uploadsForOpen).toBeGreaterThan(0);

    for (let i = 0; i < 5; i++) {
      await effects(page, false);
      expect(await page.locator('canvas').count()).toBe(0);
      await effects(page, true);
      await page.waitForFunction(() => (window.site?.state().uploads ?? 0) >= 1);
    }
    await step(page, 3);
    expect(await page.locator('canvas').count()).toBe(1);
    expect(await page.locator('[data-htmlgpu-fx="page"]').count()).toBe(1);
    expect(await measure()).toEqual(once);
    expect(errors).toEqual([]);
  });

  test('loading with an address section puts that section at the top', async ({ page }) => {
    await open(page, { hash: '#questions' });
    expect(Math.abs(await topOf(page, '#questions'))).toBeLessThanOrEqual(1);
  });

  test('focus on a nav link and a scrolled page survive turning effects off and on', async ({ page }) => {
    await open(page);
    const link = page.getByRole('navigation').getByRole('link', { name: 'Still a web page', exact: true });
    await link.focus();
    await scrollTo(page, 700);
    await step(page, 1);
    const marker = '#still-title';
    const topBefore = await topOf(page, marker);
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Still a web page');

    for (const on of [false, true]) {
      await effects(page, on);
      await page.waitForFunction(() => window.site?.state().wrapped !== undefined);
      if (on) await page.waitForFunction(() => window.site?.state().wrapped === true);
      expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Still a web page');
      expect(Math.abs((await topOf(page, marker)) - topBefore)).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('the scroll jump: a click on an empty part of the page, then effects off and on', () => {
  // A click on the hero's empty part puts focus on `main#content` (tabindex -1). Turning effects off then moved the
  // document from 0 to 74 px; at 300 px and more it did not.
  for (const offset of [0, 40]) {
    test(`at ${offset} px, the same content stays at the top and focus stays on main`, async ({ page }) => {
      await open(page);
      if (offset > 0) await scrollTo(page, offset);
      await page.mouse.click(820, 330);
      await settle(page);
      await step(page, 3);
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('content');
      const marker = '#hero-title';
      const before = await topOf(page, marker);

      for (const on of [false, true]) {
        await effects(page, on);
        if (on) await page.waitForFunction(() => window.site?.state().wrapped === true);
        await settle(page);
        expect(Math.abs((await topOf(page, marker)) - before), `content at the top, effects ${on}`).toBeLessThanOrEqual(
          1,
        );
        expect(await page.evaluate(() => document.activeElement?.id)).toBe('content');
      }
    });
  }
});
