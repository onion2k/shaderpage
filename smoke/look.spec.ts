// What a visitor sees, held to pictures that were looked at (checks/look.md). Two groups:
//   - the plain page, script off, at 320 and 1280 wide: the page the shader draws from;
//   - the page in the canvas, through `?test` with the clock held and time stepped, at pixel ratio 2: the page at rest,
//     a shockwave 0.35 s after a press, mid-scroll, the effects control in each state (header only), and a keyboard
//     focus ring; each new effect after a fixed stepped time, the menu open at 320, and snow and water at 390. The scenes are in smoke/look-scenes.ts.
// The pictures are this Mac's Chrome 158, its GPU and its fonts; a Chrome update can move them.
//
// DRIFT, measured 2026-11-27 before a threshold was chosen: each scene of the second group drawn on 10 freshly loaded
// pages (a new page each time), every picture counted against the first, pixels sorted by their largest channel
// difference. Result, all 14 scenes: 0 pixels moved, by any amount, in every one of the 9 comparisons of each (0 of
// 0 over 2 levels, 0 of 0 at 1 or 2, largest difference 0 of 255). Nothing drifts at ratio 2, so nothing is forgiven:
// `maxDiffPixels: 0` and `threshold: 0` (Playwright's own default threshold is 0.2, which would hide a faint change).
// The same measurement on 2026-11-28 for the 11 scenes the effects plan added (each of the eight effects at 1280, the menu
// open at 320, snow and water at 390): ten fresh loads each, 0 pixels moved in every one of the 9 comparisons of each, at
// any level. So the new scenes are held to the same nothing.
// The plain pictures keep the options they were written with.
import { expect, test } from '@playwright/test';
import { SCENES } from './look-scenes';

test.describe('the plain page, script off', () => {
  test.use({ javaScriptEnabled: false });
  for (const [w, h] of [
    [320, 640],
    [1280, 800],
  ] as const) {
    test(`plain page at ${w} wide`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/');
      await expect(page).toHaveScreenshot(`plain-${w}.png`, { fullPage: true, maxDiffPixels: 0, threshold: 0 });
    });
  }
});

/** What the drift measurement allows: nothing. See the header. */
export const DRIFT = { maxDiffPixels: 0, threshold: 0 };

test.describe('the page in the canvas, ratio 2, time stepped', () => {
  test.use({ deviceScaleFactor: 2 });
  for (const scene of SCENES) {
    test(scene.name, async ({ page }) => {
      await page.setViewportSize({ width: scene.width, height: scene.height });
      await scene.draw(page);
      const clip = scene.clip ? await scene.clip(page) : undefined;
      await expect(page).toHaveScreenshot(`${scene.name}.png`, { clip, ...DRIFT });
    });
  }
});
