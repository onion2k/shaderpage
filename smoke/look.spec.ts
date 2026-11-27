// The plain page as a person sees it, held to pictures looked at: 320 wide (a phone's narrowest) and 1280 (a desk's).
// Script off, so this is the page the shader will draw from. The pictures are this machine's Chrome and fonts.
import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false });

for (const [w, h] of [
  [320, 640],
  [1280, 800],
] as const) {
  test(`plain page at ${w} wide`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await expect(page).toHaveScreenshot(`plain-${w}.png`, { fullPage: true, maxDiffPixels: 0 });
  });
}
