// Criteria 8 and 9 of plans/shader-brochure.md, and the effects control's own edge cases: the real control worked by
// mouse and keyboard, reduced motion at load and changed while open, ten quick presses, and its size and width.
import { expect, test, type Page } from '@playwright/test';
import { effects, open, scrollRange, scrollTo, scrollTop, settle, state, step, watchErrors } from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const control = (page: Page) => page.locator('#effects');

/** Where every heading sits relative to the top of the view: the content at the top, as a reader sees it. */
function tops(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const el of Array.from(document.querySelectorAll('h1, h2, h3, #hello'))) {
      out[el.id || el.textContent] = el.getBoundingClientRect().top;
    }
    return out;
  });
}

async function expectSameTops(page: Page, before: Record<string, number>, label: string) {
  const after = await tops(page);
  expect(Object.keys(after)).toEqual(Object.keys(before));
  for (const key of Object.keys(before)) {
    expect(Math.abs(after[key] - before[key]), `${label}: ${key}`).toBeLessThanOrEqual(1);
  }
}

async function waitFor(page: Page, wrapped: boolean) {
  await page.waitForFunction((w) => window.site?.state().wrapped === w, wrapped);
  await page.waitForFunction(
    (w) => document.querySelector('#effects')?.getAttribute('aria-pressed') === String(w),
    wrapped,
  );
  await settle(page);
}

const focusedId = (page: Page) => page.evaluate(() => document.activeElement?.id);

test.describe('the control is a toggle', () => {
  test('aria-pressed and its words follow it, by mouse, Enter and Space', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await expect(control(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(control(page)).toHaveText('Effects: on');

    await control(page).click();
    await waitFor(page, false);
    await expect(control(page)).toHaveText('Effects: off');
    expect(await page.locator('canvas').count()).toBe(0);

    await control(page).focus();
    await page.keyboard.press('Enter');
    await waitFor(page, true);
    await expect(control(page)).toHaveText('Effects: on');
    expect(await page.locator('canvas').count()).toBe(1);

    await page.keyboard.press('Space');
    await waitFor(page, false);
    await expect(control(page)).toHaveText('Effects: off');
    await page.keyboard.press('Space');
    await waitFor(page, true);
    expect(errors).toEqual([]);
  });

  test('it is reached by Tab alone in both states, and is at least 44 by 44', async ({ page }) => {
    for (const on of [true, false]) {
      await open(page);
      await effects(page, on);
      await waitFor(page, on);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      let reached = false;
      for (let i = 0; i < 12 && !reached; i++) {
        await page.keyboard.press('Tab');
        reached = (await focusedId(page)) === 'effects';
      }
      expect(reached, `Tab reaches the control, effects ${on ? 'on' : 'off'}`).toBe(true);
      const box = await control(page).boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
      await page.keyboard.press('Enter');
      await waitFor(page, !on);
      expect(await focusedId(page)).toBe('effects');
    }
  });
});

test.describe('criterion 8: turning effects off or on keeps focus and the place', () => {
  const PLACES = ['the top', '40 px', 'half-way down', 'the bottom'] as const;

  async function goTo(page: Page, place: (typeof PLACES)[number]) {
    const range = await scrollRange(page);
    const to = { 'the top': 0, '40 px': 40, 'half-way down': Math.round(range / 2), 'the bottom': range }[place];
    await scrollTo(page, to);
    await step(page, 1);
  }

  for (const place of PLACES) {
    test(`by keyboard, at ${place}`, async ({ page }) => {
      await open(page);
      // Focus is put on the control as Tab would, without scrolling to it; the reader has since scrolled away.
      await control(page).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
      await goTo(page, place);
      const before = await tops(page);
      const at = await scrollTop(page);
      for (const key of ['Enter', 'Space', 'Space', 'Enter']) {
        const wasOn = (await state(page)).wrapped;
        await page.keyboard.press(key);
        await waitFor(page, !wasOn);
        expect(await focusedId(page), `focus after ${key}`).toBe('effects');
        expect(Math.abs((await scrollTop(page)) - at)).toBeLessThanOrEqual(1);
        await expectSameTops(page, before, `${place}, ${key}, effects ${!wasOn ? 'on' : 'off'}`);
      }
    });
  }

  // A mouse can press only what it can see, and the header scrolls away with the page: so by mouse, the places where
  // some of the control is in view.
  for (const place of ['the top', '40 px'] as const) {
    test(`by mouse, at ${place}`, async ({ page }) => {
      await open(page);
      await goTo(page, place);
      const before = await tops(page);
      const at = await scrollTop(page);
      for (let i = 0; i < 2; i++) {
        const wasOn = (await state(page)).wrapped;
        const box = await control(page).boundingBox();
        if (!box) throw new Error('no control');
        await page.mouse.click(box.x + box.width / 2, Math.max(box.y, 0) + 8);
        await waitFor(page, !wasOn);
        expect(await focusedId(page)).toBe('effects');
        expect(Math.abs((await scrollTop(page)) - at)).toBeLessThanOrEqual(1);
        await expectSameTops(page, before, `${place}, mouse, effects ${!wasOn ? 'on' : 'off'}`);
      }
    });
  }
});

test.describe('criterion 9: reduced motion', () => {
  test.describe('at load', () => {
    test.use({ reducedMotion: 'reduce' });

    test('the page loads plain, the control reads off, and pressing it works', async ({ page }) => {
      const errors = watchErrors(page);
      await open(page, { expect: 'plain' });
      expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
      expect((await state(page)).wrapped).toBe(false);
      expect(await page.locator('canvas').count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-htmlgpu-fx'))).toBe(false);
      await expect(control(page)).toHaveText('Effects: off');
      await expect(control(page)).toHaveAttribute('aria-pressed', 'false');
      await expect(control(page)).toBeEnabled();

      await control(page).click();
      await waitFor(page, true);
      await expect(control(page)).toHaveText('Effects: on');
      expect(await page.locator('canvas').count()).toBe(1);
      await page.waitForFunction(() => (window.site?.state().uploads ?? 0) >= 1);
      await step(page, 3);
      await page.mouse.click(1000, 300);
      await settle(page);
      expect((await state(page)).ripples).toBeGreaterThanOrEqual(1);
      expect(errors).toEqual([]);
    });
  });

  test.describe('changed while open', () => {
    test('the control follows the system until the visitor has used it', async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await waitFor(page, false);
      await expect(control(page)).toHaveText('Effects: off');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await waitFor(page, true);
      await expect(control(page)).toHaveText('Effects: on');

      // The visitor turns it off; the system then asks for no preference, and it stays off.
      await control(page).click();
      await waitFor(page, false);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await settle(page);
      await settle(page);
      expect((await state(page)).wrapped).toBe(false);
      await expect(control(page)).toHaveAttribute('aria-pressed', 'false');

      // And turns it on; the system then asks for reduce, and it stays on.
      await control(page).click();
      await waitFor(page, true);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await settle(page);
      await settle(page);
      expect((await state(page)).wrapped).toBe(true);
      await expect(control(page)).toHaveAttribute('aria-pressed', 'true');
      expect(errors).toEqual([]);
    });
  });
});

test.describe('rapid toggling', () => {
  for (const presses of [10, 9]) {
    test(`${presses} presses in one task leave one canvas or none, matching the final state`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await page.evaluate((n) => {
        const button = document.querySelector<HTMLButtonElement>('#effects');
        for (let i = 0; i < n; i++) button?.click();
      }, presses);
      const finalOn = presses % 2 === 0;
      await waitFor(page, finalOn);
      await step(page, 1);
      expect(await page.locator('canvas').count()).toBe(finalOn ? 1 : 0);
      expect(await page.locator('[data-htmlgpu-fx="page"]').count()).toBe(finalOn ? 1 : 0);
      await expect(control(page)).toHaveText(finalOn ? 'Effects: on' : 'Effects: off');
      expect((await state(page)).reason).toBeNull();
      expect(errors).toEqual([]);
    });
  }

  test('ten presses one after another, with the wrap in flight, leave one canvas or none', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    for (let i = 0; i < 10; i++) await control(page).click();
    await waitFor(page, true);
    expect(await page.locator('canvas').count()).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe('the control does not move the nav, and the page does not scroll sideways', () => {
  const WIDTHS = [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ];

  const navBox = (page: Page) => page.getByRole('navigation').boundingBox();

  for (const size of WIDTHS) {
    test(`at ${size.width} wide, on, off and unavailable`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page);
      const on = await navBox(page);
      await effects(page, false);
      await waitFor(page, false);
      const off = await navBox(page);
      expect(off).toEqual(on);

      const unavailable = await page.context().newPage();
      await unavailable.setViewportSize(size);
      await unavailable.addInitScript(() => {
        delete (Navigator.prototype as { gpu?: unknown }).gpu;
      });
      await open(unavailable, { expect: 'plain' });
      await expect(unavailable.locator('#effects')).toHaveText('Effects: unavailable in this browser');
      const gone = await navBox(unavailable);
      expect(gone?.x).toBeCloseTo(on?.x ?? -1, 0);
      expect(gone?.width).toBeCloseTo(on?.width ?? -1, 0);
      for (const p of [page, unavailable]) {
        expect(
          await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      }
      await unavailable.close();
    });
  }
});
