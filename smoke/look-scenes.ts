// The scenes the look pictures are of, said once so that the look spec and the drift measurement draw the same thing.
// Each opens the page through `?test` (the clock held), brings it to the scene by stepping time, and says what part of
// the viewport the picture is of. A scene that changes what it draws changes its pictures: write them again then.
import { expect, type Page } from '@playwright/test';
import { open, scrollTop, settle, state, step } from './site';

export interface Scene {
  /** The picture's name, without its extension. */
  name: string;
  width: number;
  height: number;
  /** Brings a page (already at this size) to the scene. */
  draw(page: Page): Promise<void>;
  /** The part of the viewport the picture is of; the whole viewport if absent. */
  clip?(page: Page): Promise<{ x: number; y: number; width: number; height: number }>;
}

const DESK = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 640 };

/** The header, from the top left of the view to its bottom and right edges: where the effects control is. */
async function header(page: Page) {
  const box = await page.locator('header').first().boundingBox();
  if (!box) throw new Error('no header to take a picture of');
  return { x: 0, y: 0, width: box.x + box.width, height: box.y + box.height };
}

const atRest = async (page: Page) => {
  await open(page);
  await step(page, 0);
};

/** A press at a fixed point on the hero, then 0.35 s of stepped time. The point is a fraction of the width. */
const shockwave = (across: number) => async (page: Page) => {
  await open(page);
  const x = Math.round(page.viewportSize()!.width * across);
  expect(
    await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('.hero') !== null, [x, 300]),
    'the press is on the hero',
  ).toBe(true);
  await page.mouse.click(x, 300);
  await settle(page);
  await step(page, 0.35);
  expect((await state(page)).ripples).toBeGreaterThanOrEqual(1);
};

/** Criterion 6's recipe: two wheel moves of 200 px, 0.1 s apart, and the frame after, when the scroll is past 0.5. */
const midScroll = async (page: Page) => {
  await open(page);
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await settle(page);
  await step(page, 3);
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
};

const controlOn = async (page: Page) => {
  await open(page);
  await expect(page.locator('#effects')).toHaveText('Effects: on');
};

const controlOff = async (page: Page) => {
  await open(page);
  await page.evaluate(() => window.site?.effects(false));
  await page.waitForFunction(() => window.site?.state().wrapped === false);
  await expect(page.locator('#effects')).toHaveText('Effects: off');
  await settle(page);
};

const controlUnavailable = async (page: Page) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { gpu?: unknown }).gpu;
  });
  await open(page, { expect: 'plain' });
  await expect(page.locator('#effects')).toHaveText('Effects: unavailable in this browser');
  await settle(page);
};

/** Tab from the top of the page to "See how it works", so that the ring is a keyboard's, not a pointer's. */
const focusRing = async (page: Page) => {
  await open(page);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.textContent.trim().startsWith('See how it works'))) break;
  }
  expect(await page.evaluate(() => document.activeElement?.textContent.trim()), 'focus is on the link').toMatch(
    /^See how it works/,
  );
  expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible'))).toBe(true);
  await settle(page);
  await step(page, 0);
};

export const SCENES: Scene[] = [
  ...[DESK, PHONE].flatMap((size) => {
    const w = size.width;
    return [
      { name: `rest-${w}`, ...size, draw: atRest },
      { name: `shockwave-${w}`, ...size, draw: shockwave(w === DESK.width ? 0.78 : 0.5) },
      { name: `scroll-${w}`, ...size, draw: midScroll },
      { name: `focus-${w}`, ...size, draw: focusRing },
    ];
  }),
  ...[
    { size: DESK, width: 1280 },
    { size: NARROW, width: 320 },
  ].flatMap(({ size, width }) => [
    { name: `control-on-${width}`, ...size, draw: controlOn, clip: header },
    { name: `control-off-${width}`, ...size, draw: controlOff, clip: header },
    { name: `control-unavailable-${width}`, ...size, draw: controlUnavailable, clip: header },
  ]),
];
