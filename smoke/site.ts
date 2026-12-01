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
  effect: string;
  failed: Record<string, string>;
  blocks: number;
  time: number;
  /** Each effect's settings for the visit, by effect and name. */
  settings: Record<string, Record<string, number>>;
  webs: {
    kind: 'fan' | 'bridge';
    x: number;
    y: number;
    sx: 1 | -1;
    sy: 1 | -1;
    width: number;
    height: number;
    radius: number;
    torn: boolean;
  }[];
}

/** A snow flake as read back: its centre and radius (CSS pixels), and 0 falling, 1 resting, 2 fading (resting and going). */
export interface Flake {
  x: number;
  y: number;
  r: number;
  mode: number;
  timer: number;
  /** A falling flake's velocity, CSS px a second. */
  vx: number;
  vy: number;
}

/** What the page's `window.site` offers, as the specs call it. */
interface SiteApi {
  state(): SiteState;
  step(seconds: number): boolean;
  effects(on: boolean): Promise<void>;
  effect(id: string): Promise<void>;
  settings(effect: string, values: Record<string, number>): Record<string, number>;
  blocks(): { kind: string; x: number; y: number; width: number; height: number }[];
  light(
    x?: number,
    y?: number,
  ): { held: boolean; tubes: { x1: number; y1: number; x2: number; y2: number; level: number; cool: number }[] };
  halo(points: [number, number][], which?: 'all' | 'text'): Promise<number[] | null>;
  gust(x?: number, y?: number): void;
  wind(strength?: number): void;
  snow(rects: { x: number; y: number; width: number; height: number }[]): Promise<{
    total: number;
    rects: { resting: number; falling: number }[];
    flakes: Flake[];
  } | null>;
  pour(x?: number, y?: number): void;
  water(rects: { x: number; y: number; width: number; height: number }[]): Promise<{
    total: number;
    live: number;
    waiting: number;
    inSolid: number;
    rects: { count: number; slow: number }[];
  } | null>;
  smoke(box: { x: number; y: number; width: number; height: number }): Promise<{
    sum: number;
    max: number;
    cells: number;
    mean: number;
  } | null>;
  /** A stepped pointer path (plans/dissolve-ink-garden.md): view CSS px, `down` where a button is held. */
  sweep(points: { x: number; y: number; down?: boolean }[], seconds?: number): void;
  leave(): void;
  grains(): Promise<{
    content: number;
    home: number;
    loose: number;
    resting: number;
    returning: number;
    most: number;
    inSolid: number;
    supported: number;
    away: number;
  } | null>;
  scatter(on: boolean): void;
  ink(box: { x: number; y: number; width: number; height: number }): Promise<{
    sum: number;
    max: number;
    cells: number;
    mean: number;
    inSolid: number;
    wet: number;
  } | null>;
  garden(rects: { x: number; y: number; width: number; height: number }[]): Promise<{
    cols: number;
    rows: number;
    rects: { max: number; mean: number }[];
  } | null>;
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

/** Chooses an effect as the menu does, waits until it is the one drawn, then settles. */
/** Sets some of an effect's settings through the function the sliders call (the effect need not be the one drawn). Returns the effect's values as kept. */
export function setSettings(
  page: Page,
  effect: string,
  values: Record<string, number>,
): Promise<Record<string, number>> {
  return page.evaluate(
    ([id, v]) => {
      if (!window.site) throw new Error('no window.site');
      return window.site.settings(id, v);
    },
    [effect, values] as const,
  );
}

export async function choose(page: Page, id: string): Promise<void> {
  await page.evaluate(async (value) => {
    if (!window.site) throw new Error('no window.site');
    await window.site.effect(value);
  }, id);
  await settle(page);
}

/** The scrolling element: the drawable container while wrapped, the document otherwise. */
export function scrollTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const container = document.querySelector('[data-htmlgpu-fx="page"]');
    return container ? container.scrollTop : window.scrollY;
  });
}

/** Moves the page by script to a height, in whichever element scrolls it, so a picture can be taken there. */
export async function scrollTo(page: Page, top: number): Promise<void> {
  await page.evaluate((y) => {
    const container = document.querySelector('[data-htmlgpu-fx="page"]');
    if (container) container.scrollTop = y;
    else window.scrollTo(0, y);
  }, top);
  await settle(page);
}

/** How far the page can scroll, whichever element scrolls it. */
export function scrollRange(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.querySelector('[data-htmlgpu-fx="page"]') ?? document.documentElement;
    return el.scrollHeight - el.clientHeight;
  });
}

/** The viewport as a picture, with the effects control, its note and the menu button covered, since their words differ by state. */
export function shot(page: Page): Promise<Buffer> {
  return page.screenshot({
    mask: [page.locator('#effects'), page.locator('#effects-note'), page.locator('#menu-button')],
  });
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

/** A page of its own that decodes PNGs with no colour conversion, runs `body` over their pixels, and goes away. */
async function overPixels<T, A>(
  page: Page,
  pictures: Buffer[],
  args: A,
  body: (images: { width: number; height: number; data: Uint8ClampedArray }[], args: A) => T,
): Promise<T> {
  const other = await page.context().newPage();
  try {
    return await other.evaluate(
      async ([encoded, source, a]: [string[], string, unknown]) => {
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
        const images = await Promise.all(encoded.map(decode));
        // eslint-disable-next-line @typescript-eslint/no-implied-eval
        const run = new Function('images', 'args', `return (${source})(images, args)`) as (i: unknown, a: unknown) => T;
        return run(images, a);
      },
      [pictures.map((p) => p.toString('base64')), body.toString(), args] as [string[], string, unknown],
    );
  } finally {
    await other.close();
  }
}

export interface CssRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Pixels that differ by more than `tolerance` levels between two pictures inside each rectangle (CSS pixels, taken in by `inset`). */
export function regionDiff(
  page: Page,
  a: Buffer,
  b: Buffer,
  rects: CssRect[],
  inset: number,
  scale: number,
  tolerance = 0,
) {
  return overPixels(page, [a, b], { rects, inset, scale, tolerance }, ([p, q], { rects, inset, scale, tolerance }) => {
    let pixels = 0;
    let differing = 0;
    let worst = 0;
    for (const r of rects) {
      const x0 = Math.round((r.x + inset) * scale);
      const x1 = Math.round((r.x + r.width - inset) * scale);
      const y0 = Math.max(0, Math.round((r.y + inset) * scale));
      const y1 = Math.min(p.height, Math.round((r.y + r.height - inset) * scale));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * p.width + x) * 4;
          let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(p.data[i + c] - q.data[i + c]));
          pixels++;
          if (d > tolerance) differing++;
          worst = Math.max(worst, d);
        }
      }
    }
    return { pixels, differing, worst };
  });
}

/**
 * Criterion 6, as drawn: in each rectangle, the pixels the plain picture draws as ground that lie within `reach` CSS
 * pixels of solid ones (colour far from the ground's, as the shader's mask counts it) must be drawn in the lit picture
 * with a luminance of at most `cap`. Says how many were checked and how many were over.
 */
export function capReport(
  page: Page,
  plain: Buffer,
  lit: Buffer,
  args: {
    rects: CssRect[];
    scale: number;
    ground: [number, number, number];
    cap: number;
    reach: number;
    /** Pale slabs (cards, the button, a form's fields): not content that seeds the near-content cap, as in the shader. */
    slabs?: CssRect[];
    /** `cap` is a floor, as on a light ground: a pixel is over where its luminance is below it. */
    floor?: boolean;
  },
) {
  return overPixels(page, [plain, lit], args, ([p, q], { rects, scale, ground, cap, reach, slabs, floor }) => {
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const lum = (d: Uint8ClampedArray, i: number) =>
      0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    const n = p.width * p.height;
    const solid = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      const i = k * 4;
      const far = Math.hypot(p.data[i] - ground[0], p.data[i + 1] - ground[1], p.data[i + 2] - ground[2]) / 255;
      solid[k] = far >= 0.3 ? 1 : 0;
    }
    // A slab does not seed the cap (what is held beside it is its own edge, checked apart); its box is taken 2 CSS px
    // wider, as the shader takes it, so that its anti-aliased edge seeds nothing either.
    for (const s of slabs ?? []) {
      const x0 = Math.max(0, Math.floor((s.x - 2) * scale));
      const x1 = Math.min(p.width, Math.ceil((s.x + s.width + 2) * scale));
      const y0 = Math.max(0, Math.floor((s.y - 2) * scale));
      const y1 = Math.min(p.height, Math.ceil((s.y + s.height + 2) * scale));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) solid[y * p.width + x] = 0;
    }
    // Square dilation by `reach`, as two passes.
    const r = Math.round(reach * scale);
    const across = new Uint8Array(n);
    for (let y = 0; y < p.height; y++) {
      let last = -1e9;
      const row = y * p.width;
      const hit = new Int32Array(p.width).fill(-1e9);
      for (let x = 0; x < p.width; x++) {
        if (solid[row + x]) last = x;
        hit[x] = last;
      }
      let next = 1e9;
      for (let x = p.width - 1; x >= 0; x--) {
        if (solid[row + x]) next = x;
        if (x - hit[x] <= r || next - x <= r) across[row + x] = 1;
      }
    }
    const near = new Uint8Array(n);
    for (let x = 0; x < p.width; x++) {
      let last = -1e9;
      const hit = new Int32Array(p.height);
      for (let y = 0; y < p.height; y++) {
        if (across[y * p.width + x]) last = y;
        hit[y] = last;
      }
      let next = 1e9;
      for (let y = p.height - 1; y >= 0; y--) {
        if (across[y * p.width + x]) next = y;
        if (y - hit[y] <= r || next - y <= r) near[y * p.width + x] = 1;
      }
    }
    let checked = 0;
    let over = 0;
    const where: [number, number][] = [];
    let worst = floor ? 1 : 0;
    for (const rect of rects) {
      const x0 = Math.max(0, Math.round(rect.x * scale));
      const x1 = Math.min(p.width, Math.round((rect.x + rect.width) * scale));
      const y0 = Math.max(0, Math.round(rect.y * scale));
      const y1 = Math.min(p.height, Math.round((rect.y + rect.height) * scale));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const k = y * p.width + x;
          const i = k * 4;
          const isGround =
            Math.abs(p.data[i] - ground[0]) <= 1 &&
            Math.abs(p.data[i + 1] - ground[1]) <= 1 &&
            Math.abs(p.data[i + 2] - ground[2]) <= 1;
          if (!isGround || !near[k]) continue;
          checked++;
          const l = lum(q.data, i);
          if (floor ? l < cap : l > cap) {
            over++;
            if (where.length < 3) where.push([x / scale, y / scale]);
          }
          worst = floor ? Math.min(worst, l) : Math.max(worst, l);
        }
      }
    }
    return { checked, over, worst, where };
  });
}

/**
 * What a lit picture did to the ground the plain picture draws inside each rectangle (plans/ground-map.md): of the pixels the
 * plain picture draws as `ground` (within 1 level), how many there are, how many the lit picture changes by more than 2
 * levels, the largest change up and down (in levels, by the channel that moved most, signed), and the lit picture's mean
 * luminance over them. A region painted the wrong ground reads as nearly every pixel changed and a mean luminance far from
 * the plain ground's.
 */
export function groundChange(
  page: Page,
  plain: Buffer,
  lit: Buffer,
  args: { rects: CssRect[]; scale: number; ground: [number, number, number] },
) {
  return overPixels(page, [plain, lit], args, ([p, q], { rects, scale, ground }) => {
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    let count = 0;
    let changed = 0;
    let up = 0;
    let down = 0;
    let lum = 0;
    for (const r of rects) {
      const x0 = Math.max(0, Math.round(r.x * scale));
      const x1 = Math.min(p.width, Math.round((r.x + r.width) * scale));
      const y0 = Math.max(0, Math.round(r.y * scale));
      const y1 = Math.min(p.height, Math.round((r.y + r.height) * scale));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * p.width + x) * 4;
          if (
            Math.abs(p.data[i] - ground[0]) > 1 ||
            Math.abs(p.data[i + 1] - ground[1]) > 1 ||
            Math.abs(p.data[i + 2] - ground[2]) > 1
          )
            continue;
          count++;
          let best = 0;
          for (let c = 0; c < 3; c++) {
            const d = q.data[i + c] - p.data[i + c];
            if (Math.abs(d) > Math.abs(best)) best = d;
          }
          if (Math.abs(best) > 2) changed++;
          up = Math.max(up, best);
          down = Math.min(down, best);
          lum += 0.2126 * lin(q.data[i]) + 0.7152 * lin(q.data[i + 1]) + 0.0722 * lin(q.data[i + 2]);
        }
      }
    }
    return { count, changed, up, down, meanLuminance: count === 0 ? 0 : lum / count };
  });
}

/** The mean of the three channels over a square patch of a picture, each point in CSS pixels, `half` either side. */
export function patchMeans(page: Page, picture: Buffer, points: [number, number][], half: number, scale: number) {
  return overPixels(page, [picture], { points, half, scale }, ([p], { points, half, scale }) =>
    points.map(([x, y]) => {
      let sum = 0;
      let count = 0;
      for (let py = Math.round((y - half) * scale); py <= Math.round((y + half) * scale); py++) {
        for (let px = Math.round((x - half) * scale); px <= Math.round((x + half) * scale); px++) {
          const i = (py * p.width + px) * 4;
          sum += p.data[i] + p.data[i + 1] + p.data[i + 2];
          count += 3;
        }
      }
      return sum / count;
    }),
  );
}

/**
 * The share of pixels in a rectangle (CSS pixels) whose three channels average above `threshold`: how much of a band
 * of ground is lit by snow, read from the picture as the plan says.
 */
export function brightShare(page: Page, picture: Buffer, rect: CssRect, scale: number, threshold: number) {
  return overPixels(page, [picture], { rect, scale, threshold }, ([p], { rect, scale, threshold }) => {
    const x0 = Math.round(rect.x * scale);
    const x1 = Math.round((rect.x + rect.width) * scale);
    const y0 = Math.max(0, Math.round(rect.y * scale));
    const y1 = Math.min(p.height, Math.round((rect.y + rect.height) * scale));
    let bright = 0;
    let all = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * p.width + x) * 4;
        all++;
        if ((p.data[i] + p.data[i + 1] + p.data[i + 2]) / 3 > threshold) bright++;
      }
    }
    return all === 0 ? 0 : bright / all;
  });
}

/**
 * The slab-edge check: the ground within `reach` CSS px outside each slab (a card, the hero button, a form's field or
 * button), as the plain page draws it, must be drawn in the lit picture with a luminance of at most `cap`, the brightest
 * that keeps the dimmest slab colour at 3:1. Says how many pixels were checked and how many were over.
 */
export function slabEdgeReport(
  page: Page,
  plain: Buffer,
  lit: Buffer,
  args: {
    slabs: CssRect[];
    scale: number;
    ground: [number, number, number];
    cap: number;
    reach: number;
    /** `cap` is a floor, as on a light ground. */
    floor?: boolean;
  },
) {
  return overPixels(page, [plain, lit], args, ([p, q], { slabs, scale, ground, cap, reach, floor }) => {
    const lin = (c: number) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    const lum = (d: Uint8ClampedArray, i: number) =>
      0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    let checked = 0;
    let over = 0;
    let worst = floor ? 1 : 0;
    for (const s of slabs) {
      const x0 = Math.max(0, Math.floor((s.x - reach) * scale));
      const x1 = Math.min(p.width, Math.ceil((s.x + s.width + reach) * scale));
      const y0 = Math.max(0, Math.floor((s.y - reach) * scale));
      const y1 = Math.min(p.height, Math.ceil((s.y + s.height + reach) * scale));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const cx = (x + 0.5) / scale;
          const cy = (y + 0.5) / scale;
          // Outside the slab itself, and within `reach` of it as the crow flies: the ring.
          const dx = Math.max(s.x - cx, 0, cx - (s.x + s.width));
          const dy = Math.max(s.y - cy, 0, cy - (s.y + s.height));
          if ((dx === 0 && dy === 0) || Math.hypot(dx, dy) > reach) continue;
          const i = (y * p.width + x) * 4;
          const isGround =
            Math.abs(p.data[i] - ground[0]) <= 1 &&
            Math.abs(p.data[i + 1] - ground[1]) <= 1 &&
            Math.abs(p.data[i + 2] - ground[2]) <= 1;
          if (!isGround) continue;
          checked++;
          const l = lum(q.data, i);
          if (floor ? l < cap : l > cap) over++;
          worst = floor ? Math.min(worst, l) : Math.max(worst, l);
        }
      }
    }
    return { checked, over, worst };
  });
}

/**
 * Text on the ground, drawn as the plain page draws it. A pixel counts as text where the plain picture holds exactly one
 * of the page's text colours (a fully painted glyph pixel) outside every slab rectangle (CSS pixels): how many there
 * are, how many the lit picture draws differently by more than `tolerance` levels, and the first few places.
 */
export function textOnGround(
  page: Page,
  plain: Buffer,
  lit: Buffer,
  colours: [number, number, number][],
  slabs: CssRect[],
  scale: number,
  tolerance = 0,
) {
  return overPixels(
    page,
    [plain, lit],
    { colours, slabs, scale, tolerance },
    ([p, q], { colours, slabs, scale, tolerance }) => {
      const covered = new Uint8Array(p.width * p.height);
      for (const r of slabs) {
        const x1 = Math.min(p.width, Math.ceil((r.x + r.width) * scale));
        const y1 = Math.min(p.height, Math.ceil((r.y + r.height) * scale));
        for (let y = Math.max(0, Math.floor(r.y * scale)); y < y1; y++) {
          for (let x = Math.max(0, Math.floor(r.x * scale)); x < x1; x++) covered[y * p.width + x] = 1;
        }
      }
      let text = 0;
      let differing = 0;
      const where: [number, number][] = [];
      for (let y = 0; y < p.height; y++) {
        for (let x = 0; x < p.width; x++) {
          if (covered[y * p.width + x]) continue;
          const i = (y * p.width + x) * 4;
          if (!colours.some((c) => c[0] === p.data[i] && c[1] === p.data[i + 1] && c[2] === p.data[i + 2])) continue;
          text++;
          let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(p.data[i + c] - q.data[i + c]));
          if (d > tolerance) {
            differing++;
            if (where.length < 5) where.push([x / scale, y / scale]);
          }
        }
      }
      return { text, differing, where };
    },
  );
}

/**
 * Whether a resting flake lies on content, read from the plain picture: for each flake, the page's content pixels (colour
 * as far from the ground's as the shader's mask counts it, 0.3 in unit RGB) within `r - inset` CSS px of its centre. Says
 * how many flakes there were, how many had any such pixel, and how deep (CSS px, into the flake's radius) the worst went.
 */
export function flakeOverlap(
  page: Page,
  plain: Buffer,
  flakes: { x: number; y: number; r: number }[],
  ground: [number, number, number],
  scale: number,
  inset: number,
) {
  return overPixels(page, [plain], { flakes, ground, scale, inset }, ([p], { flakes, ground, scale, inset }) => {
    let overlapping = 0;
    let worst = 0;
    const where: { x: number; y: number; depth: number }[] = [];
    for (const f of flakes) {
      const reach = f.r - inset;
      const x0 = Math.max(0, Math.floor((f.x - f.r) * scale));
      const x1 = Math.min(p.width - 1, Math.ceil((f.x + f.r) * scale));
      const y0 = Math.max(0, Math.floor((f.y - f.r) * scale));
      const y1 = Math.min(p.height - 1, Math.ceil((f.y + f.r) * scale));
      let deepest = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = Math.hypot((x + 0.5) / scale - f.x, (y + 0.5) / scale - f.y);
          if (d >= reach) continue;
          const i = (y * p.width + x) * 4;
          const far = Math.hypot(p.data[i] - ground[0], p.data[i + 1] - ground[1], p.data[i + 2] - ground[2]) / 255;
          if (far >= 0.3) deepest = Math.max(deepest, f.r - d);
        }
      }
      if (deepest > 0) {
        overlapping++;
        worst = Math.max(worst, deepest);
        if (where.length < 5) where.push({ x: f.x, y: f.y, depth: deepest });
      }
    }
    return { flakes: flakes.length, overlapping, worst, where };
  });
}

/**
 * For each flake (centre and radius in CSS px), the brightest pixel inside its disc (to nine tenths of the radius) in a
 * picture, as the sum of its three channels: a flake drawn in the plain snow colour or less is at most the colour's sum,
 * and a glint on it is above.
 */
export function brightestIn(
  page: Page,
  picture: Buffer,
  flakes: { x: number; y: number; r: number }[],
  scale: number,
): Promise<number[]> {
  return overPixels(page, [picture], { flakes, scale }, ([p], { flakes, scale }) =>
    flakes.map((f) => {
      let best = 0;
      const reach = f.r * 0.9;
      for (let y = Math.floor((f.y - reach) * scale); y <= Math.ceil((f.y + reach) * scale); y++) {
        for (let x = Math.floor((f.x - reach) * scale); x <= Math.ceil((f.x + reach) * scale); x++) {
          if (x < 0 || y < 0 || x >= p.width || y >= p.height) continue;
          if (Math.hypot((x + 0.5) / scale - f.x, (y + 0.5) / scale - f.y) > reach) continue;
          const i = (y * p.width + x) * 4;
          best = Math.max(best, p.data[i] + p.data[i + 1] + p.data[i + 2]);
        }
      }
      return best;
    }),
  );
}

/**
 * The shape of one flake as drawn, read from the lit picture round its centre: where it is bright (past half way from the
 * ground's mean to the snow's), its width and height in CSS px, how many pixels along its middle row and column are part
 * way (between a tenth and nine tenths of the way) on each side, and how bright its middle is as a share of the way. The
 * plain picture says whether the crop holds no content at all: `clean` is false if any pixel within `r + 6` of the centre
 * is not the ground's.
 */
export function flakeShape(
  page: Page,
  plain: Buffer,
  lit: Buffer,
  flake: { x: number; y: number; r: number },
  ground: [number, number, number],
  snow: [number, number, number],
  scale: number,
) {
  return overPixels(page, [plain, lit], { flake, ground, snow, scale }, ([p, q], { flake, ground, snow, scale }) => {
    const mean = (d: Uint8ClampedArray, i: number) => (d[i] + d[i + 1] + d[i + 2]) / 3;
    const g = (ground[0] + ground[1] + ground[2]) / 3;
    const s = (snow[0] + snow[1] + snow[2]) / 3;
    const share = (x: number, y: number) => (mean(q.data, (y * q.width + x) * 4) - g) / (s - g);
    const reach = Math.ceil((flake.r + 6) * scale);
    const cx = Math.round(flake.x * scale);
    const cy = Math.round(flake.y * scale);
    let clean = true;
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (x < 0 || y < 0 || x >= p.width || y >= p.height) {
          clean = false;
          continue;
        }
        const i = (y * p.width + x) * 4;
        if (Math.hypot(x + 0.5 - flake.x * scale, y + 0.5 - flake.y * scale) > reach) continue;
        const off = Math.max(
          Math.abs(p.data[i] - ground[0]),
          Math.abs(p.data[i + 1] - ground[1]),
          Math.abs(p.data[i + 2] - ground[2]),
        );
        if (off > 3) clean = false;
      }
    }
    // The bright pixels, and the box round them.
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    let bright = 0;
    for (let y = cy - reach; y <= cy + reach; y++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        if (x < 0 || y < 0 || x >= q.width || y >= q.height) continue;
        // The same circle that `clean` was read in: the square's corners reach past it, onto content it never looked at.
        if (Math.hypot(x + 0.5 - flake.x * scale, y + 0.5 - flake.y * scale) > reach) continue;
        if (share(x, y) >= 0.5) {
          bright++;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
    }
    const width = (x1 - x0 + 1) / scale;
    const height = (y1 - y0 + 1) / scale;
    // Pixels along the middle row and column that are part way: the soft edge.
    const part = (v: number) => v > 0.1 && v < 0.9;
    let rowPart = 0;
    let columnPart = 0;
    for (let x = cx - reach; x <= cx + reach; x++) if (part(share(x, cy))) rowPart++;
    for (let y = cy - reach; y <= cy + reach; y++) if (part(share(cx, y))) columnPart++;
    // The brightest the flake is in its middle three by three.
    let centre = 0;
    for (let y = cy - 1; y <= cy + 1; y++)
      for (let x = cx - 1; x <= cx + 1; x++) centre = Math.max(centre, share(x, y));
    return { clean, bright, width, height, rowPart, columnPart, centre, scale };
  });
}

/** Each piece of the browser the effects need, taken away in turn by an init script (`page.addInitScript`). */
export const REMOVALS: {
  piece: 'drawableCanvas' | 'updateElementGeometry' | 'gpu' | 'queueDraw';
  script: () => void;
}[] = [
  {
    piece: 'drawableCanvas',
    script: () => {
      delete (HTMLCanvasElement.prototype as { content?: string }).content;
    },
  },
  {
    piece: 'updateElementGeometry',
    script: () => {
      delete (HTMLCanvasElement.prototype as { updateElementGeometry?: unknown }).updateElementGeometry;
    },
  },
  {
    piece: 'gpu',
    script: () => {
      delete (Navigator.prototype as { gpu?: unknown }).gpu;
    },
  },
  {
    piece: 'queueDraw',
    script: () => {
      delete (GPUQueue.prototype as { drawElementImageToTexture?: unknown }).drawElementImageToTexture;
    },
  },
];
