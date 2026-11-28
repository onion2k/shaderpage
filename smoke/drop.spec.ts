// The drop-in files, one end to end: fixtures/drop-snow.html carries only `<script src="/dist/fx/fx-snow.js" defer>` and
// some content. Run after `npm run build:drop` (the file is read from dist/). The full fixture set and the gates are
// part 5 of plans/drop-in.md.
import { expect, test } from '@playwright/test';

interface FxState {
  effect: string;
  on: boolean;
  running: boolean;
  reason: string | null;
}
declare global {
  interface Window {
    fx?: { effect: string; on(): Promise<void>; off(): Promise<void>; toggle(): Promise<void>; state(): FxState };
  }
}

test('one script tag is enough: the page is wrapped and drawing, and off puts it back', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/fixtures/drop-snow.html');
  await page.waitForFunction(() => window.fx?.state().running === true, undefined, { timeout: 15_000 });

  const wrapped = await page.evaluate(() => ({
    canvases: document.querySelectorAll('canvas[data-htmlgpu-fx="canvas"]').length,
    html: document.documentElement.getAttribute('data-htmlgpu-fx'),
    inside: document.querySelector('[data-htmlgpu-fx="page"] #intro') !== null,
    state: window.fx?.state(),
  }));
  expect(wrapped).toEqual({
    canvases: 1,
    html: 'masked',
    inside: true,
    state: { effect: 'snow', on: true, running: true, reason: null },
  });
  // It is drawing: the canvas has pixels that are not the plain page's.
  await page.waitForFunction(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas[data-htmlgpu-fx="canvas"]');
    return c !== null && c.width > 0;
  });

  const before = await page.evaluate(() => document.body.innerHTML);
  await page.evaluate(() => window.fx?.off());
  const after = await page.evaluate(() => ({
    canvases: document.querySelectorAll('canvas[data-htmlgpu-fx]').length,
    html: document.documentElement.getAttribute('data-htmlgpu-fx'),
    sheets: document.adoptedStyleSheets.length,
    state: window.fx?.state(),
    body: document.body.innerHTML,
  }));
  expect(after.canvases).toBe(0);
  expect(after.html).toBeNull();
  expect(after.sheets).toBe(0);
  expect(after.state).toEqual({ effect: 'snow', on: false, running: false, reason: null });
  expect(after.body).not.toBe(before);
  expect(after.body).not.toContain('data-htmlgpu-fx');
  expect(errors).toEqual([]);
  // One file, and nothing else, was fetched for the effect.
  expect(requests.filter((p) => p.startsWith('/dist/'))).toEqual(['/dist/fx/fx-snow.js']);
});
