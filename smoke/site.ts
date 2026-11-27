// Helpers the canvas specs share: open the page in test mode with time held, wait until it has decided, step the
// clock, read the state, and count the pixels two pictures differ by. Nothing here waits on a timeout: a wait is for
// a condition, and `settle` is two animation frames, which is how long the browser needs to show what was drawn.
import { expect, type Page } from '@playwright/test';

export interface SiteState {
  wrapped: boolean;
  reason: string | null;
  uploads: number;
  frames: number;
  ripples: number;
  scroll: number;
  grid: [number, number];
  sizedBy: 'device-pixel box' | 'pixel ratio' | null;
}

/** What the page's `window.site` offers, as the specs call it. */
interface SiteApi {
  state(): SiteState;
  step(seconds: number): boolean;
  effects(on: boolean): Promise<void>;
  loseDevice(): void;
  timings(): { kind: 'paint' | 'tick'; at: number; ms: number }[];
}
declare global {
  interface Window {
    site?: SiteApi;
  }
}

/** Console errors and page errors, kept from the moment of the call. A test that expects none reads this at its end. */
export function watchErrors(page: Page): string[] {
  const seen: string[] = [];
  page.on('console', (m) => {
    // The page has no favicon and a dev server answers a request for one with a 404, which the browser logs as an
    // error of its own. It is not the page's script, so it is not counted here.
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) seen.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => seen.push(`page: ${e.message}`));
  return seen;
}

/**
 * Opens the page with `?test` and waits until it has decided what it is: wrapped and showing its first upload, or
 * plain with its control shown. `hash` is the address's fragment, with its `#`.
 */
export async function open(
  page: Page,
  options: { hash?: string; expect?: 'on' | 'plain'; live?: boolean } = {},
): Promise<void> {
  await page.goto(`/?test${options.live ? '=live' : ''}${options.hash ?? ''}`);
  await page.locator('#effects:not([hidden])').waitFor();
  if ((options.expect ?? 'on') === 'on') {
    await page.waitForFunction(() => {
      const s = window.site?.state();
      return s !== undefined && s.wrapped && s.uploads >= 1;
    });
  }
  await settle(page);
}

export async function settle(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export function state(page: Page): Promise<SiteState> {
  return page.evaluate(() => {
    if (!window.site) throw new Error('no window.site: was the page opened with ?test?');
    return window.site.state();
  });
}

/** Moves the held clock and runs the frame decision; returns whether a frame was drawn. Then settles. */
export async function step(page: Page, seconds: number): Promise<boolean> {
  const drew = await page.evaluate((s) => {
    if (!window.site) throw new Error('no window.site');
    return window.site.step(s);
  }, seconds);
  await settle(page);
  return drew;
}

export async function effects(page: Page, on: boolean): Promise<void> {
  await page.evaluate(async (value) => {
    if (!window.site) throw new Error('no window.site');
    await window.site.effects(value);
  }, on);
  await settle(page);
}

/** The scrolling element: the drawable container while wrapped, the document otherwise. */
export function scrollTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const container = document.querySelector('#fx-page');
    return container ? container.scrollTop : window.scrollY;
  });
}

/** Moves the page by script to a height, in whichever element scrolls it, so a picture can be taken there. */
export async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => {
    const container = document.querySelector('#fx-page');
    if (container) container.scrollTop = y;
    else window.scrollTo(0, y);
  }, top);
  await settle(page);
}

/** How far the page can scroll, whichever element scrolls it. */
export function scrollRange(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.querySelector('#fx-page') ?? document.documentElement;
    return el.scrollHeight - el.clientHeight;
  });
}

/** The viewport as a picture, with the effects control and its note covered, since their words differ by state. */
export function shot(page: Page): Promise<Buffer> {
  return page.screenshot({ mask: [page.locator('#effects'), page.locator('#effects-note')] });
}

/** How two pictures differ: pixels by the size of their largest channel difference (0 to 255). */
export interface Diff {
  /** Pixels that differ at all. */
  count: number;
  /** Pixels whose largest channel difference is 1 or 2 levels. */
  low: number;
  /** Pixels whose largest channel difference is more than 2 levels. */
  high: number;
  /** The largest channel difference anywhere. */
  maxDelta: number;
  width: number;
  height: number;
}

/**
 * The rest tolerance (plans/shader-brochure.md, criterion 4, agreed 2026-11-27): how far the canvas page may differ
 * from the plain page where it is not at the top of the page at ratio 2 (which stays exactly zero). Chrome 158 draws
 * the list's round bullet markers differently inside the canvas, and two loads of the same page already differ.
 * Measured on this Mac: at 2560x1600, 82 to 86 pixels, up to 19 levels, all on the bullets; at 640x400, ratio 4,
 * 371 to 795 pixels by up to 2 levels, where two loads of the same page differ by up to 497 pixels by 1 level.
 * What it is there to catch is far larger: a 0.35 s ripple moves 80,000 to 120,000 pixels, and a page 74 px out of
 * place moved 962,609.
 */
export const REST = { maxLevels: 24, maxOverTwo: 120, maxOneOrTwo: 1000 } as const;

/** Holds a diff to the rest tolerance: three figures, each named in its failure. */
export function expectRest(d: Diff): void {
  expect(d.maxDelta, 'largest channel difference, of 255').toBeLessThanOrEqual(REST.maxLevels);
  expect(d.high, 'pixels differing by more than 2 levels').toBeLessThanOrEqual(REST.maxOverTwo);
  expect(d.low, 'pixels differing by 1 or 2 levels').toBeLessThanOrEqual(REST.maxOneOrTwo);
}

/**
 * How many pixels differ between two PNGs, sorted into bands. Decoded in a page of its own with no colour
 * conversion, so no dependency is needed and nothing is read through a filter.
 */
export async function diff(page: Page, a: Buffer, b: Buffer): Promise<Diff> {
  const other = await page.context().newPage();
  try {
    return await other.evaluate(
      async ([x, y]) => {
        const decode = async (base64: string) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
            colorSpaceConversion: 'none',
            premultiplyAlpha: 'none',
          });
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
          const context = canvas.getContext('2d');
          if (!context) throw new Error('no 2d context to decode with');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const [p, q] = [await decode(x), await decode(y)];
        if (p.width !== q.width || p.height !== q.height) {
          throw new Error(`pictures differ in size: ${p.width}x${p.height} against ${q.width}x${q.height}`);
        }
        let low = 0;
        let high = 0;
        let maxDelta = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          let worst = 0;
          for (let c = 0; c < 4; c++) worst = Math.max(worst, Math.abs(p.data[i + c] - q.data[i + c]));
          if (worst > 2) high++;
          else if (worst > 0) low++;
          maxDelta = Math.max(maxDelta, worst);
        }
        return { count: low + high, low, high, maxDelta, width: p.width, height: p.height };
      },
      [a.toString('base64'), b.toString('base64')],
    );
  } finally {
    await other.close();
  }
}
