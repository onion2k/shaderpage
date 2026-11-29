// The core on a page that is not the brochure (fixtures/minimal.html, which imports `mount` and the generic readers
// directly): the default root, which is `body`'s own children, and a ground that cannot be drawn flat. Part 5 of
// plans/drop-in.md replaces the page with the drop-in files and the real fixtures; these hold part 2 until then.
import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    fxm: {
      start(): Promise<void>;
      request(on: boolean): Promise<void>;
      choose(id: string): Promise<void>;
      state(): {
        wrapped: boolean;
        reason: string | null;
        effect: string;
        failed: Record<string, string>;
        blocks: number;
        uploads: number;
      };
    };
    fxBefore: Node[];
    ranInline: number;
  }
}

async function open(page: Page, query = ''): Promise<string[]> {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
  await page.goto(`/fixtures/minimal.html${query}`);
  await page.waitForFunction(() => Reflect.has(window, 'fxm'));
  return logs;
}

test.describe('the default root', () => {
  test('wrapping and unwrapping puts back the same nodes in the same order, with scroll and focus', async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      window.scrollTo(0, 300);
      document.querySelector<HTMLInputElement>('#name')?.focus();
    });
    await page.evaluate(() => window.fxm.start());
    expect(await page.evaluate(() => window.fxm.state().wrapped)).toBe(true);

    const inside = await page.evaluate(() => {
      const root = document.querySelector('[data-htmlgpu-fx="root"]');
      const scripts = Array.from(document.body.children).filter((e) => e.localName === 'script');
      return {
        canvasInBody: document.body.querySelector(':scope > canvas[data-htmlgpu-fx="canvas"]') !== null,
        rootInPage: root?.closest('[data-htmlgpu-fx="page"]') !== null,
        h1: root?.querySelector('h1') !== null,
        scriptsStayed: scripts.length,
        scrolled: document.querySelector('[data-htmlgpu-fx="page"]')?.scrollTop,
        focused: document.activeElement?.id,
        ran: window.ranInline,
      };
    });
    expect(inside).toEqual({
      canvasInBody: true,
      rootInPage: true,
      h1: true,
      scriptsStayed: 2,
      scrolled: 300,
      focused: 'name',
      ran: 1,
    });

    // Scrolled inside the page, then put back.
    await page.evaluate(() => {
      const container = document.querySelector('[data-htmlgpu-fx="page"]');
      if (container) container.scrollTop = 450;
    });
    await page.evaluate(() => window.fxm.request(false));
    const after = await page.evaluate(() => {
      const now = Array.from(document.body.childNodes);
      return {
        wrapped: window.fxm.state().wrapped,
        same: now.length === window.fxBefore.length && now.every((n, i) => n === window.fxBefore[i]),
        marks: document.querySelectorAll('[data-htmlgpu-fx]').length,
        scroll: window.scrollY,
        focused: document.activeElement?.id,
        ran: window.ranInline,
      };
    });
    expect(after).toEqual({ wrapped: false, same: true, marks: 0, scroll: 450, focused: 'name', ran: 1 });
  });

  test('five turns on and off leave the same nodes, one canvas at most, and no style behind', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.fxm.start());
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => window.fxm.request(false));
      await page.evaluate(() => window.fxm.request(true));
    }
    expect(await page.locator('canvas').count()).toBe(1);
    await page.evaluate(() => window.fxm.request(false));
    const left = await page.evaluate(() => {
      const now = Array.from(document.body.childNodes);
      return {
        same: now.length === window.fxBefore.length && now.every((n, i) => n === window.fxBefore[i]),
        marks: document.querySelectorAll('[data-htmlgpu-fx]').length,
      };
    });
    expect(left).toEqual({ same: true, marks: 0 });
  });
});

test.describe('a gradient ground', () => {
  test('Ripples starts, a masked effect is refused with one line saying why', async ({ page }) => {
    const logs = await open(page, '?gradient');
    await page.evaluate(() => window.fxm.start());
    expect(await page.evaluate(() => window.fxm.state().wrapped)).toBe(true);
    await page.evaluate(() => window.fxm.choose('godrays'));
    const s = await page.evaluate(() => window.fxm.state());
    expect(s.effect).toBe('ripples');
    expect(s.failed.godrays).toMatch(/image or gradient/);
    expect(
      logs.filter((l) => /needs a plain background colour; this page has a gradient or image behind it\.$/.test(l)),
    ).toHaveLength(1);
    // The container carries the read ground, not the gradient and not the stylesheet's.
    const ground = await page.evaluate(
      () => getComputedStyle(document.querySelector('[data-htmlgpu-fx="page"]') as Element).backgroundColor,
    );
    expect(ground).toBe('rgb(255, 255, 255)');
  });

  test('a masked first effect does not start: the page is left as it was, and the reason is given', async ({
    page,
  }) => {
    const logs = await open(page, '?gradient&first=godrays');
    await page.evaluate(() => window.fxm.start());
    const s = await page.evaluate(() => window.fxm.state());
    expect(s.wrapped).toBe(false);
    expect(s.reason).toMatch(/image or gradient/);
    expect(await page.locator('canvas').count()).toBe(0);
    expect(await page.locator('[data-htmlgpu-fx]').count()).toBe(0);
    expect(
      logs.filter((l) => /needs a plain background colour; this page has a gradient or image behind it\.$/.test(l)),
    ).toHaveLength(1);
  });

  test('without a gradient the masked effect starts', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.fxm.start());
    await page.evaluate(() => window.fxm.choose('godrays'));
    const s = await page.evaluate(() => window.fxm.state());
    expect(s.effect).toBe('godrays');
    expect(s.failed).toEqual({});
  });
});

test.describe('a page that changes', () => {
  test('a card added to the root is measured, and the page is then still: no loop', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.fxm.start());
    // The canvas's first size is reported a frame or two after it is wrapped, and measures then: wait for it.
    await page.evaluate(
      () =>
        new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        ),
    );
    const before = await page.evaluate(() => window.fxm.state().blocks);
    await page.evaluate(() => {
      const card = document.createElement('div');
      card.className = 'card';
      card.textContent = 'Added';
      document.querySelector('main')?.prepend(card);
    });
    await page.waitForFunction((n) => window.fxm.state().blocks > n, before);
    // Ripples draws only when something moves: once the change is taken, the uploads stop.
    const frames = () =>
      page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await frames();
    const at = await page.evaluate(() => window.fxm.state().uploads);
    for (let i = 0; i < 10; i++) await frames();
    expect(await page.evaluate(() => window.fxm.state().uploads)).toBe(at);
  });

  test('nothing is measured again once effects are off', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.fxm.start());
    await page.evaluate(() => window.fxm.request(false));
    const blocks = await page.evaluate(() => window.fxm.state().blocks);
    expect(blocks).toBe(0);
  });
});

test.describe('a strict content security policy', () => {
  // The wrap's style is a constructed stylesheet (adoptedStyleSheets), which `style-src 'self'` does not block, and
  // not an inline <style>, which it does. The fixture's own inline <style> is blocked too, so the page is unstyled by
  // the host's own rules; the wrap's layout is what is held.
  test('the wrap is still laid out, and unwrapping takes its stylesheet away', async ({ page }) => {
    await page.route('**/fixtures/minimal.html*', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: { ...response.headers(), 'content-security-policy': "style-src 'self'" },
      });
    });
    await open(page);
    await page.evaluate(() => window.fxm.start());
    expect(await page.evaluate(() => window.fxm.state().wrapped)).toBe(true);
    const wrapped = await page.evaluate(() => {
      const canvas = document.querySelector('canvas[data-htmlgpu-fx="canvas"]');
      const container = document.querySelector('[data-htmlgpu-fx="page"]');
      const canvasStyle = canvas ? getComputedStyle(canvas) : undefined;
      const containerStyle = container ? getComputedStyle(container) : undefined;
      return {
        canvasPosition: canvasStyle?.position,
        canvasWidth: canvasStyle?.width,
        containerOverflow: containerStyle?.overflowY,
        bodyOverflow: getComputedStyle(document.body).overflowY,
        sheets: document.adoptedStyleSheets.length,
        styleElements: document.querySelectorAll('style[data-htmlgpu-fx]').length,
        inner: `${innerWidth}px`,
      };
    });
    expect(wrapped).toEqual({
      canvasPosition: 'fixed',
      canvasWidth: wrapped.inner,
      containerOverflow: 'auto',
      bodyOverflow: 'hidden',
      sheets: 1,
      styleElements: 0,
      inner: wrapped.inner,
    });
    await page.evaluate(() => window.fxm.request(false));
    expect(
      await page.evaluate(() => ({
        sheets: document.adoptedStyleSheets.length,
        canvases: document.querySelectorAll('canvas[data-htmlgpu-fx]').length,
      })),
    ).toEqual({ sheets: 0, canvases: 0 });
  });
});
