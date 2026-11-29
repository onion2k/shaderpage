// The perf gate (plans/shader-brochure.md, "Performance risk"). It times the page's own script, not the frames: the
// milliseconds spent in the `paint` handler and in the loop's tick-and-draw, read from `site.timings()`, per animation
// frame. The gap between frames is the screen's pace and says nothing here.
//
// Three scenes, each at 1280x800, pixel ratio 2, `?test=live`, warmed up first, and 120 animation frames long:
// wheel scrolling; eight shockwaves alive; both at once. Held two ways, as checks/gates.md asks:
//   - a BUDGET, absolute: median script work per frame under 4 ms in every scene; and the download of a first visit
//     (HTML, CSS, JS of dist/) not over the size measured when the baseline was written plus 10%.
//   - a BASELINE, `smoke/perf-baseline.json`, held both ways: the figure a scene measured when it was written, and a
//     change either way past the tolerance below fails. `PERF_UPDATE=1 npm run perf:update` writes it again, and is
//     only run for a change meant to move it.
// The judging (centiles, tolerance) is `test/perf-judging.ts`, with unit tests of its own.
//
// WOBBLE, measured 2026-11-27: the unchanged build, `PERF_UPDATE=1 npm run perf` run 12 times one after another on
// this Mac (Chrome 158, Metal, a desk with other work idle), each run warmed up (60 frames) and then 120 frames a scene.
// Lowest to highest over the 12 runs:
//   scene       median ms    p95 ms      uploads/frame    draws/frame
//   scroll      0.2 to 0.3   0.4 to 0.4   0.950 to 1.000   1.942 to 1.992
//   shockwaves  0.1 to 0.1   0.1 to 0.2   0 to 0           1.000 to 1.033
//   both        0.2 to 0.3   0.4 to 0.4   0.967 to 1.000   1.975 to 2.008
// The browser reads `performance.now()` in steps of 0.1 ms, so the time figures wobble by one step and no less; that is
// the whole of their wobble, and one step is 50% of 0.2. So the time figures are held to 40% of the baseline, and one
// step (0.1 ms) is always forgiven: wider than the wobble, narrower than the doubling the gate is there to catch, and
// it fails a figure that moves by two steps. The counts wobbled by under 5%, and are held to 15%. This is a coarse
// gate on time: a median that goes from 0.3 to 0.5 ms fails, one that goes from 0.3 to 0.4 does not. The budget is the
// fine one: 4 ms, absolute.
import { gzipSync } from 'node:zlib';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DOWNLOAD_HEADROOM, judge, median, overBudget, percentile } from '../test/perf-judging';
import { perFrame } from '../src/timings';
import { open, settle, state } from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
test.describe.configure({ mode: 'serial' });

const BASELINE = 'smoke/perf-baseline.json';
const LAST = 'test-results/perf-last.json';
const UPDATING = process.env.PERF_UPDATE === '1';
const FRAMES = 120;
const WARMUP_FRAMES = 60;

/** The plan's budget: median script work per animation frame, in milliseconds, in every scene. */
export const BUDGET_MEDIAN_MS = 4;

/** Per figure: a share of the baseline, and an absolute amount forgiven. See WOBBLE. */
export const HELD = {
  medianMs: { tolerance: 0.4, slack: 0.1 },
  p95Ms: { tolerance: 0.4, slack: 0.1 },
  uploadsPerFrame: { tolerance: 0.15, slack: 0.01 },
  drawsPerFrame: { tolerance: 0.15, slack: 0 },
};

export interface SceneFigures {
  /** Animation frames the scene actually ran (the recorder's count). */
  frames: number;
  medianMs: number;
  p95Ms: number;
  uploadsPerFrame: number;
  drawsPerFrame: number;
  /** Ripples still alive at the end: a scene about shockwaves must still have them. */
  ripplesAtEnd: number;
}

export interface Baseline {
  writtenOn: string;
  scenes: Record<'scroll' | 'shockwaves' | 'both', SceneFigures>;
  download: { rawBytes: number; gzipBytes: number; budgetRawBytes: number; budgetGzipBytes: number };
  /** The nine drop-in files, each held on its own (smoke/drop-files.spec.ts writes and reads it); this spec keeps it as it is. */
  drop?: Record<string, { rawBytes: number; gzipBytes: number; budgetRawBytes: number; budgetGzipBytes: number }>;
}

const results: { scenes: Partial<Baseline['scenes']>; download?: Baseline['download'] } = { scenes: {} };

function readBaseline(): Baseline | undefined {
  return existsSync(BASELINE) ? (JSON.parse(readFileSync(BASELINE, 'utf8')) as Baseline) : undefined;
}

// ---------------------------------------------------------------------------------------------------- the scenes

/** An animation-frame recorder in the page: when each frame began, until it is stopped. */
async function startRecorder(page: Page): Promise<void> {
  await page.evaluate(() => {
    const rec = { starts: [] as number[], running: true, begun: performance.now() };
    (window as unknown as { __rec: typeof rec }).__rec = rec;
    const tick = (t: number) => {
      if (!rec.running) return;
      rec.starts.push(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

function recorded(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __rec: { starts: number[] } }).__rec.starts.length);
}

/** Resolves on the page's next animation frame. */
function nextFrame(page: Page): Promise<void> {
  return page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}

async function untilRest(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const s = window.site?.state();
    return s !== undefined && s.ripples === 0 && s.scroll === 0;
  });
  await settle(page);
}

/** Eight presses at once, spread over the page, as eight pointerdowns on the window, which is where the page listens. */
function pressEight(page: Page): Promise<void> {
  return page.evaluate(() => {
    for (let k = 0; k < 8; k++) {
      window.dispatchEvent(
        new PointerEvent('pointerdown', { clientX: 120 + k * 140, clientY: 160 + (k % 4) * 150, bubbles: true }),
      );
    }
  });
}

/** One wheel step a frame, down for ten frames and up for ten, so the page never runs out of room. */
async function wheelFrame(page: Page, i: number): Promise<void> {
  await page.mouse.wheel(0, Math.floor(i / 10) % 2 === 0 ? 120 : -120);
}

async function runScene(page: Page, options: { wheel: boolean; presses: boolean }): Promise<SceneFigures> {
  await open(page, { live: true });
  await page.mouse.move(640, 400);

  // Warm-up: the same work as the scene, for a while, so the pipeline, the texture and the JIT are in place.
  for (let i = 0; i < WARMUP_FRAMES; i++) {
    if (options.presses && i % 20 === 0) await pressEight(page);
    if (options.wheel) await wheelFrame(page, i);
    await nextFrame(page);
  }
  await untilRest(page);

  const before = await state(page);
  if (options.presses) await pressEight(page);
  await startRecorder(page);
  let i = 0;
  while ((await recorded(page)) < FRAMES) {
    if (options.wheel) await wheelFrame(page, i++);
    else await nextFrame(page);
  }
  const taken = await page.evaluate(() => {
    const rec = (window as unknown as { __rec: { starts: number[]; running: boolean } }).__rec;
    rec.running = false;
    return { starts: rec.starts, end: performance.now(), work: window.site?.timings() ?? [] };
  });
  const after = await state(page);

  const frames = taken.starts.length;
  const work = perFrame(
    taken.work.filter((w) => w.at >= taken.starts[0]),
    taken.starts,
    taken.end,
  );
  // Rounded to the timer's own step and four places, so that the baseline file shows no arithmetic noise.
  const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;
  return {
    frames,
    medianMs: round(median(work), 1),
    p95Ms: round(percentile(work, 95), 1),
    uploadsPerFrame: round((after.uploads - before.uploads) / frames, 4),
    drawsPerFrame: round((after.frames - before.frames) / frames, 4),
    ripplesAtEnd: after.ripples,
  };
}

const SCENES = [
  { key: 'scroll', name: 'wheel scrolling', wheel: true, presses: false },
  { key: 'shockwaves', name: 'eight shockwaves alive', wheel: false, presses: true },
  { key: 'both', name: 'scrolling with eight shockwaves alive', wheel: true, presses: true },
] as const;

test.describe('script work per animation frame', () => {
  for (const scene of SCENES) {
    test(`${scene.name}: inside the budget, and the same as the baseline`, async ({ page }) => {
      const figures = await runScene(page, scene);
      results.scenes[scene.key] = figures;
      console.log(`${scene.key}: ${JSON.stringify(figures)}`);

      // The scene is the scene: it drew, and a shockwave scene still had its shockwaves.
      expect(figures.frames).toBeGreaterThanOrEqual(FRAMES);
      expect(figures.drawsPerFrame, 'draws per animation frame').toBeGreaterThan(0.5);
      if (scene.presses) expect(figures.ripplesAtEnd, 'shockwaves still alive at the end').toBeGreaterThan(0);
      if (scene.wheel) expect(figures.uploadsPerFrame, 'uploads per animation frame').toBeGreaterThan(0.5);

      expect(
        overBudget(figures.medianMs, BUDGET_MEDIAN_MS),
        `median script work ${figures.medianMs} ms against a budget of ${BUDGET_MEDIAN_MS}`,
      ).toBe(false);

      if (UPDATING) return;
      const baseline = readBaseline();
      expect(baseline, `no ${BASELINE}: write it with npm run perf:update`).toBeDefined();
      const was = baseline!.scenes[scene.key];
      for (const [key, { tolerance, slack }] of Object.entries(HELD)) {
        const figure = key as keyof typeof HELD;
        const wasValue = was[figure];
        const nowValue = figures[figure];
        expect(
          judge(wasValue, nowValue, tolerance, slack),
          `${key}: ${nowValue} against a baseline of ${wasValue}`,
        ).toBe('within');
      }
    });
  }
});

// ------------------------------------------------------------------------------------------------- the download

/** The files a first visit fetches, from dist/index.html: itself, its stylesheets and its scripts. */
export function firstVisit(dist = 'dist'): { name: string; raw: Buffer }[] {
  if (!existsSync(join(dist, 'index.html'))) throw new Error(`no ${dist}/index.html: run npm run build first`);
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="(\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  const files = [{ name: 'index.html', raw: Buffer.from(html) }];
  for (const ref of refs) files.push({ name: ref, raw: readFileSync(join(dist, ref)) });
  return files;
}

test.describe('download of a first visit', () => {
  test('HTML, CSS and JS of dist/, raw and gzipped, not over the baseline plus 10%', () => {
    expect(readdirSync('dist').length).toBeGreaterThan(0);
    const files = firstVisit();
    expect(files.length, 'index.html, at least one stylesheet and one script').toBeGreaterThanOrEqual(3);
    const rawBytes = files.reduce((sum, f) => sum + f.raw.length, 0);
    const gzipBytes = files.reduce((sum, f) => sum + gzipSync(f.raw, { level: 9 }).length, 0);
    console.log(`download: ${rawBytes} raw, ${gzipBytes} gzip, from ${files.map((f) => f.name).join(', ')}`);
    results.download = {
      rawBytes,
      gzipBytes,
      budgetRawBytes: Math.ceil(rawBytes * (1 + DOWNLOAD_HEADROOM)),
      budgetGzipBytes: Math.ceil(gzipBytes * (1 + DOWNLOAD_HEADROOM)),
    };
    if (UPDATING) return;
    const baseline = readBaseline();
    expect(baseline, `no ${BASELINE}: write it with npm run perf:update`).toBeDefined();
    const { budgetRawBytes, budgetGzipBytes } = baseline!.download;
    expect(overBudget(rawBytes, budgetRawBytes), `${rawBytes} raw bytes against a budget of ${budgetRawBytes}`).toBe(
      false,
    );
    expect(
      overBudget(gzipBytes, budgetGzipBytes),
      `${gzipBytes} gzip bytes against a budget of ${budgetGzipBytes}`,
    ).toBe(false);
  });
});

test.afterAll(() => {
  mkdirSync('test-results', { recursive: true });
  writeFileSync(LAST, JSON.stringify(results, null, 2) + '\n');
  if (!UPDATING) return;
  const { scroll, shockwaves, both } = results.scenes;
  if (!scroll || !shockwaves || !both || !results.download) {
    throw new Error('a scene did not run, so no baseline is written');
  }
  const baseline: Baseline = {
    writtenOn: new Date().toISOString().slice(0, 10),
    scenes: { scroll, shockwaves, both },
    download: results.download,
    // Written by smoke/drop-files.spec.ts, not here: kept as it was.
    ...(readBaseline()?.drop ? { drop: readBaseline()?.drop } : {}),
  };
  writeFileSync(BASELINE, JSON.stringify(baseline, null, 2) + '\n');
});
