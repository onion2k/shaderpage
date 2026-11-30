// plans/scroll-stretch.md, criteria 2, 3, 5, 6 and 7 on the brochure with the clock held: Ripples no longer bends the
// scroll, Scroll stretch does, each of its two settings works alone, Ripples keeps three settings, and Scroll stretch
// is off under reduced motion. Criterion 1 is held in effects.spec.ts, 4 by the look pictures, 8 in drop.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { SETTINGS } from '../src/effects/settings';
import { choose, diff, effects, expectRest, open, scrollTop, setSettings, settle, shot, state, step } from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

/** Criterion 6's recipe of canvas.spec.ts: two wheel moves of 200 px, 0.1 s apart, and the frame after. Returns that frame. */
async function midScroll(page: Page): Promise<Buffer> {
  await page.mouse.move(640, 400);
  await settle(page);
  await step(page, 3); // the move's own ripple is gone
  expect((await state(page)).ripples).toBe(0);
  const before = await scrollTop(page);
  await page.mouse.wheel(0, 200);
  await settle(page);
  await step(page, 0.1);
  await page.mouse.wheel(0, 200);
  await settle(page);
  expect((await scrollTop(page)) - before).toBeGreaterThanOrEqual(399);
  await step(page, 0.016);
  expect((await state(page)).scroll).toBeGreaterThan(0.5);
  return shot(page);
}

/** Opens, chooses an effect with settings, and returns the frame mid-scroll and the frame once it has settled. */
async function scrolled(
  page: Page,
  id: string,
  values: Record<string, number> = {},
): Promise<{ mid: Buffer; settled: Buffer }> {
  await open(page);
  await setSettings(page, id, values);
  await choose(page, id);
  const mid = await midScroll(page);
  await step(page, 1);
  expect((await state(page)).scroll).toBe(0);
  return { mid, settled: await shot(page) };
}

/** How many pixels differ in each of the red, green and blue channels. */
async function channels(page: Page, a: Buffer, b: Buffer): Promise<{ r: number; g: number; b: number }> {
  const other = await page.context().newPage();
  try {
    return await other.evaluate(
      async ([x, y]) => {
        const decode = async (base64: string) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
            colorSpaceConversion: 'none',
            premultiplyAlpha: 'none',
          });
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no 2d context to decode with');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const [p, q] = [await decode(x), await decode(y)];
        const out = { r: 0, g: 0, b: 0 };
        for (let i = 0; i < p.data.length; i += 4) {
          if (p.data[i] !== q.data[i]) out.r++;
          if (p.data[i + 1] !== q.data[i + 1]) out.g++;
          if (p.data[i + 2] !== q.data[i + 2]) out.b++;
        }
        return out;
      },
      [a.toString('base64'), b.toString('base64')] as const,
    );
  } finally {
    await other.close();
  }
}

test.describe('criterion 2: Ripples no longer bends', () => {
  test('the scroll recipe gives the settled frame and the plain page at the same place; no ripple alive', async ({
    page,
  }) => {
    const { mid, settled } = await scrolled(page, 'ripples');
    expect(await diff(page, mid, settled)).toMatchObject({ count: 0 });
    await effects(page, false);
    expect((await state(page)).wrapped).toBe(false);
    expectRest(await diff(page, mid, await shot(page)));
  });

  test('a press still ripples', async ({ page }) => {
    await open(page);
    const rest = await shot(page);
    await page.mouse.click(1000, 300);
    await settle(page);
    await step(page, 0.35);
    expect((await state(page)).ripples).toBeGreaterThanOrEqual(1);
    expect((await diff(page, rest, await shot(page))).count).toBeGreaterThan(0);
  });
});

test.describe('criterion 3: Scroll stretch bends', () => {
  test('the recipe changes the picture, and 1 s after the last scroll it is the plain page at that place', async ({
    page,
  }) => {
    const { mid, settled } = await scrolled(page, 'stretch');
    expect((await diff(page, mid, settled)).count).toBeGreaterThan(0);
    const c = await channels(page, mid, settled);
    expect(c.r, 'the colours part: red moves').toBeGreaterThan(0);
    expect(c.b, 'the colours part: blue moves').toBeGreaterThan(0);
    await step(page, 0.5);
    expect(await diff(page, settled, await shot(page))).toMatchObject({ count: 0 });
    await effects(page, false);
    expectRest(await diff(page, settled, await shot(page)));
  });

  test('at rest it draws nothing: frames are unchanged over 5 stepped s', async ({ page }) => {
    await open(page);
    await choose(page, 'stretch');
    await step(page, 1);
    const before = await state(page);
    const rest = await shot(page);
    expect(await step(page, 5)).toBe(false);
    const after = await state(page);
    expect(after.frames).toBe(before.frames);
    expect(after.uploads).toBe(before.uploads);
    expect(await diff(page, rest, await shot(page))).toMatchObject({ count: 0 });
  });
});

test.describe('criterion 5: its settings work on their own', () => {
  test('Colour split at ×0: no red and blue parting, so the green is where it was and the colours are not split', async ({
    page,
  }) => {
    const both = await scrolled(page, 'stretch');
    const lagOnly = await scrolled(page, 'stretch', { split: 0 });
    const c = await channels(page, lagOnly.mid, both.mid);
    expect(c.g, 'green is sampled in one place at any split').toBe(0);
    expect(c.r, 'red is not where it was at ×1').toBeGreaterThan(0);
    expect(c.b, 'blue is not where it was at ×1').toBeGreaterThan(0);
    // It still lags: the frame is not the page's.
    expect((await diff(page, lagOnly.mid, lagOnly.settled)).count).toBeGreaterThan(0);
    expect((await channels(page, lagOnly.mid, lagOnly.settled)).g).toBeGreaterThan(0);
  });

  test('Stretch at ×0: no lag, so the frame is the plain page plus the split alone', async ({ page }) => {
    const { mid, settled } = await scrolled(page, 'stretch', { stretch: 0 });
    const c = await channels(page, mid, settled);
    expect(c.g, 'green is the plain page at this place').toBe(0);
    expect(c.r, 'red is parted').toBeGreaterThan(0);
    expect(c.b, 'blue is parted').toBeGreaterThan(0);
  });

  test('both at ×0: the plain page at the same scroll place', async ({ page }) => {
    const { mid, settled } = await scrolled(page, 'stretch', { stretch: 0, split: 0 });
    expect(await diff(page, mid, settled)).toMatchObject({ count: 0 });
    await effects(page, false);
    expectRest(await diff(page, mid, await shot(page)));
  });
});

test.describe('criterion 6: Ripples keeps Strength, Speed and Lasts', () => {
  test('three settings in slots 0 to 2, and a bend is an unknown name', async ({ page }) => {
    expect(SETTINGS.ripples.map((s) => [s.name, s.slot])).toEqual([
      ['strength', 0],
      ['speed', 1],
      ['life', 2],
    ]);
    const lines: string[] = [];
    page.on('console', (m) => {
      if (m.text().startsWith('[fx]')) lines.push(m.text());
    });
    await page.goto('/?test&effect=ripples&bend=1.5');
    await page.locator('#effects:not([hidden])').waitFor();
    await page.waitForFunction(() => window.site?.state().wrapped);
    const s = await state(page);
    expect(Object.keys(s.settings.ripples)).toEqual(['strength', 'speed', 'life']);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('bend');
  });
});

test.describe('criterion 7: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('a link to Scroll stretch loads plain with it chosen in the menu, and the page is not wrapped', async ({
    page,
  }) => {
    await page.goto('/?test&effect=stretch');
    await page.locator('#effects:not([hidden])').waitFor();
    await settle(page);
    const s = await state(page);
    expect(s.wrapped).toBe(false);
    expect(s.effect).toBe('stretch');
    await expect(page.locator('#effects')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#menu-button')).toHaveText('Effect: Scroll stretch');
  });

  test('at load with no link the brochure is plain, and the setting changing while Scroll stretch is off keeps it off', async ({
    page,
  }) => {
    await open(page, { expect: 'plain' });
    expect((await state(page)).wrapped).toBe(false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await settle(page);
    expect((await state(page)).wrapped).toBe(false);
  });
});
