// Helpers the drop-in specs share (smoke/drop.spec.ts, and the drop-in frame gate in smoke/frames.spec.ts): open a
// fixture with one of the nine files, wait on what `window.fx.state()` says and never on a fixed time, and read the
// set-up time from the page's own DOMContentLoaded to the first frame after the effect is running.
import type { Page } from '@playwright/test';
import { settle, watchErrors } from './site';

export interface FxState {
  effect: string;
  on: boolean;
  running: boolean;
  reason: string | null;
}
declare global {
  interface Window {
    fx?: { effect: string; on(): Promise<void>; off(): Promise<void>; toggle(): Promise<void>; state(): FxState };
    __dcl?: number;
    __first?: number;
  }
}

export interface Watched {
  /** Every console message that begins `[fx]`, as `type: text`. */
  logs: string[];
  /** Console errors and page errors (not the missing favicon). */
  errors: string[];
}

/** Starts watching the console, and arms the page to time its own set-up (see `setUpMs`). Call before `goto`. */
export async function arm(page: Page): Promise<Watched> {
  const logs: string[] = [];
  page.on('console', (m) => {
    if (m.text().startsWith('[fx]')) logs.push(`${m.type()}: ${m.text()}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      window.__dcl = performance.now();
      const poll = () => {
        if (window.fx?.state().running) {
          requestAnimationFrame(() => {
            window.__first = performance.now();
          });
        } else requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
  });
  return { logs, errors: watchErrors(page) };
}

/** True once the page has decided: it is running, or it has said why it will not, or it is not wanted (reduced motion). */
export function decided(page: Page): Promise<unknown> {
  return page.waitForFunction(() => {
    const s = window.fx?.state();
    return document.readyState === 'complete' && s !== undefined && (s.running || s.reason !== null || !s.on);
  });
}

/**
 * Opens `/fixtures/<fixture>?fx=<id>` and waits until the drop-in has decided. `expect: 'running'` also waits for it to
 * be drawing, and for one more frame to be shown.
 */
export async function openFx(
  page: Page,
  fixture: string,
  id: string,
  options: { query?: string; expect?: 'running' | 'decided' } = {},
): Promise<Watched> {
  const watched = await arm(page);
  await page.goto(`/fixtures/${fixture}?fx=${id}${options.query ?? ''}`);
  if ((options.expect ?? 'running') === 'running') {
    await page.waitForFunction(() => window.fx?.state().running === true && window.__first !== undefined);
  } else await decided(page);
  await settle(page);
  return watched;
}

/** Milliseconds from DOMContentLoaded to the first frame after the effect was running. */
export function setUpMs(page: Page): Promise<number> {
  return page.evaluate(() => (window.__first ?? Number.NaN) - (window.__dcl ?? Number.NaN));
}
