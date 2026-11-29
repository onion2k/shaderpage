// The per-effect frame gate (plans/shader-effects.md, "Performance risk"), beside live.spec.ts: each of the nine effects
// at 2560x1600, pixel ratio 1, `?test=live` (the real clock and loop), over 120 animation frames, still and then
// scrolling at 17 px a frame. Budget, as the plan says: the gap between frames at a median of at most 17.5 ms and a 95th
// percentile of at most 25 ms. And set-up: from asking for an effect to its first frame after, under 300 ms, on a page
// where that effect's pipelines have not been built.
//
// WHAT THIS CAN AND CANNOT SHOW. Chrome ties animation frames to the screen's 60 Hz, so the gap sits at 16.7 ms for
// any effect that fits in a frame, however much room it has; a gap over 17.5 ms is an effect that does not. The gate
// therefore catches an effect getting too slow and shows no headroom. The script work per frame is held apart, by
// perf.spec.ts, for the three scenes of Ripples only.
//
// STABILITY, measured 2026-11-28: this spec run three times one after another on this Mac (Chrome 158, Metal) once the
// machine was quiet, and every effect passed in the first window every time. Across the 27 runs of an effect (9 effects,
// 3 runs): median gap 16.5 to 16.7 ms, 95th percentile 17.3 to 18.6 ms (still and scrolling alike), set-up 13 to 33 ms.
// With the machine busy (other sessions' scripts, an image generator on the GPU) single windows reached 95th
// percentiles of 26 to 100 ms for any effect, Ripples included: see BEST OF.
import { expect, test } from '@playwright/test';
import { open } from './site';
import { openFx, setUpMs } from './drop-site';
import { best, BUDGET, FRAMES, round } from './frame-gate';
import { EFFECTS } from '../src/effects/catalog';

test.use({ viewport: { width: 2560, height: 1600 }, deviceScaleFactor: 1 });

for (const { id, label } of EFFECTS) {
  test.describe(label, () => {
    test(`set-up, then ${FRAMES} frames still and scrolling, inside the budget`, async ({ page }) => {
      await open(page, { live: true });
      // Set-up: asking for the effect to the first frame after it is the one drawn.
      const setUp = await page.evaluate(async (effect) => {
        if (!window.site) throw new Error('no window.site');
        const t0 = performance.now();
        await window.site.effect(effect);
        await new Promise((resolve) => requestAnimationFrame(resolve));
        return performance.now() - t0;
      }, id);
      expect((await page.evaluate(() => window.site?.state().effect)) ?? null).toBe(id);
      expect((await page.evaluate(() => window.site?.state().failed)) ?? {}).toEqual({});
      // A moment for the first frames' own work (a pipeline's first use, the first upload) to be behind.
      await page.waitForTimeout(500);

      const still = await best(page, false);
      const scrolled = await best(page, true);
      const figures = {
        id,
        setUpMs: round(setUp),
        still,
        scrolling: scrolled,
      };
      console.log(`frames ${JSON.stringify(figures)}`);

      expect(setUp, `set-up of ${id}, ms`).toBeLessThan(BUDGET.setUp);
      expect(figures.still.median, `${id} still: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(figures.still.p95, `${id} still: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
      expect(figures.scrolling.median, `${id} scrolling: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(figures.scrolling.p95, `${id} scrolling: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
    });
  });
}

// plans/effect-settings.md, criterion 8: the highest counts the sliders allow, at this size. At 2560 by 1600 the view is
// four times the reference view, so the default count is already at its cap here (6,000 flakes, 64,000 particles) and this
// asks for the cap by the setting; it holds that the count really is the cap, and then the same budget as above. A
// second window of figures is taken with every setting of the effect at its highest.
import { SETTINGS } from '../src/effects/settings';

for (const [id, count, total] of [
  ['snow', 'flakes', 6000],
  ['water', 'amount', 64000],
] as const) {
  for (const every of [false, true]) {
    test.describe(`${id} at its highest ${every ? 'settings' : 'count'}`, () => {
      test(`${FRAMES} frames still and scrolling, inside the budget`, async ({ page }) => {
        await open(page, { live: true });
        const values = every
          ? Object.fromEntries(SETTINGS[id].map((s) => [s.name, s.max]))
          : { [count]: SETTINGS[id].find((s) => s.name === count)?.max ?? 0 };
        const setUp = await page.evaluate(
          async ([effect, v]) => {
            if (!window.site) throw new Error('no window.site');
            window.site.settings(effect, v);
            const t0 = performance.now();
            await window.site.effect(effect);
            await new Promise((resolve) => requestAnimationFrame(resolve));
            return performance.now() - t0;
          },
          [id, values] as const,
        );
        expect((await page.evaluate(() => window.site?.state().failed)) ?? {}).toEqual({});
        await page.waitForTimeout(500);
        const read = await page.evaluate(async (effect) => {
          const r = effect === 'snow' ? await window.site?.snow([]) : await window.site?.water([]);
          return r?.total ?? null;
        }, id);
        expect(read, `${id}'s count at 2560 by 1600`).toBe(total);
        const still = await best(page, false);
        const scrolled = await best(page, true);
        console.log(
          `frames ${JSON.stringify({ id, every, total, setUpMs: round(setUp), still, scrolling: scrolled })}`,
        );
        expect(setUp, `set-up of ${id}, ms`).toBeLessThan(BUDGET.setUp);
        expect(still.median, `${id} still: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
        expect(still.p95, `${id} still: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
        expect(scrolled.median, `${id} scrolling: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
        expect(scrolled.p95, `${id} scrolling: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
      });
    });
  }
}

// plans/drop-in.md, part 5: each effect through its drop-in file (dist/fx/fx-<id>.js, made by `npm run build:drop`) on
// fixtures/light.html, a white page with a fixed header, a sticky aside, cards, a form and a long run of sections: the same
// gate, the same best of five windows. Set-up here is the page's own: from DOMContentLoaded to the first frame after the
// effect is running, on a page where its pipelines were not built. The scrolling window moves `[data-htmlgpu-fx="page"]`,
// which is the drop-in's container as it is the brochure's.
for (const { id, label } of EFFECTS) {
  test.describe(`${label}, as a drop-in file on a light page`, () => {
    test(`set-up, then ${FRAMES} frames still and scrolling, inside the budget`, async ({ page }) => {
      const { errors } = await openFx(page, 'light.html', id);
      const setUp = await setUpMs(page);
      expect((await page.evaluate(() => window.fx?.state())) ?? null).toEqual({
        effect: id,
        on: true,
        running: true,
        reason: null,
      });
      // The first frames' own work (a pipeline's first use, the first upload) is behind after thirty frames.
      await page.evaluate(async () => {
        for (let i = 0; i < 30; i++) await new Promise((resolve) => requestAnimationFrame(resolve));
      });
      const still = await best(page, false);
      const scrolled = await best(page, true);
      const figures = { id, dropIn: true, setUpMs: round(setUp), still, scrolling: scrolled };
      console.log(`frames ${JSON.stringify(figures)}`);
      expect(errors).toEqual([]);
      expect(setUp, `set-up of ${id}, ms`).toBeLessThan(BUDGET.setUp);
      expect(figures.still.median, `${id} still: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(figures.still.p95, `${id} still: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
      expect(figures.scrolling.median, `${id} scrolling: median gap`).toBeLessThanOrEqual(BUDGET.medianGap);
      expect(figures.scrolling.p95, `${id} scrolling: 95th percentile gap`).toBeLessThanOrEqual(BUDGET.p95Gap);
    });
  });
}
