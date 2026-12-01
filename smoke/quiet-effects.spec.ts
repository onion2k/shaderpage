// plans/quiet-effects.md: Shadows, Paper and Dappled shade, on the brochure with the clock held. Criteria 3, 5 to 7, 9 to
// 11, 13 and 14 here; the contrast criteria (8, 12, 15) and "content left alone" are held with the other effects', in
// smoke/effects.spec.ts, and the light page in smoke/light.spec.ts; criterion 4 (the drop-in under reduced motion) is in
// smoke/drop.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { luminance, parseHex } from '../test/contrast';
import {
  capReport,
  choose,
  diff,
  effects,
  open,
  patchMeans,
  regionDiff,
  scrollTo,
  setSettings,
  settle,
  shot,
  state,
  step,
  type CssRect,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const tokenCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokenCss);
  if (!found) throw new Error(`no --${name} token`);
  return found[1];
};
const GROUND = parseHex(token('ground')) as unknown as [number, number, number];

function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

/** The plain page drawn through Ripples at rest, at a scroll place. */
async function rest(page: Page, at: number): Promise<Buffer> {
  await choose(page, 'ripples');
  await scrollTo(page, at);
  await step(page, 1);
  return shot(page);
}

const SLABS = '.card, .button, #hello-form input, #hello-form button';

test.describe('criterion 3: reduced motion in the brochure', () => {
  test.use({ reducedMotion: 'reduce' });
  test('loads plain; Shadows chosen is on, and stays on through the setting changing; Dappled shade chosen is on too', async ({
    page,
  }) => {
    await open(page, { expect: 'plain' });
    expect((await state(page)).wrapped).toBe(false);
    await choose(page, 'shadows');
    expect((await state(page)).wrapped).toBe(true);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await settle(page);
    await settle(page);
    expect((await state(page)).wrapped).toBe(true);
    expect((await state(page)).effect).toBe('shadows');
    await choose(page, 'dapple');
    expect((await state(page)).effect).toBe('dapple');
    expect((await state(page)).wrapped).toBe(true);
  });
});

test.describe('criterion 5: the still effects draw nothing at rest', () => {
  for (const id of ['shadows', 'paper'] as const) {
    test(`${id}: no frame over 5 stepped s with nothing done, and one on a scroll`, async ({ page }) => {
      await open(page);
      await choose(page, id);
      await step(page, 1);
      const before = (await state(page)).frames;
      for (let i = 0; i < 50; i++) expect(await step(page, 0.1), `step ${i}`).toBe(false);
      expect((await state(page)).frames).toBe(before);
      await scrollTo(page, 300);
      await step(page, 1);
      expect((await state(page)).frames).toBeGreaterThan(before);
    });
  }
});

test.describe('Shadows', () => {
  test('criterion 6: the ground under each card and the hero button is darker, and above a card it is unchanged', async ({
    page,
  }) => {
    for (const at of [0, 700]) {
      await open(page);
      const plain = await rest(page, at);
      await choose(page, 'shadows');
      await step(page, 1);
      const lit = await shot(page);
      const blocks = (await rectsOf(page, at === 0 ? '.button' : '.card')).filter((r) => r.y + r.height + 16 < 800);
      expect(blocks.length, `blocks at ${at}`).toBeGreaterThan(0);
      for (const b of blocks) {
        // Under the block, a CSS px or two clear of its edge, at three points along it.
        const under: [number, number][] = [0.25, 0.5, 0.75].map((f) => [b.x + b.width * f, b.y + b.height + 5]);
        const [was, now] = [await patchMeans(page, plain, under, 1, 2), await patchMeans(page, lit, under, 1, 2)];
        under.forEach((_, i) => expect(now[i], `under a block at ${at}, point ${i}`).toBeLessThan(was[i] - 1));
      }
      // Above a card the light is from: no pixel of a strip 8 to 14 CSS px above it moves by more than 2 levels.
      if (at === 700) {
        const strips = blocks.map((b) => ({ x: b.x, y: b.y - 14, width: b.width, height: 6 }));
        const r = await regionDiff(page, plain, lit, strips, 0, 2, 2);
        expect(r.pixels).toBeGreaterThan(1000);
        expect(r.differing, `pixels above a card changed by more than 2 levels (worst ${r.worst})`).toBe(0);
      }
    }
  });

  test('criterion 7: no ground within 5 CSS px of text is darker than the plain ground, at every setting at its highest', async ({
    page,
  }) => {
    // 2450: the "Still a web page" section's heading and words (1500 is now inside the gallery's cards).
    for (const at of [0, 700, 2450]) {
      await open(page);
      const plain = await rest(page, at);
      await setSettings(page, 'shadows', { depth: 16, softness: 24, strength: 2, angle: 0 });
      await choose(page, 'shadows');
      await step(page, 1);
      const lit = await shot(page);
      const slabs = await rectsOf(page, SLABS);
      const r = await capReport(page, plain, lit, {
        rects: [{ x: 0, y: 0, width: 1280, height: 800 }],
        scale: 2,
        ground: GROUND,
        // A floor just under the ground's own luminance: any shade at all is under it.
        cap: luminance(parseHex(token('ground'))) * 0.999,
        reach: 5,
        slabs,
        floor: true,
      });
      expect(r.checked, `ground pixels near text at ${at}`).toBeGreaterThan(5000);
      expect(r.over, `pixels near text shaded at ${at} (darkest ${r.worst.toFixed(5)})`).toBe(0);
    }
  });

  test('criterion 9: with the light from the upper left the shadow falls to the right of a card’s foot', async ({
    page,
  }) => {
    await open(page);
    const plain = await rest(page, 700);
    await setSettings(page, 'shadows', { angle: -45, depth: 12 });
    await choose(page, 'shadows');
    await step(page, 1);
    const lit = await shot(page);
    const [card] = await rectsOf(page, '.card');
    // Two strips beside the card's lower half, 4 to 14 CSS px out from either side.
    const right = { x: card.x + card.width + 4, y: card.y + card.height / 2, width: 10, height: card.height / 2 };
    const left = { x: card.x - 14, y: card.y + card.height / 2, width: 10, height: card.height / 2 };
    const r = await regionDiff(page, plain, lit, [right], 0, 2, 1);
    const l = await regionDiff(page, plain, lit, [left], 0, 2, 1);
    expect(r.differing, 'shaded on the right').toBeGreaterThan(l.differing * 4 + 100);
  });
});

test.describe('Paper', () => {
  test('criterion 10: the open ground varies, by at most 8 levels at the highest setting', async ({ page }) => {
    await open(page);
    const plain = await rest(page, 0);
    await setSettings(page, 'paper', { grain: 2, fibres: 2 });
    await choose(page, 'paper');
    await step(page, 1);
    const lit = await shot(page);
    const d = await diff(page, plain, lit);
    expect(d.count, 'pixels the paper changed').toBeGreaterThan(100_000);
    expect(d.maxDelta, 'the largest change, in levels').toBeLessThanOrEqual(8);
    expect(d.maxDelta).toBeGreaterThanOrEqual(3);
  });

  test('criterion 11: fixed to the page, so a patch of open ground is the same after a scroll of 200 px', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'paper');
    await scrollTo(page, 600);
    await step(page, 1);
    const before = await shot(page);
    await scrollTo(page, 800);
    await step(page, 1);
    const after = await shot(page);
    // A patch of the right-hand margin, open ground in both views, at the same page rows: 200 CSS px higher after.
    const patch = { x: 1250, y: 300, width: 25, height: 200 };
    const moved = { ...patch, y: patch.y - 200 };
    const same = await regionPair(page, before, after, patch, moved);
    expect(same.pixels).toBeGreaterThan(10_000);
    expect(same.differing, `pixels of the patch that moved with the view, not the page (worst ${same.worst})`).toBe(0);
  });
});

test.describe('Dappled shade', () => {
  test('criterion 13: lights the dark ground by at least 8 levels somewhere, and nowhere inside a card', async ({
    page,
  }) => {
    await open(page);
    const plain = await rest(page, 700);
    await choose(page, 'dapple');
    await step(page, 3);
    const lit = await shot(page);
    const d = await diff(page, plain, lit);
    expect(d.maxDelta).toBeGreaterThanOrEqual(8);
    const cards = await rectsOf(page, '.card');
    const r = await regionDiff(page, plain, lit, cards, 4, 2);
    expect(r.differing).toBe(0);
  });

  test('criterion 14: it moves, and with Breeze at ×0 it is still', async ({ page }) => {
    await open(page);
    await choose(page, 'dapple');
    await step(page, 2);
    const a = await shot(page);
    await step(page, 1);
    const b = await shot(page);
    expect((await diff(page, a, b)).count, 'pixels moved in 1 s').toBeGreaterThan(1000);
    await setSettings(page, 'dapple', { breeze: 0 });
    await step(page, 0.1);
    const c = await shot(page);
    await step(page, 1);
    const e = await shot(page);
    expect((await diff(page, c, e)).count, 'pixels moved in 1 s with no breeze').toBe(0);
  });

  test('stays put in the view while the page scrolls beneath it', async ({ page }) => {
    await open(page);
    const plainA = await rest(page, 600);
    const plainB = await rest(page, 640);
    await setSettings(page, 'dapple', { breeze: 0 });
    await choose(page, 'dapple');
    await scrollTo(page, 600);
    await step(page, 1);
    const before = await shot(page);
    await scrollTo(page, 640);
    await step(page, 1);
    const after = await shot(page);
    // Only open ground, more than 30 CSS px from anything drawn in either plain view, where no cap moves with the page.
    const r = await openGroundSame(page, [plainA, plainB, before, after], GROUND, 30);
    expect(r.pixels, 'open ground compared').toBeGreaterThan(100_000);
    expect(r.differing, `open ground that moved with the page (worst ${r.worst})`).toBe(0);
  });
});

test('effects off after a quiet effect puts the page back', async ({ page }) => {
  await open(page);
  await choose(page, 'shadows');
  await step(page, 1);
  await effects(page, false);
  await page.waitForFunction(() => window.site?.state().wrapped === false);
  expect((await state(page)).wrapped).toBe(false);
});

/** One patch of picture `a` against another patch, the same size, of picture `b` (CSS px, ratio 2). */
function regionPair(page: Page, a: Buffer, b: Buffer, ra: CssRect, rb: CssRect) {
  return page.evaluate(
    async ([a64, b64, ra, rb]) => {
      const load = async (data: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d', { colorSpace: 'srgb' });
        if (!g) throw new Error('no 2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const [p, q] = [await load(a64), await load(b64)];
      let pixels = 0;
      let differing = 0;
      let worst = 0;
      for (let y = 0; y < ra.height * 2; y++) {
        for (let x = 0; x < ra.width * 2; x++) {
          const i = ((ra.y * 2 + y) * p.width + ra.x * 2 + x) * 4;
          const j = ((rb.y * 2 + y) * q.width + rb.x * 2 + x) * 4;
          let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(p.data[i + c] - q.data[j + c]));
          pixels++;
          if (d > 0) differing++;
          worst = Math.max(worst, d);
        }
      }
      return { pixels, differing, worst };
    },
    [a.toString('base64'), b.toString('base64'), ra, rb] as const,
  );
}

/**
 * Pixels that are the ground (within 1 level) in both plain pictures and have nothing else within `clear` CSS px in
 * either (ratio 2): how many, and how many of them differ between the two lit pictures.
 */
function openGroundSame(page: Page, pictures: Buffer[], ground: [number, number, number], clear: number) {
  return page.evaluate(
    async ([all, ground, clear]) => {
      const load = async (data: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${data}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d', { colorSpace: 'srgb' });
        if (!g) throw new Error('no 2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, c.width, c.height);
      };
      const [pa, pb, la, lb] = await Promise.all(all.map(load));
      const w = pa.width;
      const h = pa.height;
      const busy = new Uint8Array(w * h);
      for (let k = 0; k < w * h; k++) {
        const i = k * 4;
        for (const p of [pa, pb]) for (let c = 0; c < 3; c++) if (Math.abs(p.data[i + c] - ground[c]) > 1) busy[k] = 1;
      }
      // Grown by `clear` as a square, in two passes.
      const r = clear * 2;
      const grow = (src: Uint8Array, across: boolean) => {
        const out = new Uint8Array(w * h);
        const [outer, inner] = across ? [h, w] : [w, h];
        for (let o = 0; o < outer; o++) {
          let last = -1e9;
          const at = (n: number) => (across ? o * w + n : n * w + o);
          const hit = new Int32Array(inner);
          for (let n = 0; n < inner; n++) {
            if (src[at(n)]) last = n;
            hit[n] = last;
          }
          let next = 1e9;
          for (let n = inner - 1; n >= 0; n--) {
            if (src[at(n)]) next = n;
            if (n - hit[n] <= r || next - n <= r) out[at(n)] = 1;
          }
        }
        return out;
      };
      const near = grow(grow(busy, true), false);
      let pixels = 0;
      let differing = 0;
      let worst = 0;
      for (let k = 0; k < w * h; k++) {
        if (near[k]) continue;
        const i = k * 4;
        let d = 0;
        for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(la.data[i + c] - lb.data[i + c]));
        pixels++;
        if (d > 0) differing++;
        worst = Math.max(worst, d);
      }
      return { pixels, differing, worst };
    },
    [pictures.map((p) => p.toString('base64')), ground, clear] as const,
  );
}
