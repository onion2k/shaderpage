// The scenes the look pictures are of, said once so that the look spec and the drift measurement draw the same thing.
// Each opens the page through `?test` (the clock held), brings it to the scene by stepping time, and says what part of
// the viewport the picture is of. A scene that changes what it draws changes its pictures: write them again then.
import { expect, type Page } from '@playwright/test';
import { choose, open, scrollTo, scrollTop, settle, state, step } from './site';
import type { EffectId } from '../src/effects/catalog';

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
/** Tall enough for the whole menu panel, every effect, at the narrowest width. */
const NARROW_TALL = { width: 320, height: 1000 };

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

/** Criterion 6's recipe, with Scroll stretch chosen (plans/scroll-stretch.md): two wheel moves of 200 px, 0.1 s apart, and the frame after, when the scroll is past 0.5. */
const midScroll = async (page: Page) => {
  await open(page);
  await choose(page, 'stretch');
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

/** The effect chosen and then `seconds` of stepped time, which is where its picture is of. Nothing else moves. */
const effectAfter = (id: EffectId, seconds: number) => async (page: Page) => {
  await open(page);
  await choose(page, id);
  await step(page, seconds);
  expect((await state(page)).effect).toBe(id);
  expect((await state(page)).failed).toEqual({});
};

/**
 * A quiet effect (plans/quiet-effects.md) with the page scrolled to `at`, so that the picture has the cards in it: for
 * Shadows, what casts. Dappled shade is drawn 3 s on, the others 1 s.
 */
const quietAt = (id: EffectId, at: number, seconds: number) => async (page: Page) => {
  await open(page);
  await choose(page, id);
  await scrollTo(page, at);
  await step(page, seconds);
  expect((await state(page)).effect).toBe(id);
  expect((await state(page)).failed).toEqual({});
};

/** The effect menu opened, with its pointer left where it was, and the view as it is. */
const menuOpen = async (page: Page) => {
  await open(page);
  await page.locator('#menu-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible();
  // The click is a press, which is a shockwave under Ripples: let it die away, so the picture is of the menu and not of
  // a ripple passing through it.
  await settle(page);
  await step(page, 3);
  expect((await state(page)).ripples).toBe(0);
};

/** The menu open on Snow, so that its settings show under the radios: the effect is chosen, the panel opened and the snow left to fall. */
const snowSettingsOpen = async (page: Page) => {
  await open(page);
  await choose(page, 'snow');
  await page.locator('#menu-button').click();
  await expect(page.locator('#menu-panel')).toBeVisible();
  await expect(page.locator('#menu-panel .settings-title')).toHaveText('Snow settings');
  await settle(page);
  await step(page, 3);
  expect((await state(page)).effect).toBe('snow');
};

/**
 * Garden (plans/dissolve-ink-garden.md): `#how` brought near the top, the pointer resting 24 s above its heading and
 * above each card in view (fed through `site.sweep`, so a run is the same every time), then 10 s with the pointer gone
 * and the view still, so the reading rule grows moss beside the text.
 */
const gardenTended = async (page: Page) => {
  await open(page);
  await choose(page, 'garden');
  const top = await page.evaluate(() => {
    const how = document.querySelector('#how');
    const c = document.querySelector('[data-htmlgpu-fx="page"]');
    if (!how || !c) throw new Error('no #how in the canvas');
    return how.getBoundingClientRect().top + c.scrollTop;
  });
  await scrollTo(page, top - 120);
  const spots = await page.evaluate(() => {
    const above = (el: Element | null, by: number) => {
      const r = el?.getBoundingClientRect();
      return r && r.top < innerHeight ? [{ x: r.left + r.width / 2, y: r.top - by }] : [];
    };
    return [
      ...above(document.querySelector('#how-title'), 10),
      ...Array.from(document.querySelectorAll('.card')).flatMap((c) => above(c, 14)),
    ];
  });
  for (const at of spots) {
    await page.evaluate((p) => window.site?.sweep([p]), at);
    await step(page, 24);
  }
  await page.evaluate(() => window.site?.leave());
  await step(page, 10);
  expect((await state(page)).effect).toBe('garden');
  expect((await state(page)).failed).toEqual({});
};

/**
 * Ink bleed (plans/dissolve-ink-garden.md): a wet sweep of 2 s through the hero heading and on past its end, then back
 * along the button's top edge (fed through `site.sweep`, so a run is the same every time), and 4 s more.
 */
const inkSwept = async (page: Page) => {
  await open(page);
  await choose(page, 'ink');
  const [h, b] = await page.evaluate(() =>
    ['#hero-title', '.hero .button'].map((sel) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (!r) throw new Error(`no ${sel}`);
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }),
  );
  const width = page.viewportSize()?.width ?? 1280;
  const points = [
    ...Array.from({ length: 41 }, (_, i) => ({
      x: h.x + (i / 40) * Math.min(h.w + 100, width - 20),
      y: h.y + h.h * 0.5 + 40 * Math.sin(i / 3),
    })),
    ...Array.from({ length: 21 }, (_, i) => ({
      x: b.x + b.w + 20 - (i * (b.w + 40)) / 20,
      y: b.y - 14 + 6 * Math.sin(i),
    })),
  ];
  await page.evaluate((p) => window.site?.sweep(p, 2), points);
  await step(page, 4);
  expect((await state(page)).effect).toBe('ink');
  expect((await state(page)).failed).toEqual({});
};

/**
 * Dissolve (plans/dissolve-ink-garden.md): a zigzag swipe through the hero heading at 3,000 CSS px a second (fed through
 * `site.sweep`, so a run is the same every time), the grains held loose, and 1.15 s more: the heading drifting away.
 */
const dissolveSwept = async (page: Page) => {
  await open(page);
  await choose(page, 'dissolve');
  await page.evaluate(() => window.site?.scatter(true));
  const h = await page.evaluate(() => {
    const r = document.querySelector('#hero-title')?.getBoundingClientRect();
    if (!r) throw new Error('no hero heading');
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  });
  const points = Array.from({ length: 31 }, (_, i) => ({
    x: h.x + (i / 30) * h.width,
    y: h.y + h.height * (0.25 + 0.5 * (i % 2)),
  }));
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  await page.evaluate(([p, s]) => window.site?.sweep(p, s), [points, length / 3000] as const);
  await step(page, 1.15);
  expect((await state(page)).effect).toBe('dissolve');
  expect((await state(page)).failed).toEqual({});
};

/** Each new effect at 1280 wide, after the time its picture was first looked at (the scratchpad pictures of parts 4 to 8). */
const EFFECT_TIMES: [EffectId, number][] = [
  ['godrays', 3],
  ['cobwebs', 3],
  ['snow', 30],
  ['smoke', 4],
  ['water', 10],
  ['neon', 3],
  ['caustics', 3],
  ['rain', 3],
];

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
  ...EFFECT_TIMES.map(([id, seconds]): Scene => ({
    name: `effect-${id}-1280`,
    ...DESK,
    draw: effectAfter(id, seconds),
  })),
  { name: 'menu-open-320', ...NARROW_TALL, draw: menuOpen },
  { name: 'menu-snow-settings-320', ...NARROW_TALL, draw: snowSettingsOpen },
  { name: 'menu-snow-settings-1280', ...DESK, draw: snowSettingsOpen },
  { name: 'effect-snow-390', ...PHONE, draw: effectAfter('snow', 30) },
  { name: 'effect-water-390', ...PHONE, draw: effectAfter('water', 10) },
  { name: 'effect-dissolve-1280', ...DESK, draw: dissolveSwept },
  { name: 'effect-dissolve-390', ...PHONE, draw: dissolveSwept },
  { name: 'effect-ink-1280', ...DESK, draw: inkSwept },
  { name: 'effect-ink-390', ...PHONE, draw: inkSwept },
  { name: 'effect-garden-1280', ...DESK, draw: gardenTended },
  { name: 'effect-garden-390', ...PHONE, draw: gardenTended },
  { name: 'effect-shadows-1280', ...DESK, draw: quietAt('shadows', 700, 1) },
  { name: 'effect-shadows-390', ...PHONE, draw: quietAt('shadows', 700, 1) },
  { name: 'effect-paper-1280', ...DESK, draw: quietAt('paper', 0, 1) },
  { name: 'effect-paper-390', ...PHONE, draw: quietAt('paper', 0, 1) },
  { name: 'effect-dapple-1280', ...DESK, draw: quietAt('dapple', 0, 3) },
  { name: 'effect-dapple-390', ...PHONE, draw: quietAt('dapple', 0, 3) },
];
