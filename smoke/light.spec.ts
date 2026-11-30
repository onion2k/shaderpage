// plans/drop-in.md, part 3, and plans/dissolve-ink-garden.md: the lit effects, and Ink bleed and Garden, on a light ground. fixtures/minimal.html?light&held is a white page with
// black text, a card, a field and a rule, wrapped by the core (not the brochure) with the clock held. Each lit effect
// must change the ground somewhere in the view by at least 8 levels (so that it is seen, not merely not broken), and
// the ground within 5 CSS px of the text must still hold the text at 7:1 as drawn, measured over the view as
// smoke/effects.spec.ts's criterion 6 does; beside the card, the dark slab's edge at 3:1. The ground is shaded, so the
// caps are floors here, and the helpers are the same ones with `floor` set.
import { expect, test, type Page } from '@playwright/test';
import { luminanceFloor } from '../test/contrast';
import { openFx } from './drop-site';
import { capReport, choose, diff, settle, shot, slabEdgeReport, step, type CssRect } from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const INK = '#000000';
const TEXT_FLOOR = luminanceFloor(INK, 7);
// The card has a black 1 px border: its edge, against the ground beside it, must keep 3:1.
const SLAB_FLOOR = luminanceFloor(INK, 3);

async function openLight(page: Page): Promise<void> {
  await page.goto('/fixtures/minimal.html?light&held');
  await page.waitForFunction(() => Reflect.has(window, 'fxm') && Reflect.has(window, 'site'));
  await page.evaluate(() => (window as unknown as { fxm: { start(): Promise<void> } }).fxm.start());
  await page.waitForFunction(() => (window.site?.state().uploads ?? 0) >= 1);
  await settle(page);
}

function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

const holds: Record<string, [number, number] | undefined> = {
  godrays: [444, 200],
  neon: [1, 1],
  smoke: undefined,
  caustics: undefined,
  water: undefined,
};
const seconds: Record<string, number> = {
  godrays: 3,
  neon: 3,
  smoke: 4,
  caustics: 3,
  water: 10,
  ink: 2,
  garden: 2,
  shadows: 1,
  paper: 1,
  dapple: 3,
};

/**
 * What brings Ink bleed and Garden (plans/dissolve-ink-garden.md) to their fullest before the picture: a wet sweep along
 * the heading and the first card's top, every setting at its highest; the pointer resting above the first card and
 * beside the heading, flowers quickest, reading at its most. Fed through `site.sweep`, as the brochure's tests are.
 */
const acts: Record<string, ((page: Page) => Promise<void>) | undefined> = {
  ink: async (page) => {
    await page.evaluate(() => window.site?.settings('ink', { brush: 96, spread: 2, dries: 20, fades: 120 }));
    const [h] = await rectsOf(page, 'h1');
    const [card] = await rectsOf(page, '.card');
    const points = [
      ...Array.from({ length: 21 }, (_, i) => ({ x: h.x + (i / 20) * (h.width + 80), y: h.y + h.height / 2 })),
      ...Array.from({ length: 21 }, (_, i) => ({ x: card.x + (i / 20) * card.width, y: card.y - 10 })),
    ];
    await page.evaluate((p) => window.site?.sweep(p, 1.5), points);
  },
  // The quiet effects (plans/quiet-effects.md) with every setting at its highest.
  shadows: async (page) => {
    await page.evaluate(() => window.site?.settings('shadows', { depth: 16, softness: 24, strength: 2 }));
  },
  paper: async (page) => {
    await page.evaluate(() => window.site?.settings('paper', { grain: 2, fibres: 2, size: 1 }));
  },
  dapple: async (page) => {
    await page.evaluate(() => window.site?.settings('dapple', { strength: 2, leaf: 200 }));
  },
  garden: async (page) => {
    await page.evaluate(() => window.site?.settings('garden', { grows: 5, reading: 1 }));
    const [h] = await rectsOf(page, 'h1');
    const [card] = await rectsOf(page, '.card');
    for (const at of [
      { x: card.x + card.width / 2, y: card.y - 14 },
      { x: h.x + h.width + 30, y: h.y + h.height / 2 },
    ]) {
      await page.evaluate((p) => window.site?.sweep([p]), at);
      await step(page, 8);
    }
    await page.evaluate(() => window.site?.leave());
  },
};

for (const id of [
  'godrays',
  'neon',
  'caustics',
  'smoke',
  'water',
  'ink',
  'garden',
  'shadows',
  'paper',
  'dapple',
] as const) {
  test(`${id} on a light ground: changes the ground by at least 8 levels, and holds text at 7:1 and the card's edge at 3:1`, async ({
    page,
  }) => {
    await openLight(page);
    await choose(page, 'ripples');
    await step(page, 1);
    const plain = await shot(page);
    await choose(page, id);
    const hold = holds[id];
    if (hold) await page.evaluate(([x, y]) => window.site?.light(x, y), hold);
    await acts[id]?.(page);
    await step(page, seconds[id]);
    const lit = await shot(page);

    const d = await diff(page, plain, lit);
    const view: CssRect[] = [{ x: 0, y: 0, width: 1280, height: 800 }];
    const slabs = await rectsOf(page, '.card, input, button');
    const r = await capReport(page, plain, lit, {
      rects: view,
      scale: 2,
      ground: [255, 255, 255],
      cap: TEXT_FLOOR,
      reach: 5,
      slabs,
      floor: true,
    });
    const edge = await slabEdgeReport(page, plain, lit, {
      slabs,
      scale: 2,
      ground: [255, 255, 255],
      cap: SLAB_FLOOR,
      reach: 2,
      floor: true,
    });
    // The figures, for the report.
    console.log(
      `light ${id}: max change ${d.maxDelta} levels, ${d.count} pixels changed; near text ${r.checked} pixels checked, darkest luminance ${r.worst.toFixed(4)} (floor ${TEXT_FLOOR.toFixed(4)}); beside the card ${edge.checked} checked, darkest ${edge.worst.toFixed(4)} (floor ${SLAB_FLOOR.toFixed(4)})`,
    );
    // Paper is a few levels by design: at its highest, at most 8 (plans/quiet-effects.md, criterion 10).
    expect(d.maxDelta, 'the largest change to any pixel, in levels').toBeGreaterThanOrEqual(id === 'paper' ? 3 : 8);
    expect(r.checked, 'ground pixels near text that were checked').toBeGreaterThan(2000);
    // Godrays is capped near text on a light ground (Chris, 2026-11-28), as the other lit effects are; on a dark one it
    // keeps his exemption (smoke/effects.spec.ts).
    expect(
      r.over,
      `pixels near text darker than the 7:1 floor ${TEXT_FLOOR.toFixed(4)} (darkest ${r.worst.toFixed(4)})`,
    ).toBe(0);
    expect(edge.checked, 'ground pixels beside a slab that were checked').toBeGreaterThan(200);
    expect(
      edge.over,
      `pixels beside a slab under the 3:1 floor ${SLAB_FLOOR.toFixed(4)} (darkest ${edge.worst.toFixed(4)})`,
    ).toBe(0);
  });
}

test('the content mask carries over to a light page: black text seeds the distance field, open white ground does not', async ({
  page,
}) => {
  await openLight(page);
  await choose(page, 'caustics');
  await step(page, 1);
  // The h1's box: some point along its middle line is on a glyph (distance 0 to the nearest solid pixel), and a patch of
  // ground well clear of every block is as far as the field reaches. Read from the texture, so the thresholds
  // (SOLID_FAR_LOW and SOLID_FAR_HIGH in common.wgsl) are what is held, as the page draws it.
  const h1 = (await rectsOf(page, 'h1'))[0];
  const along: [number, number][] = [];
  for (let x = h1.x; x < h1.x + 120; x += 2) along.push([x, h1.y + h1.height / 2]);
  const onText = await page.evaluate((p) => window.site?.halo(p, 'text'), along);
  expect(Math.min(...(onText ?? [99])), 'the nearest the field gets to the heading').toBeLessThan(1);
  const blocks = await page.evaluate(() => window.site?.blocks() ?? []);
  const open = [1100, 700] as [number, number];
  expect(
    blocks.every(
      (k) => open[0] < k.x - 60 || open[0] > k.x + k.width + 60 || open[1] < k.y - 60 || open[1] > k.y + k.height + 60,
    ),
    'the patch is clear of every block',
  ).toBe(true);
  const [far] = (await page.evaluate((p) => window.site?.halo(p, 'text'), [open])) ?? [0];
  expect(far, 'the field over open ground').toBeGreaterThanOrEqual(47);
});

// plans/covering-ground.md, criterion 3: the lit effects on a page whose ground is a white sheet over a teal body
// (fixtures/sheet.html), through the drop-in files, in real time. The ground is the sheet's, so the same holds as on a
// white page: the ground changes by at least 8 levels, and text keeps 7:1 and a slab's edge 3:1 as drawn. The teal
// header and footer are not ground (they are drawn as they are), so only the sheet's pixels are read.
for (const id of ['godrays', 'neon', 'caustics', 'smoke', 'water'] as const) {
  test(`sheet.html with ${id}: the sheet's ground changes by at least 8 levels, and text keeps 7:1 and a slab's edge 3:1`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    const frames = (n: number) =>
      page.evaluate(async (count) => {
        for (let i = 0; i < count; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
      }, n);
    // The plain picture is the same page at rest in the canvas, Ripples with nothing pressed, as drop.spec.ts does.
    await openFx(page, 'sheet.html', 'ripples');
    await frames(5);
    const plain = await shot(page);

    await openFx(page, 'sheet.html', id);
    await page.mouse.move(1100, 650);
    const stir = async () => {
      if (id === 'smoke' || id === 'water') {
        // Water is poured by a press; smoke is stirred by the pointer's move.
        if (id === 'water') await page.mouse.down();
        for (let i = 0; i < 6; i++) await page.mouse.move(300 + i * 90, 250 + (i % 2) * 60);
        if (id === 'water') await page.mouse.up();
      }
      await frames(20);
    };
    let lit = await shot(page);
    let d = await diff(page, plain, lit);
    for (let attempt = 0; attempt < 40 && d.maxDelta < 8; attempt++) {
      await stir();
      lit = await shot(page);
      d = await diff(page, plain, lit);
    }
    expect(d.maxDelta, 'the largest change to any pixel, in levels').toBeGreaterThanOrEqual(8);

    const slabs = await rectsOf(page, '.card, input, button, header, footer');
    // The sheet in the view: below the header, which is teal and not ground.
    const sheet: CssRect[] = [{ x: 0, y: 104, width: 1280, height: 696 }];
    let overText = 0;
    let overEdge = 0;
    let checked = Infinity;
    let checkedEdge = Infinity;
    for (let sample = 0; sample < 3; sample++) {
      if (sample > 0) {
        await stir();
        lit = await shot(page);
      }
      const r = await capReport(page, plain, lit, {
        rects: sheet,
        scale: 2,
        ground: [255, 255, 255],
        cap: TEXT_FLOOR,
        reach: 5,
        slabs,
        floor: true,
      });
      const e = await slabEdgeReport(page, plain, lit, {
        slabs,
        scale: 2,
        ground: [255, 255, 255],
        cap: SLAB_FLOOR,
        reach: 2,
        floor: true,
      });
      overText += r.over;
      overEdge += e.over;
      checked = Math.min(checked, r.checked);
      checkedEdge = Math.min(checkedEdge, e.checked);
    }
    console.log(
      `sheet ${id}: largest change ${d.maxDelta} levels; near text ${checked} pixels checked, ${overText} under the floor; beside a slab ${checkedEdge} checked, ${overEdge} under`,
    );
    expect(checked, 'ground pixels near text that were checked').toBeGreaterThan(1000);
    expect(overText, 'pixels near text under the 7:1 floor').toBe(0);
    expect(checkedEdge, 'ground pixels beside a slab that were checked').toBeGreaterThan(200);
    expect(overEdge, 'pixels beside a slab under the 3:1 floor').toBe(0);
  });
}
