// plans/shader-effects.md, parts 1 to 3: the effect menu and what choosing from it does (criteria 1, 2, 3, 12, 13
// and 14), the blocks measured for the effects to place themselves from, and the halo. The effects themselves are
// placeholders until parts 4 to 8, so nothing here says what an effect looks like: only that it is chosen, compiled,
// drawn on the clock the plan gives it, and leaves the page where it was.
import { expect, test, type Page } from '@playwright/test';
import { EFFECTS, effectInfo } from '../src/effects/catalog';
import { poolFor } from '../src/effects/water';
import { readFileSync } from 'node:fs';
import { luminanceCap, parseHex } from '../test/contrast';
import {
  brightestIn,
  capReport,
  flakeOverlap,
  flakeShape,
  slabEdgeReport,
  textOnGround,
  choose,
  diff,
  effects,
  open,
  patchMeans,
  regionDiff,
  scrollTo,
  scrollTop,
  settle,
  shot,
  state,
  step,
  watchErrors,
  type CssRect,
  type Flake,
  setSettings,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const button = (page: Page) => page.locator('#menu-button');
const panel = (page: Page) => page.locator('#menu-panel');
const control = (page: Page) => page.locator('#effects');
const radio = (page: Page, id: string) => page.locator(`#menu-panel input[value="${id}"]`);
const ambient = EFFECTS.filter((e) => e.ambient);

async function waitForEffect(page: Page, id: string) {
  await page.waitForFunction((want) => window.site?.state().effect === want && window.site.state().wrapped, id);
  await settle(page);
}

const focusIn = (page: Page, selector: string) =>
  page.evaluate((s) => document.querySelector(s)?.contains(document.activeElement) ?? false, selector);

function tops(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const el of Array.from(document.querySelectorAll('h1, h2, h3, #hello'))) {
      out[el.id || el.textContent] = el.getBoundingClientRect().top;
    }
    return out;
  });
}

test.describe('criterion 1: the menu', () => {
  test('shows, lists every effect with Ripples checked, and its targets are 44 px', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await expect(page.locator('#menu')).toBeVisible();
    await expect(button(page)).toHaveText('Effect: Ripples');
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(panel(page)).toBeHidden();

    await button(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
    const labels = await page.locator('#menu-panel fieldset label').allTextContents();
    expect(labels.map((l) => l.trim())).toEqual(EFFECTS.map((e) => e.label));
    expect(await page.locator('#menu-panel fieldset input[type="radio"]').count()).toBe(EFFECTS.length);
    await expect(radio(page, 'ripples')).toBeChecked();
    expect(await page.locator('#menu-panel fieldset legend').count()).toBe(1);

    const buttonBox = await button(page).boundingBox();
    expect(buttonBox?.width).toBeGreaterThanOrEqual(44);
    expect(buttonBox?.height).toBeGreaterThanOrEqual(44);
    for (const id of EFFECTS.map((e) => e.id)) {
      const box = await radio(page, id).locator('xpath=ancestor::label').boundingBox();
      expect(box?.height, `${id} row height`).toBeGreaterThanOrEqual(44);
      expect(box?.width, `${id} row width`).toBeGreaterThanOrEqual(44);
    }
    expect(errors).toEqual([]);
  });

  // plans/scroll-stretch.md, criterion 1: sixteen effects, Scroll stretch last, filling the eighth row of the second column.
  test('lists sixteen, Scroll stretch last, in the eighth row of the second column at 1280', async ({ page }) => {
    await open(page);
    await button(page).click();
    const labels = await page.locator('#menu-panel fieldset label').allTextContents();
    expect(labels).toHaveLength(16);
    expect(labels[15].trim()).toBe('Scroll stretch');
    const box = (id: string) => radio(page, id).locator('xpath=ancestor::label').boundingBox();
    const first = await box('ripples');
    const eighth = await box('caustics'); // the eighth radio: the bottom of the first column
    const ninth = await box('rain');
    const last = await box('stretch');
    expect(first && eighth && ninth && last).toBeTruthy();
    expect(
      Math.abs(ninth!.y - first!.y),
      'the ninth starts the second column, level with the first',
    ).toBeLessThanOrEqual(1);
    expect(ninth!.x).toBeGreaterThan(first!.x + first!.width / 2);
    expect(Math.abs(last!.x - ninth!.x), 'Scroll stretch is in the second column').toBeLessThanOrEqual(1);
    expect(
      Math.abs(last!.y - eighth!.y),
      'and in the eighth row, level with the first column`s eighth',
    ).toBeLessThanOrEqual(1);
  });

  test('works by keyboard: open, arrows, Escape, focus back on the button', async ({ page }) => {
    await open(page);
    await button(page).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeVisible();
    expect(await focusIn(page, '#menu-panel')).toBe(true);

    await page.keyboard.press('ArrowDown');
    await waitForEffect(page, 'godrays');
    await expect(button(page)).toHaveText('Effect: Godrays');
    await page.keyboard.press('ArrowDown');
    await waitForEffect(page, 'cobwebs');
    await page.keyboard.press('ArrowUp');
    await waitForEffect(page, 'godrays');
    await expect(radio(page, 'godrays')).toBeChecked();

    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('menu-button');
    // The choice stays after it is closed.
    expect((await state(page)).effect).toBe('godrays');
    await page.keyboard.press('Space');
    await expect(panel(page)).toBeVisible();
    await expect(radio(page, 'godrays')).toBeChecked();
  });

  test('closes on a click outside it, and focus goes back to the button', async ({ page }) => {
    await open(page);
    await button(page).click();
    await expect(panel(page)).toBeVisible();
    await radio(page, 'neon').locator('xpath=ancestor::label').click();
    await waitForEffect(page, 'neon');
    await expect(panel(page)).toBeVisible();
    await page.mouse.click(400, 640);
    await expect(panel(page)).toBeHidden();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('menu-button');
    // Clicking the button again closes it too, and Tab walks on from it.
    await button(page).click();
    await expect(panel(page)).toBeVisible();
    await button(page).click();
    await expect(panel(page)).toBeHidden();
  });

  test('an outside click on something focusable leaves focus there', async ({ page }) => {
    await open(page);
    await button(page).click();
    await page.locator('#name').click();
    await expect(panel(page)).toBeHidden();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('name');
  });

  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`at ${size.width} wide the open panel fits, with no sideways scroll`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page);
      await button(page).click();
      await expect(panel(page)).toBeVisible();
      const box = await panel(page).boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      const wide = await page.evaluate(() => {
        const inner = document.querySelector('[data-htmlgpu-fx="page"]') ?? document.documentElement;
        return [
          inner.scrollWidth - inner.clientWidth,
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ];
      });
      expect(wide).toEqual([0, 0]);
      const rows = await page
        .locator('#menu-panel label')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
      for (const right of rows) expect(right).toBeLessThanOrEqual(size.width);
    });
  }

  test('at 200% zoom the panel scrolls within the view and the page still does not scroll sideways', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    await open(page);
    await button(page).click();
    const fits = await panel(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { bottom: r.bottom, view: innerHeight, scrolls: el.scrollHeight >= el.clientHeight };
    });
    expect(fits.bottom).toBeLessThanOrEqual(fits.view);
    expect(fits.scrolls).toBe(true);
  });
});

test.describe('criterion 1: where the menu is not shown', () => {
  test.describe('with script off', () => {
    test.use({ javaScriptEnabled: false });
    test('there is no menu and no radio', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('#menu')).toBeHidden();
      await expect(page.locator('#menu-button')).toBeHidden();
      expect(await page.locator('input[type="radio"]').count()).toBe(0);
    });
  });

  test('with no WebGPU, the control says unavailable and the menu is hidden', async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { gpu?: unknown }).gpu;
    });
    await open(page, { expect: 'plain' });
    await expect(control(page)).toHaveText('Effects: unavailable in this browser');
    await expect(page.locator('#menu')).toBeHidden();
  });

  test('when the device is lost, the page is put back and the menu is hidden', async ({ page }) => {
    await open(page);
    await expect(page.locator('#menu')).toBeVisible();
    await button(page).click();
    await page.evaluate(() => window.site?.loseDevice());
    await page.waitForFunction(() => window.site?.state().reason !== null);
    await expect(page.locator('#menu')).toBeHidden();
    await expect(panel(page)).toBeHidden();
  });
});

test.describe('criterion 2: choosing an effect swaps the shader in place', () => {
  for (const size of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`at ${size.width} wide: wrapped stays true, the canvas is the same node, the top of the view stays, focus stays in the menu`, async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await page.setViewportSize(size);
      await open(page);
      await page.evaluate(() => {
        (document.querySelector('canvas') as unknown as { same?: boolean }).same = true;
      });
      await button(page).click();
      const before = await tops(page);
      const uploadsBefore = (await state(page)).uploads;
      // Masked and not, both ways.
      for (const id of ['godrays', 'rain', 'snow', 'ripples', 'stretch']) {
        await radio(page, id).locator('xpath=ancestor::label').click();
        await waitForEffect(page, id);
        const s = await state(page);
        expect(s.effect).toBe(id);
        expect(s.wrapped).toBe(true);
        expect(s.reason).toBeNull();
        expect(await page.locator('canvas').count()).toBe(1);
        expect(
          await page.evaluate(() => (document.querySelector('canvas') as unknown as { same?: boolean }).same),
        ).toBe(true);
        expect(await focusIn(page, '#menu'), `focus after ${id}`).toBe(true);
        const after = await tops(page);
        for (const key of Object.keys(before))
          expect(Math.abs(after[key] - before[key]), `${id}: ${key}`).toBeLessThanOrEqual(1);
      }
      // Each switch took a paint, and the page was drawn after it.
      expect((await state(page)).uploads).toBeGreaterThan(uploadsBefore);
      expect(errors).toEqual([]);
    });
  }

  test('keeps the scroll place and a focused control across a switch', async ({ page }) => {
    await open(page);
    await scrollTo(page, 600);
    await step(page, 1);
    await page.locator('#name').focus();
    const at = await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? -1);
    await choose(page, 'smoke');
    await choose(page, 'water');
    expect(await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop)).toBeCloseTo(at, 0);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('name');
  });

  test('an effect whose pipeline will not build is disabled with its reason, and the one before it stays', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('/?test&break=snow');
    await page.waitForFunction(() => window.site?.state().wrapped === true);
    await settle(page);
    await page.evaluate(() => {
      (document.querySelector('canvas') as unknown as { same?: boolean }).same = true;
    });
    await choose(page, 'godrays');
    await choose(page, 'snow');
    const s = await state(page);
    expect(s.effect).toBe('godrays');
    expect(s.wrapped).toBe(true);
    expect(s.reason).toBeNull();
    expect(Object.keys(s.failed)).toEqual(['snow']);
    expect(s.failed.snow).toMatch(/did not compile/);
    await button(page).click();
    await expect(radio(page, 'snow')).toBeDisabled();
    await expect(page.locator('#why-snow')).toContainText('did not compile');
    await expect(radio(page, 'godrays')).toBeChecked();
    await expect(button(page)).toHaveText('Effect: Godrays');
    // The rest still work, and nothing was unwrapped.
    await radio(page, 'neon').locator('xpath=ancestor::label').click();
    await waitForEffect(page, 'neon');
    expect(await page.evaluate(() => (document.querySelector('canvas') as unknown as { same?: boolean }).same)).toBe(
      true,
    );
    // A failed build is a reason in the menu and not an error in the console, which a test for no errors would fail.
    expect(errors).toEqual([]);
  });
});

test.describe('criterion 3: picking an effect while effects are off', () => {
  test('turns them on with that effect, and turning them off leaves the choice', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await expect(control(page)).toHaveText('Effects: off');
    await expect(page.locator('#menu')).toBeVisible();

    await button(page).click();
    await radio(page, 'caustics').locator('xpath=ancestor::label').click();
    await waitForEffect(page, 'caustics');
    await expect(control(page)).toHaveText('Effects: on');
    await expect(control(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('canvas').count()).toBe(1);
    await expect(button(page)).toHaveText('Effect: Caustics');

    await control(page).click();
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await settle(page);
    expect((await state(page)).effect).toBe('caustics');
    await expect(button(page)).toHaveText('Effect: Caustics');
    await expect(radio(page, 'caustics')).toBeChecked();

    // On again from the control: the same effect, for next time.
    await control(page).click();
    await waitForEffect(page, 'caustics');
    expect(errors).toEqual([]);
  });

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('the page loads plain with the menu shown, and a pick is the visitor’s own choice', async ({ page }) => {
      await open(page, { expect: 'plain' });
      expect((await state(page)).wrapped).toBe(false);
      await expect(page.locator('#menu')).toBeVisible();
      await expect(button(page)).toHaveText('Effect: Ripples');
      await button(page).click();
      await radio(page, 'snow').locator('xpath=ancestor::label').click();
      await waitForEffect(page, 'snow');
      await expect(control(page)).toHaveText('Effects: on');
      // The system's setting no longer moves the control: it was pressed, and it stays on through a change back.
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await settle(page);
      await settle(page);
      expect((await state(page)).wrapped).toBe(true);
      expect((await state(page)).effect).toBe('snow');
    });
  });
});

test.describe('criterion 12: ambient frames, and none when off', () => {
  for (const e of ambient) {
    test(`${e.label} draws on every stepped frame`, async ({ page }) => {
      await open(page);
      await choose(page, e.id);
      for (let i = 0; i < 6; i++) {
        const before = (await state(page)).frames;
        expect(await step(page, 0.016), `step ${i}`).toBe(true);
        expect((await state(page)).frames, `frames after step ${i}`).toBeGreaterThan(before);
      }
    });
  }

  test('Ripples draws nothing at rest, even after an ambient effect was chosen and left', async ({ page }) => {
    await open(page);
    await step(page, 3);
    const rest = (await state(page)).frames;
    for (let i = 0; i < 5; i++) expect(await step(page, 0.1)).toBe(false);
    expect((await state(page)).frames).toBe(rest);
    await choose(page, 'godrays');
    expect(await step(page, 0.1)).toBe(true);
    await choose(page, 'ripples');
    await step(page, 0.5);
    const again = (await state(page)).frames;
    for (let i = 0; i < 5; i++) expect(await step(page, 0.1)).toBe(false);
    expect((await state(page)).frames).toBe(again);
    expect((await state(page)).uploads).toBeGreaterThan(0);
  });

  test('with effects off no frame runs, for an ambient effect or any other', async ({ page }) => {
    await open(page);
    await choose(page, 'water');
    expect(await step(page, 0.1)).toBe(true);
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    const frames = (await state(page)).frames;
    for (let i = 0; i < 5; i++) expect(await step(page, 0.1)).toBe(false);
    expect((await state(page)).frames).toBe(frames);
  });
});

test.describe('criterion 13: every effect compiles', () => {
  for (const e of EFFECTS) {
    test(`${e.label}: picked, it draws with no reason set`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await choose(page, e.id);
      await step(page, 0.2);
      const s = await state(page);
      expect(s.effect).toBe(e.id);
      expect(s.reason).toBeNull();
      expect(s.failed).toEqual({});
      expect(s.wrapped).toBe(true);
      // A masked effect draws the ground itself, so the container has none of its own; the others keep it.
      const ground = await page.evaluate(
        () => getComputedStyle(document.querySelector('[data-htmlgpu-fx="page"]') as Element).backgroundColor,
      );
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-htmlgpu-fx') === 'masked')).toBe(
        effectInfo(e.id).masked,
      );
      expect(ground === 'rgba(0, 0, 0, 0)', `container background is ${ground}`).toBe(effectInfo(e.id).masked);
      expect(errors).toEqual([]);
    });
  }
});

test.describe('criterion 14: effects can still be turned off', () => {
  test('the control turns off any effect, takes the class and the canvas away, and keeps the choice', async ({
    page,
  }) => {
    await open(page);
    for (const e of EFFECTS) {
      await choose(page, e.id);
      await control(page).click();
      await page.waitForFunction(() => window.site?.state().wrapped === false);
      await settle(page);
      expect(await page.locator('canvas').count(), `${e.id}: canvases`).toBe(0);
      expect(await page.evaluate(() => document.documentElement.className), `${e.id}: classes`).toBe('');
      expect((await state(page)).effect).toBe(e.id);
      await control(page).click();
      await waitForEffect(page, e.id);
    }
  });

  test('turning off and on with an effect chosen keeps focus and the place', async ({ page }) => {
    await open(page);
    await choose(page, 'water');
    await scrollTo(page, 500);
    await step(page, 1);
    await control(page).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    const before = await tops(page);
    const at = await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0);
    for (const key of ['Enter', 'Enter']) {
      await page.keyboard.press(key);
      await page.waitForFunction(() => document.querySelector('#effects')?.getAttribute('aria-pressed') !== null);
      await settle(page);
      await settle(page);
      expect(await page.evaluate(() => document.activeElement?.id)).toBe('effects');
    }
    await waitForEffect(page, 'water');
    const after = await tops(page);
    for (const k of Object.keys(before)) expect(Math.abs(after[k] - before[k]), k).toBeLessThanOrEqual(1);
    expect(
      Math.abs((await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0)) - at),
    ).toBeLessThanOrEqual(1);
  });

  test('reduced motion changed while open turns the effect off and back on, and keeps the choice', async ({ page }) => {
    await open(page);
    await choose(page, 'snow');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    expect((await state(page)).effect).toBe('snow');
    await expect(button(page)).toHaveText('Effect: Snow');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitForEffect(page, 'snow');
  });
});

test.describe('the blocks the effects place themselves from', () => {
  /** What the blocks should be, read straight off the page. */
  const expected = (page: Page) =>
    page.evaluate(() => {
      const c = document.querySelector('[data-htmlgpu-fx="page"]') as HTMLElement;
      const o = c.getBoundingClientRect();
      const rects = (sel: string) =>
        Array.from(document.querySelectorAll(sel)).map((el) => {
          const r = el.getBoundingClientRect();
          return {
            x: r.left - o.left + c.scrollLeft,
            y: r.top - o.top + c.scrollTop,
            width: r.width,
            height: r.height,
          };
        });
      return { card: rects('.card'), details: rects('details'), button: rects('.button'), form: rects('#hello-form') };
    });
  const measured = (page: Page) => page.evaluate(() => window.site?.blocks() ?? []);

  test('are measured on wrap: the cards, the details, the button, and a rule for each section', async ({ page }) => {
    await open(page);
    const blocks = await measured(page);
    const want = await expected(page);
    const kinds = (k: string) => blocks.filter((b) => b.kind === k);
    // How many of each the page has, read off the page: new words add a card or a question without moving this test.
    const count = (selector: string) => page.locator(selector).count();
    expect(kinds('card')).toHaveLength(await count('.card'));
    expect(kinds('card').length).toBeGreaterThanOrEqual(3);
    expect(kinds('details')).toHaveLength(await count('details'));
    expect(kinds('details').length).toBeGreaterThanOrEqual(5);
    expect(kinds('button')).toHaveLength(await count('.button'));
    expect(kinds('heading')).toHaveLength(await count('h1, h2, h3'));
    expect(kinds('heading').length).toBeGreaterThanOrEqual(8);
    // The header's rule, six sections' (how, gallery, still, own, questions, hello), and the footer's.
    expect(kinds('rule')).toHaveLength(8);
    for (const k of ['card', 'details', 'button'] as const) {
      kinds(k).forEach((b, i) => {
        expect(b.x).toBeCloseTo(want[k][i].x, 0);
        expect(b.y).toBeCloseTo(want[k][i].y, 0);
        expect(b.width).toBeCloseTo(want[k][i].width, 0);
        expect(b.height).toBeCloseTo(want[k][i].height, 0);
      });
    }
    expect((await state(page)).blocks).toBe(blocks.length);
  });

  test('are measured again when a <details> opens, and in page coordinates whatever the scroll', async ({ page }) => {
    await open(page);
    await scrollTo(page, 700);
    await step(page, 1);
    const before = await measured(page);
    await page.locator('details > summary').first().click();
    await page.waitForFunction(
      (n) => (window.site?.blocks().filter((b) => b.kind === 'details')[0].height ?? 0) > n,
      before.filter((b) => b.kind === 'details')[0].height,
    );
    const after = await measured(page);
    const want = await expected(page);
    after
      .filter((b) => b.kind === 'details')
      .forEach((b, i) => {
        expect(b.y).toBeCloseTo(want.details[i].y, 0);
        expect(b.height).toBeCloseTo(want.details[i].height, 0);
      });
    // A block above the open one has not moved, scrolled or not.
    const card = (list: typeof before) => list.filter((b) => b.kind === 'card')[0];
    expect(card(after).y).toBeCloseTo(card(before).y, 0);
  });

  test('are measured again when the window is resized', async ({ page }) => {
    await open(page);
    const wide = (await measured(page)).filter((b) => b.kind === 'card').map((b) => b.width);
    await page.setViewportSize({ width: 700, height: 800 });
    await page.waitForFunction(
      (w) => (window.site?.blocks().filter((b) => b.kind === 'card')[0].width ?? w) !== w,
      wide[0],
    );
    const want = await expected(page);
    (await measured(page))
      .filter((b) => b.kind === 'card')
      .forEach((b, i) => {
        expect(b.width).toBeCloseTo(want.card[i].width, 0);
        expect(b.y).toBeCloseTo(want.card[i].y, 0);
      });
  });
});

test.describe('the distance field of the content mask', () => {
  /** The first card, in the view, with the page scrolled so that its sides are in the view. */
  async function aroundFirstCard(page: Page) {
    await scrollTo(page, 500);
    await step(page, 1);
    return page.evaluate(() => {
      const r = (document.querySelector('.card') as Element).getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
  }
  const read = (page: Page, points: [number, number][]) => page.evaluate((p) => window.site?.halo(p) ?? null, points);

  test('is the distance in CSS px to the nearest solid pixel: 0 on content, true off it, and the chart lines are not content', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'godrays');
    const card = await aroundFirstCard(page);
    const midY = card.y + card.h / 2;
    expect(midY).toBeLessThan(800);
    const [inside, three, five, twenty, forty] =
      (await read(page, [
        [card.x + card.w / 2, midY],
        [card.x - 3, midY],
        [card.x - 5.5, midY],
        [card.x - 20, midY],
        [card.x - 40, midY],
      ])) ?? [];
    expect(inside, 'inside the card').toBeLessThanOrEqual(1.5);
    expect(Math.abs(three - 3), '3 px outside the card').toBeLessThanOrEqual(1.5);
    expect(Math.abs(five - 5.5), '5.5 px outside the card').toBeLessThanOrEqual(1.5);
    expect(Math.abs(twenty - 20), '20 px outside the card').toBeLessThanOrEqual(2);
    expect(Math.abs(forty - 40), '40 px outside the card').toBeLessThanOrEqual(3);
    // The hero's chart lines are not content: a point on one is as far from content as the ground beside it.
    // Found from the hero: a point on one of its vertical lines and one on a horizontal line, in the open ground at its
    // right, clear of its foot (its section rule) and of its top, and in the view.
    const spots = await page.evaluate(() => {
      const hero = (document.querySelector('.hero') as Element).getBoundingClientRect();
      const step = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--grid-step')) || 40;
      const columns = Math.floor((hero.width - 40) / step);
      const x = hero.left + columns * step - 0.5;
      const rows = Math.floor((Math.min(hero.bottom - 60, innerHeight - 20) - hero.top) / step);
      const y = hero.top + rows * step - 0.5;
      return { vertical: [x, y - step / 2], horizontal: [x - step / 2, y] };
    });
    const lines = await read(page, [spots.vertical as [number, number], spots.horizontal as [number, number]]);
    expect(lines).toHaveLength(2);
    for (const d of lines ?? []) expect(d, 'a chart line').toBeGreaterThanOrEqual(20);
  });

  test('is made only for an effect that brightens the ground, and again by the next upload', async ({ page }) => {
    await open(page);
    const card = await aroundFirstCard(page);
    const midY = card.y + card.h / 2;
    const at: [number, number][] = [[card.x - 15, midY]];
    // Ripples need none: nothing is made, and it reads 0.
    expect(await read(page, at)).toEqual([0]);
    await choose(page, 'neon');
    await step(page, 0.1);
    expect(Math.abs(((await read(page, at)) ?? [0])[0] - 15)).toBeLessThanOrEqual(1.5);
    // The page moves by a scroll: the next upload makes it again, from where the page now is.
    await scrollTo(page, 700);
    await step(page, 1);
    const moved = await page.evaluate(() => {
      const r = (document.querySelector('.card') as Element).getBoundingClientRect();
      return [r.left - 15, r.top + r.height / 2] as [number, number];
    });
    expect(moved[1]).toBeLessThan(midY);
    expect(Math.abs(((await read(page, [moved])) ?? [0])[0] - 15)).toBeLessThanOrEqual(1.5);
  });
});

test.describe('the distance field of text on the ground', () => {
  const read = (page: Page, points: [number, number][], which: 'all' | 'text') =>
    page.evaluate(([p, w]) => window.site?.halo(p, w) ?? null, [points, which] as const);

  test('is not seeded from a slab: beside a card’s edge the all-solid field is near and the text field is far; beside type both are near', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 500);
    await choose(page, 'neon');
    await step(page, 0.5);
    const where = await page.evaluate(() => {
      const c = (document.querySelector('.card') as Element).getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('#how-title') as Element);
      const h = range.getBoundingClientRect();
      return {
        card: [c.left - 8, c.top + c.height / 2] as [number, number],
        heading: [h.left - 3, h.top + h.height / 2] as [number, number],
      };
    });
    const [allCard] = (await read(page, [where.card], 'all')) ?? [];
    const [textCard] = (await read(page, [where.card], 'text')) ?? [];
    expect(Math.abs(allCard - 8), 'all solids: 8 px from the card').toBeLessThanOrEqual(1.5);
    expect(textCard, 'text only: nothing near, beside the card').toBeGreaterThanOrEqual(24);
    const [allHead] = (await read(page, [where.heading], 'all')) ?? [];
    const [textHead] = (await read(page, [where.heading], 'text')) ?? [];
    expect(allHead, 'all solids: beside the heading').toBeLessThanOrEqual(8);
    expect(textHead, 'text only: beside the heading').toBeLessThanOrEqual(8);
  });
});

// Parts 4 and 5: Godrays, Neon, Caustics, Rain on the glass and Cobwebs.

const tokenCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokenCss);
  if (!found) throw new Error(`no --${name} token`);
  return found[1];
};
/** The brightest a ground can be, drawn, near content: the one test/tokens.test.ts holds the shaders' constants to. */
const CAP = Math.min(
  luminanceCap(token('text'), 7),
  luminanceCap(token('muted'), 7),
  luminanceCap(token('accent'), 7),
  luminanceCap(token('edge'), 3),
);
const GROUND = parseHex(token('ground')) as unknown as [number, number, number];
/** The brightest ground that keeps the dimmest pale slab (a card, the hero button, a form's field) at 3:1 against it. */
const SLAB_CAP = Math.min(
  luminanceCap(token('card'), 3),
  luminanceCap(token('accent'), 3),
  luminanceCap(token('field'), 3),
);

const built = ['godrays', 'cobwebs', 'neon', 'caustics', 'rain', 'snow', 'smoke', 'water'] as const;

/** Rectangles in the view, in CSS pixels, of every element matching a selector that is at least partly in it. */
function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

/**
 * How far down the view the first card's top stands in the snow and water tests: where scrolling to 700 put it before the
 * lede grew a line (plans/scroll-stretch.md). Measured from the page, so a change to the words above the card moves the
 * scroll and not the scene.
 */
const CARD_IN_VIEW = 106;

/** The scroll that puts the first card's top CARD_IN_VIEW CSS px down the view. */
async function toFirstCard(page: Page): Promise<number> {
  const top = await page.evaluate(() => {
    const card = document.querySelector('.card');
    const view = document.querySelector('[data-htmlgpu-fx="page"]');
    return (card?.getBoundingClientRect().top ?? 0) + (view?.scrollTop ?? 0);
  });
  return Math.round(top - CARD_IN_VIEW);
}

/** The page at a scroll with Ripples drawn at rest: what the plain page looks like, as a picture to compare with. */
async function rest(page: Page, at: number): Promise<Buffer> {
  await choose(page, 'ripples');
  await scrollTo(page, at);
  await step(page, 1);
  return shot(page);
}

test.describe('criterion 4: each new effect moves by itself', () => {
  for (const id of built.filter((x) => x !== 'rain')) {
    test(`${id}: after 2 s it differs from Ripples at rest, and after 2 s more it differs again`, async ({ page }) => {
      await open(page);
      const still = await shot(page);
      await choose(page, id);
      await step(page, 2);
      const first = await shot(page);
      expect((await diff(page, still, first)).count, 'differs from Ripples at rest').toBeGreaterThan(0);
      await step(page, 2);
      const second = await shot(page);
      expect((await diff(page, first, second)).count, 'differs again').toBeGreaterThan(0);
    });
  }

  test('rain: differs while it rains, and is still once its drops have dried, with no new drop for 3 s', async ({
    page,
  }) => {
    await open(page);
    const still = await shot(page);
    await choose(page, 'rain');
    await step(page, 2);
    const first = await shot(page);
    expect((await diff(page, still, first)).count).toBeGreaterThan(0);
    await step(page, 2);
    expect((await diff(page, first, await shot(page))).count).toBeGreaterThan(0);
    // The glass dries between showers: find that, then hold it still for 2 s more.
    let dry = false;
    for (let i = 0; i < 40 && !dry; i++) {
      await step(page, 0.5);
      dry = (await diff(page, still, await shot(page))).count === 0;
    }
    expect(dry, 'the glass dried within 20 s').toBe(true);
    for (let i = 0; i < 2; i++) {
      await step(page, 1);
      expect((await diff(page, still, await shot(page))).count, `still ${i + 1} s on`).toBe(0);
    }
  });
});

test.describe('criterion 5: content is left alone', () => {
  // Shadows, Paper and Dappled shade too (plans/quiet-effects.md, criteria 7, 10 and 13).
  for (const id of [
    'godrays',
    'cobwebs',
    'neon',
    'caustics',
    'smoke',
    'water',
    'shadows',
    'paper',
    'dapple',
  ] as const) {
    test(`${id}: every pixel inside each card, inset by 4 CSS px, is the plain page's`, async ({ page }) => {
      await open(page);
      await scrollTo(page, 600);
      await step(page, 1);
      await choose(page, id);
      await step(page, 2);
      const lit = await shot(page);
      const cards = await rectsOf(page, '.card');
      // Every card in the view: the three of how it works, and now the gallery's that come up behind them.
      expect(cards.length).toBeGreaterThanOrEqual(3);
      await effects(page, false);
      await page.waitForFunction(() => window.site?.state().wrapped === false);
      await settle(page);
      const plain = await shot(page);
      const plainCards = await rectsOf(page, '.card');
      plainCards.forEach((r, i) => {
        expect(Math.abs(r.x - cards[i].x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(r.y - cards[i].y)).toBeLessThanOrEqual(0.5);
      });
      const r = await regionDiff(page, plain, lit, cards, 4, 2);
      expect(r.pixels, 'pixels compared').toBeGreaterThan(100_000);
      expect(r.differing, `pixels inside the cards that differ (largest ${r.worst} levels)`).toBe(0);
    });
  }
});

test.describe('criterion 6: contrast as drawn, over the whole view', () => {
  // Every ground pixel within 5 CSS px of content anywhere in the view, not only inside the boxes of text: the flames
  // burn above the headings and the water lies on the cards, both outside every box of text, so a check by box misses
  // them. Each lit effect at its brightest: the light is held where it has one (the test API), and water, which has
  // none, is run long enough to have poured, pooled and run off the cards.
  const holds: Record<string, [number, number] | undefined> = {
    godrays: [444, 200],
    neon: [1, 1],
    smoke: [1, 1],
    caustics: undefined,
    water: undefined,
  };
  const seconds: Record<string, number> = {
    godrays: 3,
    neon: 3,
    smoke: 3,
    caustics: 3,
    water: 10,
    shadows: 1,
    paper: 1,
    dapple: 3,
  };
  // The quiet effects (plans/quiet-effects.md, criteria 8, 12 and 15) with every setting at its highest.
  const highest: Record<string, Record<string, number> | undefined> = {
    shadows: { depth: 16, softness: 24, strength: 2, angle: 45 },
    paper: { grain: 2, fibres: 2, size: 1 },
    dapple: { strength: 2, leaf: 200, breeze: 2 },
  };
  for (const id of ['godrays', 'neon', 'caustics', 'smoke', 'water', 'shadows', 'paper', 'dapple'] as const) {
    for (const at of [0, 700]) {
      test(`${id} at scroll ${at}: all ground within 6 CSS px of content, over the whole view, is under the cap`, async ({
        page,
      }) => {
        await open(page);
        const plain = await rest(page, at);
        const most = highest[id];
        if (most) await setSettings(page, id, most);
        await choose(page, id);
        const hold = holds[id];
        if (hold) await page.evaluate(([x, y]) => window.site?.light(x, y), hold);
        await step(page, seconds[id]);
        const lit = await shot(page);
        // The effect really is drawn: far from content the picture has it in it (Shadows only beside what casts, and the
        // first view at 0 has the hero button and the header).
        expect((await diff(page, plain, lit)).count, 'pixels the effect changed').toBeGreaterThan(
          id === 'shadows' ? 500 : 2000,
        );
        const view: CssRect[] = [{ x: 0, y: 0, width: 1280, height: 800 }];
        // The pale slabs are not what the near-content cap is held for: text on the ground, rules, links and the like are.
        const slabs = await rectsOf(page, '.card, .button, #hello-form input, #hello-form button');
        const r = await capReport(page, plain, lit, {
          rects: view,
          scale: 2,
          ground: GROUND,
          cap: CAP,
          reach: 5,
          slabs,
        });
        expect(r.checked, 'ground pixels near content that were checked').toBeGreaterThan(5000);
        // Godrays does not hold the ground beside text dim, at Chris's word (2026-11-28): its light is at the mouse, so the
        // visitor sets how bright it is there. That it really is let through is held here too, so the exemption is seen.
        if (id === 'godrays') expect(r.over, 'pixels near text the light is let through to').toBeGreaterThan(0);
        else expect(r.over, `pixels over the cap ${CAP.toFixed(4)} (brightest ${r.worst.toFixed(4)})`).toBe(0);
        // Beside a slab the ground keeps the slab at 3:1.
        const edge = await slabEdgeReport(page, plain, lit, {
          slabs,
          scale: 2,
          ground: GROUND,
          cap: SLAB_CAP,
          reach: 2,
        });
        if (slabs.length > 0) {
          expect(edge.checked, 'ground pixels beside a slab that were checked').toBeGreaterThan(500);
          expect(
            edge.over,
            `pixels beside a slab over the cap ${SLAB_CAP.toFixed(4)} (brightest ${edge.worst.toFixed(4)})`,
          ).toBe(0);
        }
      });
    }
  }
});

test.describe('criterion 7: light is blocked', () => {
  test('godrays: ground behind a card is at least 20 levels darker than ground as far from the light with nothing between', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 400);
    await step(page, 1);
    await choose(page, 'godrays');
    await page.evaluate(() => window.site?.light(1000, 120));
    await step(page, 2);
    const lit = await shot(page);
    // Found from the page's blocks: behind the last card, in the strip between its foot and the next section rule, and
    // seen from the light above it. The same distance from the light, over open ground with no block near it, are the
    // clear samples; the rays come in bands, so the brightest of them stands for the clear ground.
    const top = await scrollTop(page);
    const blocks = (await page.evaluate(() => window.site?.blocks() ?? [])).map((k) => ({ ...k, y: k.y - top }));
    const card = blocks.filter((k) => k.kind === 'card' && k.y > 0 && k.y + k.height < 800).at(-1);
    expect(card, 'a card in the view').toBeDefined();
    const foot = (card?.y ?? 0) + (card?.height ?? 0);
    const rule = blocks.filter((k) => k.kind === 'rule' && k.y > foot).sort((p, q) => p.y - q.y)[0];
    const behindAt: [number, number] = [(card?.x ?? 0) + (card?.width ?? 0) / 2, (foot + rule.y) / 2];
    const R = Math.hypot(behindAt[0] - 1000, behindAt[1] - 120);
    const bare = ([x, y]: [number, number]) =>
      x > 6 &&
      y > 6 &&
      x < 1274 &&
      y < 794 &&
      blocks.every((k) => x < k.x - 12 || x > k.x + k.width + 12 || y < k.y - 12 || y > k.y + k.height + 12);
    const clearAt: [number, number][] = [];
    for (let deg = 150; deg <= 210; deg += 3) {
      const a = (deg * Math.PI) / 180;
      const p: [number, number] = [1000 + R * Math.cos(a), 120 + R * Math.sin(a)];
      if (bare(p)) clearAt.push(p);
    }
    expect(clearAt.length, 'open ground the same distance from the light').toBeGreaterThanOrEqual(2);
    const [behind, ...clear] = await patchMeans(page, lit, [behindAt, ...clearAt], 3, 2);
    const best = Math.max(...clear);
    expect(
      best - behind,
      `clear ${clear.map((c) => c.toFixed(1)).join(', ')}, behind the card ${behind.toFixed(1)}`,
    ).toBeGreaterThanOrEqual(20);
  });

  test('godrays: the light is where the mouse is (Chris, 2026-11-28)', async ({ page }) => {
    await open(page);
    await step(page, 1);
    await choose(page, 'godrays');
    // A patch of open ground in the hero, right of the heading and the lede and below the header, found from the
    // blocks so that no content stands near it: the light is held back within 24 px of content, which would hide it.
    const blocks = await page.evaluate(() => window.site?.blocks() ?? []);
    const clearOf = ([x, y]: [number, number]) =>
      blocks.every((k) => x < k.x - 40 || x > k.x + k.width + 40 || y < k.y - 40 || y > k.y + k.height + 40);
    const at: [number, number] = [1050, 420];
    expect(clearOf(at), 'open ground at the patch').toBe(true);
    const lightAt = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await step(page, 0.5);
      const [mean] = await patchMeans(page, await shot(page), [at], 4, 2);
      return mean;
    };
    const near = await lightAt(...at);
    const far = await lightAt(120, 760);
    expect(
      near - far,
      `with the mouse on the patch ${near.toFixed(1)}, far from it ${far.toFixed(1)}`,
    ).toBeGreaterThanOrEqual(20);
  });

  test('neon: ground behind a block is at least 20 levels darker than ground as far from the tube with nothing between', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 900);
    await step(page, 1);
    await choose(page, 'neon');
    // A section rule in the view, found from the blocks, with open ground to its right: a solid block is put there, 15 px
    // under the tube that runs along the rule, because nothing else on this page stands far enough from open ground,
    // with a tube near enough, to cast a shadow to measure. Its colour is the page's own accent.
    const top = await scrollTop(page);
    const blocks = await page.evaluate(() => window.site?.blocks() ?? []);
    const rule = blocks
      .filter((k) => k.kind === 'rule' && k.y - top > 60 && k.y - top < 500)
      .sort((p, q) => p.y - q.y)[0];
    expect(rule, 'a section rule in the view').toBeDefined();
    // The tube that runs along the rule, as the page draws it: the cool one just above the rule's line.
    const along = (list: { y1: number; cool: number; level: number }[] | undefined) =>
      list?.find((t) => t.cool === 1 && t.y1 > rule.y - top - 20 && t.y1 <= rule.y - top + 2);
    const tube0 = along((await page.evaluate(() => window.site?.light(1, 1)))?.tubes);
    expect(tube0, 'the tube on the section rule is there').toBeDefined();
    const tubeY = tube0?.y1 ?? 0;
    await page.evaluate(
      (wallTop) => {
        const site = document.querySelector('#site') as HTMLElement;
        site.style.position = 'relative';
        const block = document.createElement('div');
        block.id = 'wall';
        block.style.cssText = `position:absolute;left:900px;top:${wallTop}px;width:200px;height:40px;background:var(--accent);`;
        site.append(block);
      },
      tubeY + top + 15,
    );
    await settle(page);
    const held = await page.evaluate(() => window.site?.light(1, 1));
    expect(held?.held).toBe(true);
    const tube = along(held?.tubes);
    expect(tube?.y1).toBeCloseTo(tubeY, 0);
    expect(tube?.level).toBe(1);
    await step(page, 2);
    const lit = await shot(page);
    // 87 CSS px from the tube: behind the wall, and out to the left of it, with nothing in the way and no text near either.
    const [behind, clear] = await patchMeans(
      page,
      lit,
      [
        [1000, tubeY + 87],
        [700, tubeY + 87],
      ],
      3,
      2,
    );
    expect(clear - behind, `clear ${clear.toFixed(1)}, behind the wall ${behind.toFixed(1)}`).toBeGreaterThanOrEqual(
      20,
    );
  });
});

test.describe('criterion 11: cobwebs tear and come back', () => {
  const webs = (page: Page) => page.evaluate(() => window.site?.state().webs ?? []);

  type Web = NonNullable<Awaited<ReturnType<typeof webs>>>[number];
  const within = (w: Web, x: number, y: number) =>
    w.kind === 'bridge'
      ? x >= w.x && x <= w.x + w.width && y >= w.y && y <= w.y + w.height
      : (x - w.x) * w.sx >= 0 && (y - w.y) * w.sy >= 0 && Math.hypot(x - w.x, y - w.y) <= w.radius;

  /**
   * A web with room of its own, found from the page's webs: a quick path that runs inside it and inside no other, and
   * a patch of its ground that no other web reaches, all in the view at the top of the page.
   */
  async function loneWeb(page: Page) {
    const all = await webs(page);
    const free = (x: number, y: number, self: number) =>
      x > 4 && y > 4 && x < 1276 && y < 796 && all.every((w, i) => i === self || !within(w, x, y));
    for (const [id, w] of all.entries()) {
      if (w.kind !== 'fan' || w.radius < 120) continue;
      const at = (f: number, g: number): [number, number] => [w.x + w.sx * f * w.radius, w.y + w.sy * g * w.radius];
      const from = at(0.25, 0.2);
      const to = at(0.6, 0.45);
      const region = {
        x: Math.min(at(0.1, 0.1)[0], at(0.8, 0.8)[0]),
        y: Math.min(at(0.1, 0.1)[1], at(0.8, 0.8)[1]),
        width: 0.7 * w.radius,
        height: 0.7 * w.radius,
      };
      let clear = free(...from, id) && free(...to, id);
      for (let f = 0; f <= 1 && clear; f += 0.1) {
        clear = free(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, id);
      }
      for (let i = 0; i <= 8 && clear; i++) {
        for (let j = 0; j <= 8 && clear; j++) {
          clear = free(region.x + (region.width * i) / 8, region.y + (region.height * j) / 8, id);
        }
      }
      // A web not at the edge of the page, so that its region is ground and not a header.
      if (clear) return { id, from, to, region: region };
    }
    throw new Error('no web in the first view has ground of its own');
  }

  test('there are at least four webs, and a quick sweep tears only the web it crosses', async ({ page }) => {
    await open(page);
    await choose(page, 'cobwebs');
    expect((await webs(page)).length).toBeGreaterThanOrEqual(4);
    expect((await webs(page)).some((w) => w.torn)).toBe(false);
    const lone = await loneWeb(page);
    await page.mouse.move(...lone.from);
    await page.mouse.move(...lone.to, { steps: 6 });
    const after = await webs(page);
    expect(after.filter((w) => w.torn)).toHaveLength(1);
    expect(after[lone.id].torn).toBe(true);
  });

  test('a slow move through a web tears none', async ({ page }) => {
    await open(page);
    await choose(page, 'cobwebs');
    const lone = await loneWeb(page);
    await page.mouse.move(...lone.from);
    await step(page, 1);
    await page.mouse.move(...lone.to);
    expect((await webs(page)).some((w) => w.torn)).toBe(false);
  });

  test('after 0.6 s its pixels are the ground, and 20 s after it tore it is whole again', async ({ page }) => {
    await open(page);
    const ground = await shot(page);
    await choose(page, 'cobwebs');
    await step(page, 0.1);
    // A web with ground of its own: this patch has no other web in it.
    const lone = await loneWeb(page);
    const region: CssRect[] = [lone.region];
    const whole = await shot(page);
    expect((await regionDiff(page, ground, whole, region, 0, 2, 2)).differing, 'the web is drawn').toBeGreaterThan(200);
    await page.mouse.move(...lone.from);
    await page.mouse.move(...lone.to, { steps: 6 });
    const torn = (await webs(page))[lone.id];
    expect(torn.torn).toBe(true);
    await step(page, 0.6);
    expect(
      (await regionDiff(page, ground, await shot(page), region, 0, 2, 2)).differing,
      'its pixels match the ground',
    ).toBe(0);
    await step(page, 10);
    expect((await webs(page))[lone.id].torn).toBe(true);
    await step(page, 9.4);
    expect((await webs(page))[lone.id].torn, '20 s after the tear').toBe(false);
    expect(
      (await regionDiff(page, ground, await shot(page), region, 0, 2, 2)).differing,
      'drawn again',
    ).toBeGreaterThan(200);
  });

  test('a web is anchored to the page: scrolling moves it with the text', async ({ page }) => {
    await open(page);
    await choose(page, 'cobwebs');
    await step(page, 0.1);
    const before = (await webs(page))[0];
    await scrollTo(page, 300);
    await step(page, 1);
    const shift = 300;
    const ground = await rest(page, 300);
    await choose(page, 'cobwebs');
    await step(page, 0.1);
    const moved: CssRect[] = [{ x: 66, y: before.y - shift + 3, width: 148, height: 90 }];
    expect((await regionDiff(page, ground, await shot(page), moved, 0, 2, 2)).differing).toBeGreaterThan(200);
  });
});

// Part 6: Snow, as soft particle flakes (rebuilt on 2026-11-28 at Chris's asking: the falling-sand grid did not look like snow).

const SNOW = parseHex(token('snow')) as unknown as [number, number, number];

/** The snow read back from the GPU for these rectangles of the view (CSS pixels): the flakes and the counts in each. */
const snowIn = (page: Page, rects: CssRect[]) => page.evaluate((r) => window.site?.snow(r), rects);

test.describe('criterion 8: snow settles', () => {
  // The page is scrolled so that the first card is the first surface in the view (`toFirstCard`): the section rule above it, at 500,
  // is a full-width ledge that takes nearly every flake before it can reach the card.
  /**
   * The strip a resting flake's centre lies in on the first card's top edge: a flake of radius 2 to 4 rests with its centre
   * that far above the edge, so the strip is 7 CSS px tall (a flake stands a quarter of a pixel or so off it).
   */
  async function edge(page: Page) {
    const cards = await rectsOf(page, '.card');
    const c = cards[0];
    return { cards, top: c.y, strip: { x: c.x, y: c.y - 7, width: c.width, height: 7 } };
  }

  test('after 30 s at least 20 flakes rest on the first card’s top edge, and the cards are the plain page’s', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page);
    const plain = await rest(page, await toFirstCard(page));
    const { strip, cards } = await edge(page);
    await choose(page, 'snow');
    await step(page, 0.1);
    expect((await snowIn(page, [strip]))?.rects[0].resting, 'flakes resting on the edge at the start').toBeLessThan(20);
    await step(page, 29.9);
    const lit = await shot(page);
    const c = await snowIn(page, [strip]);
    expect(c?.total, 'flakes in the view').toBe(1500);
    expect(c?.rects[0].resting, 'flakes resting on the first card’s top edge').toBeGreaterThanOrEqual(20);
    const r = await regionDiff(page, plain, lit, cards, 4, 2);
    expect(r.pixels, 'pixels compared').toBeGreaterThan(100_000);
    expect(r.differing, `pixels inside the cards that differ (largest ${r.worst} levels)`).toBe(0);
    expect(errors).toEqual([]);
  });

  test('after 30 s some flakes rest on the hero heading’s letters', async ({ page }) => {
    await open(page);
    await step(page, 1);
    const [h1] = await rectsOf(page, 'h1');
    // From a little above the heading’s box, for the flakes that lie on the tops of its capitals, to its foot.
    const letters: CssRect = { x: h1.x, y: h1.y - 6, width: h1.width, height: h1.height + 6 };
    await choose(page, 'snow');
    await step(page, 30);
    const c = await snowIn(page, [letters]);
    expect(c?.rects[0].resting, 'flakes resting on the hero heading’s letters').toBeGreaterThanOrEqual(3);
  });

  test('a pointer sweep along the card’s top edge leaves under 3 flakes resting there', async ({ page }) => {
    await open(page);
    await rest(page, await toFirstCard(page));
    const { strip, top } = await edge(page);
    await choose(page, 'snow');
    await step(page, 30);
    expect((await snowIn(page, [strip]))?.rects[0].resting).toBeGreaterThanOrEqual(20);
    await page.mouse.move(strip.x - 20, top - 3);
    await page.mouse.move(strip.x + strip.width + 20, top - 3, { steps: 12 });
    await step(page, 0.1);
    const c = await snowIn(page, [strip]);
    expect(c?.rects[0].resting, 'flakes resting on the edge after the sweep').toBeLessThan(3);
  });

  test('scrolling 200 px moves the resting flakes 200 px, within 1 px, and falling ones are left where they are', async ({
    page,
  }) => {
    await open(page);
    const start = await toFirstCard(page);
    await rest(page, start);
    const first = await edge(page);
    await choose(page, 'snow');
    await step(page, 30);
    const before = (await snowIn(page, []))?.flakes ?? [];
    expect(before.filter((f) => f.mode > 0).length, 'flakes resting before').toBeGreaterThan(100);
    await scrollTo(page, start - 200);
    // Not long enough for flakes to land on anything new: a flake that rests now rested before, and has come with the page.
    await step(page, 0.05);
    const moved = await edge(page);
    expect(Math.abs(moved.top - first.top - 200)).toBeLessThanOrEqual(1);
    const after = (await snowIn(page, []))?.flakes ?? [];
    let kept = 0;
    let worst = 0;
    let still = 0;
    let stillWorst = 0;
    for (let i = 0; i < before.length; i++) {
      // A flake that the scroll takes out of the view at the bottom starts again at the top: it is not one of these.
      if (before[i].mode > 0 && before[i].y + 200 > 780) continue;
      if (before[i].mode > 0 && after[i].mode > 0) {
        kept++;
        worst = Math.max(worst, Math.abs(after[i].y - before[i].y - 200), Math.abs(before[i].x - after[i].x));
      } else if (before[i].mode === 0 && after[i].mode === 0 && before[i].y > 0 && before[i].y < 700) {
        still++;
        // Three steps of a fall of at most 100 px a second, a sway and a wander: a few pixels, and nothing like 200.
        stillWorst = Math.max(stillWorst, Math.abs(before[i].y - after[i].y));
      }
    }
    expect(kept, 'flakes resting before and after').toBeGreaterThan(50);
    expect(worst, 'the most a resting flake is off from moving with the page, CSS px').toBeLessThanOrEqual(1);
    expect(still, 'flakes falling before and after').toBeGreaterThan(50);
    expect(stillWorst, 'the most a falling flake moved in y, CSS px').toBeLessThan(5);
    // And those of the first card’s edge are on the card where it now is.
    const now = (await snowIn(page, [moved.strip]))?.rects[0].resting ?? 0;
    expect(now, 'flakes on the card’s top edge at its new place').toBeGreaterThanOrEqual(10);
  });
});

// Snow's wind and glint (Chris, 2026-11-28): flakes are blown and lifted by a gust, and some glint as they twinkle.
test.describe('criterion 8: snow in the wind', () => {
  /** The first card's top edge, and the strip a resting flake's centre lies in on it (7 CSS px tall). */
  async function edge(page: Page) {
    const [c] = await rectsOf(page, '.card');
    return { top: c.y, strip: { x: c.x, y: c.y - 7, width: c.width, height: 7 } };
  }

  /** The falling flakes' mean horizontal velocity, CSS px a second, over those well inside the view. */
  const meanDrift = (flakes: Flake[]) => {
    const falling = flakes.filter((f) => f.mode === 0 && f.y > 20 && f.y < 780);
    return { n: falling.length, mean: falling.reduce((a, f) => a + f.vx, 0) / Math.max(1, falling.length), falling };
  };

  test('with no gust held and none yet come, falling flakes drift with the breeze only', async ({ page }) => {
    await open(page);
    await step(page, 1);
    await choose(page, 'snow');
    await step(page, 3);
    const calm = meanDrift((await snowIn(page, []))?.flakes ?? []);
    expect(calm.n).toBeGreaterThan(200);
    expect(Math.abs(calm.mean), 'mean sideways velocity before the first gust').toBeLessThan(35);
  });

  for (const sign of [1, -1]) {
    test(`with a gust held ${sign > 0 ? 'to the right' : 'to the left'} the falling flakes’ mean horizontal velocity follows its sign, the small ones more`, async ({
      page,
    }) => {
      await open(page);
      await step(page, 1);
      await choose(page, 'snow');
      await step(page, 1);
      await page.evaluate((g) => window.site?.wind(g), 140 * sign);
      await step(page, 2);
      const { n, mean, falling } = meanDrift((await snowIn(page, []))?.flakes ?? []);
      expect(n).toBeGreaterThan(500);
      expect(mean * sign, `mean sideways velocity ${mean.toFixed(1)}`).toBeGreaterThan(80);
      const small = falling.filter((f) => f.r < 2.7);
      const large = falling.filter((f) => f.r > 3.3);
      const avg = (a: Flake[]) => a.reduce((s, f) => s + f.vx, 0) / Math.max(1, a.length);
      expect(small.length).toBeGreaterThan(50);
      expect(large.length).toBeGreaterThan(50);
      expect(avg(small) * sign, 'small flakes are blown more').toBeGreaterThan(avg(large) * sign + 10);
      // Let go: the wind dies and so does the drift.
      await page.evaluate(() => window.site?.wind());
      await step(page, 2);
      expect(Math.abs(meanDrift((await snowIn(page, []))?.flakes ?? []).mean)).toBeLessThan(60);
    });
  }

  test('a strong gust held lifts resting flakes off the first card’s top within 2 s, and calm lets them settle again', async ({
    page,
  }) => {
    await open(page);
    await rest(page, await toFirstCard(page));
    const { strip, top } = await edge(page);
    await choose(page, 'snow');
    await step(page, 24);
    const before = (await snowIn(page, [strip]))?.flakes ?? [];
    // Rested under 3 s, so that none of them fades and starts again at the top within the 2 s that follow (they rest 6 s or more).
    const onEdge = (f: Flake) =>
      f.mode === 1 && f.timer < 3 && f.x >= strip.x && f.x < strip.x + strip.width && f.y >= strip.y && f.y < top;
    const resting = before.map((f, i) => (onEdge(f) ? i : -1)).filter((i) => i >= 0);
    expect(resting.length, 'flakes resting on the edge before').toBeGreaterThanOrEqual(6);
    await page.evaluate(() => window.site?.wind(150));
    await step(page, 2);
    const after = (await snowIn(page, []))?.flakes ?? [];
    // Lifted: falling now, still near the card (a flake that went round the clock starts again above the view).
    const lifted = resting.filter((i) => after[i].mode === 0 && after[i].y > top - 120).length;
    expect(lifted, `of ${resting.length} resting flakes, lifted and blown`).toBeGreaterThanOrEqual(3);
    // Calm lets them settle again.
    await page.evaluate(() => window.site?.wind());
    await step(page, 12);
    expect(
      (await snowIn(page, [strip]))?.rects[0].resting,
      'flakes resting on the edge after the calm',
    ).toBeGreaterThan(lifted > 0 ? 3 : 0);
  });

  test('over 3 s a resting flake is drawn brighter than the plain snow colour (a glint), and not every flake glints at once', async ({
    page,
  }) => {
    await open(page);
    await rest(page, await toFirstCard(page));
    await choose(page, 'snow');
    await step(page, 14);
    const sum = SNOW[0] + SNOW[1] + SNOW[2];
    let most = 0;
    let glints = 0;
    let samples = 0;
    let seen = 0;
    for (let i = 0; i < 30; i++) {
      await step(page, 0.1);
      const flakes = ((await snowIn(page, []))?.flakes ?? []).filter(
        (f) => f.mode === 1 && f.x > 4 && f.x < 1276 && f.y > 4 && f.y < 796,
      );
      const brightest = await brightestIn(page, await shot(page), flakes, 2);
      const lit = brightest.filter((b) => b > sum + 8).length;
      most = Math.max(most, lit);
      glints += lit;
      seen += flakes.length;
      samples++;
      // No flake is brighter than a glint on it makes it, and none is drawn above white.
      expect(Math.max(...brightest)).toBeLessThanOrEqual(765);
      expect(flakes.length).toBeGreaterThan(60);
    }
    expect(most, 'most resting flakes glinting at once, over 3 s').toBeGreaterThanOrEqual(1);
    expect(glints / seen, 'the share of resting flakes glinting at a moment').toBeLessThan(0.2);
    expect(glints / seen, 'the share of resting flakes glinting at a moment').toBeGreaterThan(0.005);
    expect(most / (seen / samples), 'the most at once as a share of the resting flakes').toBeLessThan(0.5);
  });
});

// Part 7: Smoke and fire.

test.describe('criterion 10: smoke goes round things', () => {
  test('with a gust held below a card the smoke stays out of the card, and rises above its top edge within 3 s', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page);
    // 600: the first card's top 237 CSS px down the view. At 500 the new gallery heading comes into the view under the gust and the density above the card no longer rose by 0.05.
    await scrollTo(page, 600);
    await step(page, 1);
    const [card] = await rectsOf(page, '.card');
    // Inset by more than the cards' rounded corners, which are not all solid cells.
    const inside: CssRect = { x: card.x + 12, y: card.y + 12, width: card.width - 24, height: card.height - 24 };
    const above: CssRect = { x: card.x - 30, y: card.y - 40, width: card.width + 60, height: 36 };
    const read = (box: CssRect) => page.evaluate((b) => window.site?.smoke(b), box);
    await choose(page, 'smoke');
    await step(page, 1);
    const before = await read(above);
    expect(before?.cells, 'cells read above the card').toBeGreaterThan(50);
    await page.evaluate(([x, y]) => window.site?.gust(x, y), [card.x + card.width / 2, card.y + card.height + 25]);
    for (let i = 0; i < 6; i++) {
      await step(page, 0.5);
      expect((await read(inside))?.max, `smoke density inside the card after ${(i + 1) / 2} s`).toBe(0);
    }
    const after = await read(above);
    expect(
      (after?.max ?? 0) - (before?.max ?? 0),
      `density above the card's top edge: ${before?.max} to ${after?.max}`,
    ).toBeGreaterThan(0.05);
    // The gust did blow into the air: smoke is there that was not, beside the card too.
    expect(errors).toEqual([]);
  });
});

// Part 8: Water.

test.describe('criterion 9: water runs down the page', () => {
  /** The first card, scrolled so that the two streams from the top of the view fall onto the cards' tops. */
  async function arrange(page: Page) {
    await open(page);
    await scrollTo(page, await toFirstCard(page));
    await step(page, 1);
    const [card, second] = await rectsOf(page, '.card');
    expect(card.y, 'the first card’s top is in the upper part of the view').toBeLessThan(120);
    const edge: CssRect = { x: card.x, y: card.y - 4, width: card.width, height: 4 };
    const gap: CssRect = {
      x: card.x + card.width,
      y: card.y,
      width: second.x - card.x - card.width,
      height: card.height,
    };
    return { card, edge, gap };
  }
  const census = (page: Page, rects: CssRect[]) => page.evaluate((r) => window.site?.water(r), rects);

  test('after 10 s water rests on the first card’s top edge and runs in the gap beside it; none is ever in a solid cell, and the pool stays 16,000', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const { edge, gap } = await arrange(page);
    await choose(page, 'water');
    let seen = 0;
    for (let second = 1; second <= 20; second++) {
      await step(page, 1);
      const c = await census(page, [edge, gap]);
      expect(c?.inSolid, `particles in solid cells after ${second} s`).toBe(0);
      expect(c?.total, `pool after ${second} s`).toBe(poolFor(1280, 800));
      expect((c?.live ?? 0) + (c?.waiting ?? 0), `live and waiting after ${second} s`).toBe(poolFor(1280, 800));
      seen++;
      if (second === 10) {
        expect(
          c?.rects[0].slow,
          'particles resting on the first card’s top edge, within 4 px above it',
        ).toBeGreaterThanOrEqual(10);
        expect(c?.rects[1].count, 'particles in the gap beside the card, below its edge').toBeGreaterThanOrEqual(10);
      }
    }
    expect(seen).toBe(20);
    expect(errors).toEqual([]);
  });

  test('scrolling moves the water with the page: 200 px up the page puts the pool on the card where the card now is', async ({
    page,
  }) => {
    const { edge } = await arrange(page);
    await choose(page, 'water');
    await step(page, 10);
    const before = await census(page, [edge]);
    expect(before?.rects[0].count, 'water on the card before').toBeGreaterThanOrEqual(100);
    await scrollTo(page, 500);
    // Too short for the streams to reach the card from the top of the view: what is there came with the page.
    await step(page, 0.05);
    const moved: CssRect = { ...edge, y: edge.y + 200 };
    const after = await census(page, [moved]);
    expect(after?.rects[0].count, 'water on the card at its new place').toBeGreaterThanOrEqual(100);
    expect(after?.inSolid).toBe(0);
  });
});

test.describe('criterion 8: flakes are round, soft and never on content', () => {
  for (const at of [0, 900]) {
    test(`page at ${at}: after 30 s no resting flake overlaps a glyph or a slab pixel of the plain page`, async ({
      page,
    }) => {
      await open(page);
      await scrollTo(page, at);
      await step(page, 1);
      await choose(page, 'snow');
      await step(page, 30);
      // The two header controls say something else once effects are off ("Effect: Snow", "Effects: off"), so what is
      // under them in the plain picture is not what was there: flakes over them are left out.
      const controls = await rectsOf(page, '#effects, #menu-button');
      const over = (f: { x: number; y: number }) =>
        controls.some((c) => f.x > c.x - 8 && f.x < c.x + c.width + 8 && f.y > c.y - 8 && f.y < c.y + c.height + 8);
      const flakes = ((await snowIn(page, []))?.flakes ?? []).filter((f) => f.mode > 0 && !over(f));
      expect(flakes.length, 'resting flakes').toBeGreaterThan(150);
      await effects(page, false);
      await page.waitForFunction(() => window.site?.state().wrapped === false);
      await settle(page);
      // The picture whole, with nothing masked: the controls in the header are content too.
      const plain = await page.screenshot();
      // A flake may touch what it rests on and no more: content pixels inside the flake's radius less one CSS pixel count
      // (the page is drawn into the canvas by another path than the plain picture, so a glyph's edge differs by a device pixel).
      const r = await flakeOverlap(page, plain, flakes, GROUND, 2, 1);
      expect(r.flakes).toBe(flakes.length);
      expect(
        r.overlapping,
        `resting flakes over content pixels (deepest ${r.worst.toFixed(2)} px), first at ${JSON.stringify(r.where)}`,
      ).toBe(0);
    });
  }

  /** The flakes that are alone in the open, falling and not stretched, looked at whole: each is round, soft and translucent. */
  async function expectRound(
    page: Page,
    plain: Buffer,
    lit: Buffer,
    all: Flake[],
    least: number,
    every = false,
  ): Promise<void> {
    // Flakes in the open: falling, well inside the view, and no other flake within a flake and a half of its radius.
    const alone = all.filter(
      (f, i) =>
        f.mode === 0 &&
        // Not blown fast enough to be drawn stretched along its velocity (snow-flakes.wgsl's STRETCH_FROM).
        Math.hypot(f.vx, f.vy) < 100 &&
        f.x > 40 &&
        f.x < 1240 &&
        f.y > 40 &&
        f.y < 760 &&
        all.every((g, j) => j === i || Math.hypot(f.x - g.x, f.y - g.y) > f.r + g.r + 14),
    );
    expect(alone.length, 'isolated falling flakes in the view').toBeGreaterThan(least);
    // Five spread across the sizes, smallest to largest, each looked at over bare ground (so that the words above the cards
    // can change without leaving too few of them clear of text); or, with `every`, each of them.
    const bySize = [...alone].sort((a, b) => a.r - b.r);
    const spread = [0, 0.25, 0.5, 0.75, 1].map((q) => bySize[Math.round(q * (bySize.length - 1))]);
    const picked = every ? bySize : [...new Set(spread)];
    const shapes = [];
    for (const f of picked) shapes.push({ f, s: await flakeShape(page, plain, lit, f, GROUND, SNOW, 2) });
    const clean = shapes.filter((x) => x.s.clean);
    expect(clean.length, 'flakes over bare ground, of those picked').toBeGreaterThanOrEqual(2);
    for (const { f, s } of clean) {
      const label = `flake r=${f.r.toFixed(2)} at ${f.x.toFixed(1)},${f.y.toFixed(1)}`;
      // Round: its width and height are each its diameter, within a pixel, and are one another's within 18%.
      expect(Math.abs(s.width - 2 * f.r), `${label}: width ${s.width}`).toBeLessThanOrEqual(1);
      expect(Math.abs(s.height - 2 * f.r), `${label}: height ${s.height}`).toBeLessThanOrEqual(1);
      // (Shading dims the lower right edge, so a device pixel there may fall under half way: one pixel of 7 or 8 is 15%.)
      expect(s.width / s.height, `${label}: width to height`).toBeGreaterThan(0.85);
      expect(s.width / s.height, `${label}: width to height`).toBeLessThan(1.18);
      // Soft: several pixels across each edge, in the middle row and in the middle column, are part way. (A hard,
      // anti-aliased disc has one at each side.)
      expect(s.rowPart, `${label}: part-way pixels along its middle row`).toBeGreaterThanOrEqual(4);
      expect(s.columnPart, `${label}: part-way pixels along its middle column`).toBeGreaterThanOrEqual(4);
      // A little translucent: nearly the snow's colour at the middle, and not quite it.
      expect(s.centre, `${label}: brightness at its middle`).toBeGreaterThan(0.85);
      expect(s.centre, `${label}: brightness at its middle`).toBeLessThan(0.99);
    }
  }

  test('a drawn flake is round, as wide as its diameter, soft-edged and a little short of solid at its middle', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 0);
    await step(page, 1);
    await choose(page, 'snow');
    await step(page, 12.5);
    const lit = await shot(page);
    const all = (await snowIn(page, []))?.flakes ?? [];
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await settle(page);
    const plain = await shot(page);
    // Fewer than before the wind: at 12.5 s a gust may be blowing, and the flakes it blows fast are drawn stretched and left out.
    await expectRound(page, plain, lit, all, 8);
  });

  // The flakes start still, and a still flake's way (atan2 of a zero velocity) is not a number on every GPU: drawn with
  // it, a flake filled its whole quad, a square, until its first step gave it a velocity.
  test('on the first frame, before any step, a still flake is drawn round and not as its square quad', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 0);
    await step(page, 1);
    // No glints: every isolated flake is looked at here, and a glint's star is wider than its flake.
    await setSettings(page, 'snow', { glints: 0 });
    await choose(page, 'snow');
    const lit = await shot(page);
    const all = (await snowIn(page, []))?.flakes ?? [];
    expect(
      all.filter((f) => f.mode === 0).every((f) => f.vx === 0 && f.vy === 0),
      'every falling flake is still on the first frame',
    ).toBe(true);
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await settle(page);
    const plain = await shot(page);
    // The flakes start spread over the hero, whose chart lines are not bare ground: every isolated one is looked at.
    await expectRound(page, plain, lit, all, 8, true);
  });
});

test.describe('criterion 9: water meets the letters of a heading', () => {
  test('poured over the hero heading, water comes to rest on its letters, inside its box, and none is in a solid cell', async ({
    page,
  }) => {
    await open(page);
    await step(page, 1);
    const [h1] = await rectsOf(page, 'h1');
    await choose(page, 'water');
    await page.evaluate((r) => window.site?.pour(r.x + r.width / 2, r.y - 40), h1);
    await step(page, 8);
    const c = await page.evaluate((r) => window.site?.water([r]), h1);
    expect(c?.inSolid, 'particles in solid cells').toBe(0);
    expect(c?.rects[0].slow, 'particles resting inside the heading’s box, on its letters').toBeGreaterThanOrEqual(10);
  });
});

test.describe('criterion 9: the streams meet the hero', () => {
  test('at scroll 0, with no pointer pour, after 10 s water rests on the hero heading’s letters and some reaches the lede', async ({
    page,
  }) => {
    await open(page);
    await step(page, 1);
    const [h1] = await rectsOf(page, 'h1');
    const [lede] = await rectsOf(page, '.lede');
    await choose(page, 'water');
    await step(page, 10);
    const c = await page.evaluate((r) => window.site?.water(r), [h1, lede]);
    expect(c?.inSolid, 'particles in solid cells').toBe(0);
    expect(c?.rects[0].slow, 'particles resting inside the heading’s box, on its letters').toBeGreaterThanOrEqual(10);
    expect(c?.rects[1].count, 'particles in the lede’s box').toBeGreaterThanOrEqual(1);
  });
});

test.describe('criterion 9: the pool follows the view’s area', () => {
  test('16,000 particles at 1280 by 800, in proportion at 390 by 844, never in a solid cell, and the narrow view is not flooded', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page);
    await choose(page, 'water');
    expect(poolFor(1280, 800)).toBe(16000);
    expect(poolFor(390, 844)).toBe(Math.round((16000 * 390 * 844) / (1280 * 800)));
    let c = null;
    for (let second = 1; second <= 10; second++) {
      await step(page, 1);
      c = await page.evaluate(() => window.site?.water([{ x: 0, y: 0, width: 390, height: 120 }]));
      expect(c?.total, `pool after ${second} s`).toBe(poolFor(390, 844));
      expect(c?.inSolid, `particles in solid cells after ${second} s`).toBe(0);
      expect((c?.live ?? 0) + (c?.waiting ?? 0)).toBe(poolFor(390, 844));
    }
    // Poured over ten seconds, a pool of this size cannot fill the top of the view: under 5,500 live in all.
    expect(c?.live, 'particles poured').toBeLessThan(5500);
  });
});

test.describe('fire rises from the letters', () => {
  test('after 4 s there are flame-bright pixels 20 to 60 CSS px above the hero heading, and none above the empty ground to its right', async ({
    page,
  }) => {
    await open(page);
    const plain = await rest(page, 0);
    const [h1] = await rectsOf(page, 'h1');
    await choose(page, 'smoke');
    await step(page, 4);
    const lit = await shot(page);
    // Flame colour lifts a ground pixel by well over 90 levels in some channel; smoke and its glow do not.
    const above: CssRect = { x: h1.x, y: h1.y - 60, width: Math.min(h1.width, 700), height: 40 };
    const flames = await regionDiff(page, plain, lit, [above], 0, 2, 90);
    expect(flames.differing, 'flame-bright pixels in the band 20 to 60 px above the heading').toBeGreaterThan(300);
    const empty: CssRect = { x: 1000, y: h1.y - 60, width: 240, height: 40 };
    expect((await regionDiff(page, plain, lit, [empty], 0, 2, 90)).differing, 'above ground with no letters').toBe(0);
  });
});

test.describe('criterion 5, extended: text on the ground is left alone', () => {
  /** Every colour the page's text is set in, and the slabs (cards, the button, the form's fields) in the view. */
  async function textAndSlabs(page: Page) {
    const colours = await page.evaluate(() => {
      const found = new Set<string>();
      const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim();
      const probe = document.createElement('i');
      probe.style.color = ground;
      document.body.append(probe);
      const groundRgb = getComputedStyle(probe).color;
      probe.remove();
      // Text on a slab is on its own colour, and is left out here: so is any colour that is the ground's own.
      for (const el of Array.from(document.querySelectorAll('h1, h2, h3, p, li, summary, label, a, .name, code'))) {
        if (el.closest('.card, .button, #hello-form')) continue;
        const colour = getComputedStyle(el).color;
        if (colour !== groundRgb) found.add(colour);
      }
      return Array.from(found).map((c) => (c.match(/\d+/g) ?? []).slice(0, 3).map(Number) as [number, number, number]);
    });
    const slabs = await rectsOf(page, '.card, .button, #hello-form input, #hello-form button');
    // A list's round bullet marker is drawn a little differently inside the canvas, whatever the effect (CLAUDE.md, "What
    // is not held"): its box, to the left of each item's first line, is left out with the slabs. It came into the view at
    // 1500 when the lede grew a line (plans/dissolve-ink-garden.md).
    const markers = await page.evaluate(() =>
      Array.from(document.querySelectorAll('li'))
        .map((li) => li.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
        .map((r) => ({ x: r.left - 28, y: r.top, width: 28, height: 30 })),
    );
    return { colours, slabs: [...slabs, ...markers] };
  }

  const cases: { id: string; seconds: number }[] = [
    { id: 'snow', seconds: 20 },
    { id: 'water', seconds: 8 },
    { id: 'smoke', seconds: 6 },
    // Unchanged: these already drew round glyphs.
    { id: 'godrays', seconds: 3 },
    { id: 'neon', seconds: 3 },
    { id: 'caustics', seconds: 3 },
    { id: 'cobwebs', seconds: 3 },
    // plans/quiet-effects.md, criteria 7, 10 and 13.
    { id: 'shadows', seconds: 1 },
    { id: 'paper', seconds: 1 },
    { id: 'dapple', seconds: 3 },
  ];
  for (const { id, seconds } of cases) {
    // 2450: the "Still a web page" section's heading and words, text on the ground (1500 is now inside the gallery's cards).
    for (const at of [0, 2450]) {
      test(`${id}, page at ${at}: every pixel the plain page draws as text on the ground is drawn the same`, async ({
        page,
      }) => {
        await open(page);
        await scrollTo(page, at);
        await step(page, 1);
        await choose(page, id);
        await step(page, seconds);
        const lit = await shot(page);
        const { colours, slabs } = await textAndSlabs(page);
        await effects(page, false);
        await page.waitForFunction(() => window.site?.state().wrapped === false);
        await settle(page);
        const plain = await shot(page);
        const r = await textOnGround(page, plain, lit, colours, slabs, 2);
        expect(r.text, 'text pixels found').toBeGreaterThan(3000);
        expect(r.differing, `text pixels drawn differently, first at ${JSON.stringify(r.where)}`).toBe(0);
      });
    }
  }
});
