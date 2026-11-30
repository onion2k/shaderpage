// The real-time loop, which `?test` (held clock, no loop) never runs: with `?test=live` the page has the real clock and
// the real animation-frame loop, so these tests wait on conditions, never on a fixed time.
import { expect, test, type Page } from '@playwright/test';
import { choose, open, state, watchErrors } from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

/**
 * Waits for `count` animation frames and says how the counts moved across them, and whether any of the page's script
 * ran in them: the loop that is still asking for frames shows in `site.timings()` even when it draws nothing.
 */
function across(page: Page, count: number) {
  return page.evaluate(async (n) => {
    const site = window.site;
    if (!site) throw new Error('no window.site');
    const before = site.state();
    const lastWork = () => site.timings().at(-1)?.at;
    const worked = lastWork();
    for (let i = 0; i < n; i++) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const after = site.state();
    return {
      frames: after.frames - before.frames,
      uploads: after.uploads - before.uploads,
      scriptRan: lastWork() !== worked,
    };
  }, count);
}

/** Resolves once nothing moves: no ripple alive and the scroll amount at zero. */
async function untilRest(page: Page) {
  await page.waitForFunction(() => {
    const s = window.site?.state();
    return s !== undefined && s.ripples === 0 && s.scroll === 0;
  });
}

test.describe('real time', () => {
  test('a press draws frames while its ripple lives, then nothing is drawn or uploaded', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page, { live: true });
    await untilRest(page);
    const start = await state(page);

    await page.mouse.click(1000, 300);
    await page.waitForFunction(() => (window.site?.state().ripples ?? 0) >= 1);
    const first = await state(page);
    expect(first.ripples).toBeGreaterThanOrEqual(1);
    const moving = await across(page, 10);
    expect(moving.frames, 'frames drawn across 10 animation frames while a ripple lives').toBeGreaterThan(0);
    expect(moving.scriptRan, 'the loop ran while a ripple lives').toBe(true);
    expect((await state(page)).frames).toBeGreaterThan(start.frames);

    await untilRest(page);
    const rest = await across(page, 30);
    expect(rest).toEqual({ frames: 0, uploads: 0, scriptRan: false });
    expect((await state(page)).ripples).toBe(0);
    expect(errors).toEqual([]);
  });

  test('a wheel scroll distorts (with Scroll stretch), then settles to exactly zero and the frames stop', async ({
    page,
  }) => {
    await open(page, { live: true });
    await choose(page, 'stretch');
    await page.mouse.move(640, 400);
    await untilRest(page);
    const before = await state(page);

    // A single jump of the wheel is one scroll event and has no speed to speak of, so it is a run of them, one a
    // frame, as a wheel turned by hand gives.
    let peak = 0;
    for (let i = 0; i < 20; i++) {
      await page.mouse.wheel(0, 120);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
      peak = Math.max(peak, (await state(page)).scroll);
    }
    expect(peak, 'the largest scroll amount seen while the wheel turned').toBeGreaterThan(0.2);
    expect((await state(page)).frames).toBeGreaterThan(before.frames);

    await page.waitForFunction(() => window.site?.state().scroll === 0);
    await untilRest(page);
    expect((await state(page)).scroll).toBe(0);
    expect(await across(page, 30)).toEqual({ frames: 0, uploads: 0, scriptRan: false });
  });
});
