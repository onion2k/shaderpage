// plans/dissolve-ink-garden.md: the three effects that build up where the visitor works the page. Dissolve (criteria 2
// and 4 to 9): a fast swipe blows the content into grains that fall, pile and fly home, and the page is then exactly as
// it was. Ink bleed (criteria 2
// and 10 to 14): where the pointer has wet the paper, the content's ink bleeds into the ground, dries and fades. Garden
// (criteria 15 to 18): where the pointer rests, or the view is still, the ground grows moss and then flowers, kept for
// the visit. Every
// test runs on the held clock and feeds the pointer through `site.sweep`, so a run is the same every time; one test
// works the real mouse.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { luminanceCap, parseHex } from '../test/contrast';
import {
  capReport,
  choose,
  diff,
  effects,
  open,
  regionDiff,
  scrollTo,
  setSettings,
  settle,
  shot,
  slabEdgeReport,
  state,
  step,
  watchErrors,
  type CssRect,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const tokenCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokenCss);
  if (!found) throw new Error(`no --${name} token`);
  return found[1];
};
const CAP = Math.min(
  luminanceCap(token('text'), 7),
  luminanceCap(token('muted'), 7),
  luminanceCap(token('accent'), 7),
  luminanceCap(token('edge'), 3),
);
const GROUND = parseHex(token('ground')) as unknown as [number, number, number];
const SLAB_CAP = Math.min(
  luminanceCap(token('card'), 3),
  luminanceCap(token('accent'), 3),
  luminanceCap(token('field'), 3),
);
const MOSS = 0.15;
const FLOWERS = 0.75;

/** Rectangles in the view, CSS pixels, of every element matching a selector that is at least partly in it. */
function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

/** An element's box in page coordinates, CSS pixels. */
function pageRect(page: Page, selector: string): Promise<CssRect> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const container = document.querySelector('[data-htmlgpu-fx="page"]');
    if (!el) throw new Error(`no ${sel}`);
    const r = el.getBoundingClientRect();
    const top = container ? container.scrollTop : window.scrollY;
    return { x: r.left, y: r.top + top, width: r.width, height: r.height };
  }, selector);
}

function sweep(page: Page, points: { x: number; y: number; down?: boolean }[], seconds = 0) {
  return page.evaluate(([p, s]) => window.site?.sweep(p, s), [points, seconds] as const);
}

function garden(page: Page, rects: CssRect[]) {
  return page.evaluate(async (r) => {
    const got = await window.site?.garden(r);
    if (!got) throw new Error('the garden is not drawn');
    return got;
  }, rects);
}

/** A point of open ground in the view, CSS pixels, in the `#how` section: left of its heading's text, below it. */
async function groundInHow(page: Page): Promise<{ x: number; y: number }> {
  const heading = (await rectsOf(page, '#how-title'))[0];
  return { x: heading.x + 40, y: heading.y - 18 };
}

test.describe('Garden, criterion 15: it grows where the pointer rests', () => {
  test('flowers where the pointer is held still over #how for the setting’s time, none in #questions', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'garden');
    const how = await pageRect(page, '#how');
    await scrollTo(page, how.y - 200);
    const at = await groundInHow(page);
    await sweep(page, [at]);
    await step(page, 20.3);
    const questions = await pageRect(page, '#questions');
    const top = await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0);
    const spot = { x: at.x - 4, y: at.y + top - 4, width: 8, height: 8 };
    const report = await garden(page, [spot, questions]);
    expect(report.rects[0].max, 'growth under the pointer').toBeGreaterThanOrEqual(FLOWERS);
    expect(report.rects[1].max, 'growth in #questions').toBe(0);
  });

  test('a click on bare ground grows a flower there within 5 s', async ({ page }) => {
    await open(page);
    await choose(page, 'garden');
    await setSettings(page, 'garden', { reading: 0 });
    await page.evaluate(() => window.site?.leave());
    const at = { x: 1100, y: 700 };
    await sweep(page, [{ ...at, down: true }]);
    await page.evaluate(() => window.site?.leave());
    await step(page, 5);
    const top = await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0);
    const [spot, away] = (
      await garden(page, [
        { x: at.x - 2, y: at.y + top - 2, width: 4, height: 4 },
        { x: at.x - 200, y: at.y + top - 2, width: 4, height: 4 },
      ])
    ).rects;
    expect(spot.max).toBeGreaterThanOrEqual(FLOWERS);
    expect(away.max).toBe(0);
  });

  test('by the real mouse: held still over #how, it grows there', async ({ page }) => {
    await open(page);
    await choose(page, 'garden');
    await setSettings(page, 'garden', { reading: 0 });
    const how = await pageRect(page, '#how');
    await scrollTo(page, how.y - 200);
    const at = await groundInHow(page);
    await page.mouse.move(at.x, at.y);
    await settle(page);
    await step(page, 10);
    const top = await page.evaluate(() => document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop ?? 0);
    const [spot] = (await garden(page, [{ x: at.x - 4, y: at.y + top - 4, width: 8, height: 8 }])).rects;
    expect(spot.max).toBeGreaterThan(MOSS);
  });
});

test.describe('Garden, criterion 16: reading counts, scrolling does not', () => {
  test('a still view for 30 s grows moss across its middle third and nothing above or below it', async ({ page }) => {
    await open(page);
    await choose(page, 'garden');
    await page.evaluate(() => window.site?.leave());
    await scrollTo(page, 600);
    await step(page, 30);
    const [middle, above, below] = (
      await garden(page, [
        { x: 100, y: 600 + 800 / 3 + 16, width: 1000, height: 800 / 3 - 32 },
        { x: 100, y: 600 + 16, width: 1000, height: 800 / 3 - 32 },
        { x: 100, y: 600 + (2 * 800) / 3 + 16, width: 1000, height: 800 / 3 - 32 },
      ])
    ).rects;
    expect(middle.mean).toBeGreaterThanOrEqual(MOSS);
    expect(above.max).toBe(0);
    expect(below.max).toBe(0);
  });

  test('the same 30 s spent scrolling at 17 px a frame grows nothing', async ({ page }) => {
    await open(page);
    await choose(page, 'garden');
    await page.evaluate(() => window.site?.leave());
    const range = await page.evaluate(() => {
      const c = document.querySelector('[data-htmlgpu-fx="page"]');
      return c ? c.scrollHeight - c.clientHeight : 0;
    });
    // Down and back up, a frame at a time, so the page never rests at either end.
    await page.evaluate(
      ({ frames, range }) => {
        const c = document.querySelector('[data-htmlgpu-fx="page"]');
        if (!c || !window.site) return;
        let y = 0;
        let dir = 1;
        for (let i = 0; i < frames; i++) {
          y += dir * 17;
          if (y >= range || y <= 0) {
            dir = -dir;
            y = Math.min(range, Math.max(0, y));
          }
          c.scrollTop = y;
          window.site.step(1 / 60);
        }
      },
      { frames: 30 * 60, range },
    );
    const whole = await garden(page, [{ x: 0, y: 0, width: 1280, height: range + 800 }]);
    expect(whole.rects[0].max).toBe(0);
  });
});

test.describe('Garden, criterion 17: on the ground only, and readable', () => {
  test('the cards are the plain page’s, and the ground near content is under the cap, with the garden grown', async ({
    page,
  }) => {
    await open(page);
    await scrollTo(page, 600);
    await choose(page, 'ripples');
    await step(page, 1);
    const plain = await shot(page);
    await choose(page, 'garden');
    await setSettings(page, 'garden', { grows: 5, reading: 1 });
    // Rest the pointer at three places beside text, then let the reading rule grow the middle of the view.
    for (const at of [
      { x: 140, y: 140 },
      { x: 640, y: 420 },
      { x: 1000, y: 620 },
    ]) {
      await sweep(page, [at]);
      await step(page, 6);
    }
    await page.evaluate(() => window.site?.leave());
    await step(page, 20);
    const lit = await shot(page);
    expect((await diff(page, plain, lit)).count, 'pixels the garden changed').toBeGreaterThan(2000);
    const cards = await rectsOf(page, '.card');
    expect(cards.length).toBeGreaterThan(0);
    const inside = await regionDiff(page, plain, lit, cards, 4, 2);
    expect(inside.differing, `pixels inside the cards that differ (largest ${inside.worst} levels)`).toBe(0);
    const slabs = await rectsOf(page, '.card, .button, #hello-form input, #hello-form button');
    const r = await capReport(page, plain, lit, {
      rects: [{ x: 0, y: 0, width: 1280, height: 800 }],
      scale: 2,
      ground: GROUND,
      cap: CAP,
      reach: 5,
      slabs,
    });
    expect(r.checked).toBeGreaterThan(5000);
    expect(r.over, `pixels over the cap ${CAP.toFixed(4)} (brightest ${r.worst.toFixed(4)})`).toBe(0);
    const edge = await slabEdgeReport(page, plain, lit, { slabs, scale: 2, ground: GROUND, cap: SLAB_CAP, reach: 2 });
    expect(edge.over, `pixels beside a slab over the cap (brightest ${edge.worst.toFixed(4)})`).toBe(0);
  });
});

test.describe('Garden, criterion 18: kept for the visit', () => {
  test('switching away and back, off and on, and scrolling away and back keep the garden and its picture', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page);
    await choose(page, 'garden');
    await setSettings(page, 'garden', { grows: 5, reading: 0, sway: 0 });
    await scrollTo(page, 400);
    await sweep(page, [{ x: 300, y: 300 }]);
    await step(page, 8);
    await page.evaluate(() => window.site?.leave());
    await step(page, 1);
    const whole: CssRect[] = [{ x: 0, y: 0, width: 1280, height: 6000 }];
    const before = await garden(page, whole);
    expect(before.rects[0].max).toBeGreaterThan(FLOWERS);
    const picture = await shot(page);

    await choose(page, 'snow');
    await step(page, 1);
    await choose(page, 'garden');
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    await effects(page, true);
    await page.waitForFunction(() => window.site?.state().wrapped === true);
    expect((await state(page)).effect).toBe('garden');
    await scrollTo(page, 1800);
    await step(page, 1);
    await scrollTo(page, 400);
    await step(page, 1);

    expect(await garden(page, whole)).toEqual(before);
    const again = await shot(page);
    expect((await diff(page, picture, again)).count, 'pixels that differ from before').toBe(0);
    expect(errors).toEqual([]);
  });

  test('is bare after a reload', async ({ page }) => {
    await open(page);
    await choose(page, 'garden');
    await sweep(page, [{ x: 300, y: 300 }]);
    await step(page, 10);
    await page.reload();
    await open(page);
    await choose(page, 'garden');
    const whole = await garden(page, [{ x: 0, y: 0, width: 1280, height: 6000 }]);
    expect(whole.rects[0].max).toBe(0);
  });
});

// Ink bleed.

/** A wet sweep along the hero heading's second line and on past its end, in view CSS px, over `seconds`. */
async function wetHeading(page: Page, seconds = 1.2) {
  const h = (await rectsOf(page, '#hero-title'))[0];
  const y = h.y + h.height * 0.5;
  const points = Array.from({ length: 41 }, (_, i) => ({
    x: h.x + (i / 40) * (h.width + 120),
    y: y + 12 * Math.sin(i / 3),
  }));
  await sweep(page, points, seconds);
  return h;
}

function ink(page: Page, box: CssRect) {
  return page.evaluate(async (b) => {
    const got = await window.site?.ink(b);
    if (!got) throw new Error('ink is not drawn');
    return got;
  }, box);
}

test.describe('Ink bleed, criterion 2: it draws nothing at rest', () => {
  test('chosen and left alone, no frame is drawn over 5 s', async ({ page }) => {
    await open(page);
    await choose(page, 'ink');
    await step(page, 0.1);
    const before = (await state(page)).frames;
    for (let i = 0; i < 5; i++) expect(await step(page, 1), `drew at ${i + 1} s`).toBe(false);
    expect((await state(page)).frames).toBe(before);
  });
});

test.describe('Ink bleed, criterion 10: ink comes from content, and only into wet paper', () => {
  test('beside the heading after a wet sweep, none in wet open ground and none in solid cells', async ({ page }) => {
    const errors = watchErrors(page);
    await open(page);
    await choose(page, 'ink');
    const h = await wetHeading(page);
    // A wet sweep through open ground: the right of the hero, far from any content.
    const open1 = { x: 1000, y: 260, width: 200, height: 160 };
    await sweep(
      page,
      [
        { x: 1040, y: 340 },
        { x: 1160, y: 340 },
      ],
      0.2,
    );
    await step(page, 2);
    const beside = await ink(page, { x: h.x, y: h.y, width: h.width + 60, height: h.height });
    expect(beside.sum, 'ink beside the heading').toBeGreaterThan(10);
    const away = await ink(page, open1);
    expect(away.wet, 'the open ground was wet').toBeGreaterThan(0);
    expect(away.sum, 'ink in wet open ground').toBe(0);
    expect(beside.inSolid, 'ink in solid cells').toBe(0);
    expect(errors).toEqual([]);
  });

  test('by the real mouse: moved across the heading, ink bleeds there', async ({ page }) => {
    await open(page);
    await choose(page, 'ink');
    const h = (await rectsOf(page, '#hero-title'))[0];
    await page.mouse.move(h.x, h.y + h.height / 2);
    await page.mouse.move(h.x + h.width, h.y + h.height / 2, { steps: 30 });
    await settle(page);
    await step(page, 2);
    expect((await ink(page, { x: h.x, y: h.y, width: h.width, height: h.height })).sum).toBeGreaterThan(10);
  });
});

test.describe('Ink bleed, criterion 11: content left alone', () => {
  test('the cards are the plain page’s, wet ink and all', async ({ page }) => {
    await open(page);
    await scrollTo(page, 600);
    await choose(page, 'ripples');
    await step(page, 1);
    const plain = await shot(page);
    await choose(page, 'ink');
    const cards = await rectsOf(page, '.card');
    const points = cards.flatMap((c) => [
      { x: c.x - 10, y: c.y - 10 },
      { x: c.x + c.width + 10, y: c.y + c.height / 2 },
    ]);
    await sweep(page, points, 1.5);
    await step(page, 2);
    const lit = await shot(page);
    const inside = await regionDiff(page, plain, lit, cards, 4, 2);
    expect(inside.pixels).toBeGreaterThan(100_000);
    expect(inside.differing, `pixels inside the cards that differ (largest ${inside.worst} levels)`).toBe(0);
  });
});

test.describe('Ink bleed, criterion 12: contrast as drawn', () => {
  test('every setting at its highest, the brush over the heading: ground near content is under the cap', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'ripples');
    await step(page, 1);
    const plain = await shot(page);
    await choose(page, 'ink');
    await setSettings(page, 'ink', { brush: 96, spread: 2, dries: 20, fades: 120 });
    for (let i = 0; i < 3; i++) await wetHeading(page, 1);
    await step(page, 3);
    const lit = await shot(page);
    expect((await diff(page, plain, lit)).count, 'pixels the ink changed').toBeGreaterThan(2000);
    const slabs = await rectsOf(page, '.card, .button, #hello-form input, #hello-form button');
    const r = await capReport(page, plain, lit, {
      rects: [{ x: 0, y: 0, width: 1280, height: 800 }],
      scale: 2,
      ground: GROUND,
      cap: CAP,
      reach: 5,
      slabs,
    });
    expect(r.checked).toBeGreaterThan(5000);
    expect(r.over, `pixels over the cap ${CAP.toFixed(4)} (brightest ${r.worst.toFixed(4)})`).toBe(0);
    const edge = await slabEdgeReport(page, plain, lit, { slabs, scale: 2, ground: GROUND, cap: SLAB_CAP, reach: 2 });
    expect(edge.over, `pixels beside a slab over the cap (brightest ${edge.worst.toFixed(4)})`).toBe(0);
  });
});

test.describe('Ink bleed, criterion 13: it dries, then fades', () => {
  test('once dry it stops changing and stops drawing; once faded it is gone, and the view is as before', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'ink');
    await setSettings(page, 'ink', { dries: 4, fades: 10 });
    await step(page, 0.1);
    const before = await shot(page);
    const h = await wetHeading(page, 0.5);
    const box = { x: h.x, y: h.y - 40, width: h.width + 160, height: h.height + 80 };
    await step(page, 4.5);
    const dry = await ink(page, box);
    expect(dry.sum).toBeGreaterThan(10);
    expect(dry.wet, 'wetness left').toBe(0);
    const frames = (await state(page)).frames;
    expect(await step(page, 1)).toBe(false);
    expect((await state(page)).frames).toBe(frames);
    expect((await ink(page, box)).sum).toBe(dry.sum);
    // Fades after 10 s dry, over 5 s: it dried at about 4.6 s.
    await step(page, 16);
    expect((await ink(page, box)).sum, 'ink left after the fade').toBe(0);
    await step(page, 0.1);
    const after = await shot(page);
    expect((await diff(page, before, after)).count, 'pixels that differ from before the sweep').toBe(0);
  });
});

test.describe('Ink bleed, criterion 14: fixed to the page, and the same every run', () => {
  test('a scroll of 200 px moves the ink 200 px, within a cell', async ({ page }) => {
    await open(page);
    await choose(page, 'ink');
    await scrollTo(page, 300);
    await step(page, 0.1);
    const card = (await rectsOf(page, '.card'))[0];
    await sweep(
      page,
      [
        { x: card.x - 20, y: card.y - 12 },
        { x: card.x + card.width + 20, y: card.y - 12 },
      ],
      0.5,
    );
    await step(page, 3);
    const box = { x: card.x - 40, y: card.y - 40, width: card.width + 80, height: 40 };
    const here = await ink(page, box);
    expect(here.sum).toBeGreaterThan(5);
    await scrollTo(page, 500);
    await step(page, 0.1);
    const moved = await ink(page, { ...box, y: box.y - 200 });
    expect(Math.abs(moved.sum - here.sum) / here.sum).toBeLessThan(0.05);
  });

  test('two runs of the same sweep give the same picture', async ({ page }) => {
    const run = async () => {
      await open(page);
      await choose(page, 'ink');
      await wetHeading(page);
      await step(page, 2);
      return shot(page);
    };
    const a = await run();
    const b = await run();
    expect((await diff(page, a, b)).count).toBe(0);
  });
});

// Dissolve.

function grains(page: Page) {
  return page.evaluate(async () => {
    const got = await window.site?.grains();
    if (!got) throw new Error('dissolve is not drawn');
    return got;
  });
}

/** A swipe through the hero heading, `speed` CSS px a second, as a stepped sweep: 30 points along a gentle wave. */
async function swipe(page: Page, speed: number) {
  const h = (await rectsOf(page, '#hero-title'))[0];
  const points = Array.from({ length: 31 }, (_, i) => ({
    x: h.x + (i / 30) * h.width,
    y: h.y + h.height * (0.3 + 0.4 * (i % 2)),
  }));
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  await sweep(page, points, length / speed);
  return h;
}

test.describe('Dissolve, criterion 2: it draws nothing at rest', () => {
  test('chosen and left alone, no frame is drawn over 5 s; after a swipe it draws until the grains are home', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    await step(page, 0.1);
    const before = (await state(page)).frames;
    for (let i = 0; i < 5; i++) expect(await step(page, 1), `drew at ${i + 1} s`).toBe(false);
    expect((await state(page)).frames).toBe(before);
    await swipe(page, 3000);
    expect(await step(page, 0.5)).toBe(true);
    await step(page, 4);
    const back = await grains(page);
    expect(back.loose + back.resting + back.returning, 'grains not yet home').toBe(0);
    expect(await step(page, 1)).toBe(false);
  });
});

test.describe('Dissolve, criterion 4: a fast swipe breaks the content loose, a slow one does not', () => {
  test('faster than Break speed it leaves grains loose and a hole in the heading; slower, none', async ({ page }) => {
    await open(page);
    await choose(page, 'dissolve');
    await step(page, 0.1);
    const before = await shot(page);
    await swipe(page, 800);
    await step(page, 0.1);
    const slow = await grains(page);
    expect(slow.loose + slow.resting, 'grains loose after a slow swipe').toBe(0);
    expect((await diff(page, before, await shot(page))).count, 'pixels a slow swipe changed').toBe(0);

    const h = await swipe(page, 3000);
    await step(page, 0.1);
    const fast = await grains(page);
    expect(fast.content).toBeGreaterThan(1000);
    expect(fast.loose + fast.resting, 'grains loose after a fast swipe').toBeGreaterThan(200);
    const inside = await regionDiff(page, before, await shot(page), [h], 0, 2);
    expect(inside.differing, 'pixels of the heading that changed').toBeGreaterThan(500);
  });

  test('a press bursts the grains within the brush', async ({ page }) => {
    await open(page);
    await choose(page, 'dissolve');
    const h = (await rectsOf(page, '#hero-title'))[0];
    await sweep(page, [{ x: h.x + 60, y: h.y + h.height * 0.3, down: true }]);
    await step(page, 0.1);
    const g = await grains(page);
    expect(g.loose + g.resting).toBeGreaterThan(50);
  });

  test('by the real mouse: a fast stroke across the heading breaks grains', async ({ page }) => {
    await open(page);
    await choose(page, 'dissolve');
    const h = (await rectsOf(page, '#hero-title'))[0];
    await page.mouse.move(h.x, h.y + h.height * 0.4);
    // Five moves on a held clock: each is taken as a sixtieth of a second apart, 140 px each, so 8,400 px a second.
    for (let i = 1; i <= 5; i++) await page.mouse.move(h.x + i * 140, h.y + h.height * 0.4);
    await settle(page);
    await step(page, 0.1);
    const g = await grains(page);
    expect(g.loose + g.resting).toBeGreaterThan(100);
  });
});

test.describe('Dissolve, criterion 5: the grains drift away, one to a cell', () => {
  // Chris chose drifting over falling (2026-11-29): by default the grains ease from the swipe's push into a slow swirl.
  test('held loose: one to a cell and none inside content throughout, and further from home at 4 s than at 1 s', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    expect((await state(page)).settings.dissolve.gravity).toBe(0);
    await page.evaluate(() => window.site?.scatter(true));
    await swipe(page, 3000);
    const away: number[] = [];
    for (let i = 1; i <= 4; i++) {
      await step(page, 1);
      const g = await grains(page);
      expect(g.most, `grains in one cell at ${i} s`).toBeLessThanOrEqual(1);
      expect(g.inSolid, `grains inside content at ${i} s`).toBe(0);
      expect(g.loose + g.resting).toBeGreaterThan(200);
      away.push(g.away);
    }
    expect(away[3], 'mean distance from home, 4 s against 1 s').toBeGreaterThan(away[0] * 1.3);
    // A grain inside the cloud is boxed in by its neighbours (one to a cell), so the cloud thins from its edges:
    // measured, a mean of 11 CSS px from home at 4 s, the outer grains far further.
    expect(away[3]).toBeGreaterThan(8);
  });
});

test.describe('Dissolve, criterion 5, with Gravity: the grains fall and pile, one to a cell', () => {
  // Sand on a narrow ledge (a letter's stroke) drains off its edges a grain at a time, like an hourglass, so a heap is
  // still settling for a while after the swipe: measured, 13% of the grains moving at 3 s.
  test('held loose: one to a cell and none inside content throughout, most still by 3 s and 20 s, resting on something', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    await setSettings(page, 'dissolve', { gravity: 1 });
    await page.evaluate(() => window.site?.scatter(true));
    await swipe(page, 3000);
    for (let i = 1; i <= 20; i++) {
      await step(page, 1);
      const g = await grains(page);
      expect(g.most, `grains in one cell at ${i} s`).toBeLessThanOrEqual(1);
      expect(g.inSolid, `grains inside content at ${i} s`).toBe(0);
      if (i === 3) expect(g.loose / (g.loose + g.resting), 'share still moving at 3 s').toBeLessThanOrEqual(0.15);
    }
    const g = await grains(page);
    expect(g.resting).toBeGreaterThan(200);
    // The drifting air still nudges a few grains on a heap's surface: measured, 26 of some 6,600.
    expect(g.loose / (g.loose + g.resting), 'share still moving at 20 s').toBeLessThan(0.02);
    expect(g.supported / g.resting, 'share resting on something').toBeGreaterThanOrEqual(0.9);
  });
});

test.describe('Dissolve, criterion 6: exact at rest', () => {
  test('Comes back after plus 2 s, every grain is home and the view is the one before the swipe, to the pixel', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    await step(page, 0.1);
    const before = await shot(page);
    await swipe(page, 3000);
    await step(page, 0.5);
    expect((await diff(page, before, await shot(page))).count).toBeGreaterThan(500);
    await step(page, 2 + 2);
    const g = await grains(page);
    expect(g.loose + g.resting + g.returning).toBe(0);
    expect((await diff(page, before, await shot(page))).count, 'pixels that differ from before').toBe(0);
  });
});

test.describe('Dissolve, criterion 7: a scroll sends the grains home', () => {
  test('scrolled 200 px with grains loose, 2 s later the view is an untouched view at the new place', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    await scrollTo(page, 200);
    await step(page, 0.1);
    const untouched = await shot(page);
    await scrollTo(page, 0);
    await step(page, 0.1);
    await swipe(page, 3000);
    await step(page, 0.3);
    await scrollTo(page, 200);
    await step(page, 0.1);
    expect((await grains(page)).returning, 'grains flying home').toBeGreaterThan(0);
    await step(page, 2);
    expect((await diff(page, untouched, await shot(page))).count, 'pixels that differ from an untouched view').toBe(0);
  });
});

test.describe('Dissolve, criterion 8: the page still works with its pixels loose', () => {
  test('a click on the hero button while it is sand follows its link; typing into the field while it is sand types', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'dissolve');
    await page.evaluate(() => window.site?.scatter(true));
    const button = (await rectsOf(page, '.hero .button'))[0];
    await sweep(
      page,
      [
        { x: button.x - 10, y: button.y + button.height / 2 },
        { x: button.x + button.width + 10, y: button.y + button.height / 2 },
      ],
      0.03,
    );
    await step(page, 0.5);
    expect((await grains(page)).loose + (await grains(page)).resting).toBeGreaterThan(100);
    await page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#how');

    await page.evaluate(() => {
      const c = document.querySelector('[data-htmlgpu-fx="page"]');
      const f = document.querySelector('#hello-form');
      if (c && f) c.scrollTop += f.getBoundingClientRect().top - 300;
    });
    await settle(page);
    await step(page, 2);
    const field = (await rectsOf(page, '#hello-form input'))[0];
    await sweep(
      page,
      [
        { x: field.x - 10, y: field.y + field.height / 2 },
        { x: field.x + field.width + 10, y: field.y + field.height / 2 },
      ],
      0.05,
    );
    await step(page, 0.3);
    expect((await grains(page)).loose + (await grains(page)).resting).toBeGreaterThan(50);
    await page.locator('#hello-form input').fill('');
    await page.locator('#hello-form input').pressSequentially('sand');
    expect(await page.locator('#hello-form input').inputValue()).toBe('sand');
  });
});

test.describe('Dissolve, criterion 9: the same every run', () => {
  test('two runs of the same swipe give the same picture at 1 s', async ({ page }) => {
    const run = async () => {
      await open(page);
      await choose(page, 'dissolve');
      await swipe(page, 3000);
      await step(page, 1);
      return shot(page);
    };
    const a = await run();
    const b = await run();
    expect((await diff(page, a, b)).count).toBe(0);
  });
});
