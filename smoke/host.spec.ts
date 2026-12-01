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
      readGround(): Promise<{ width: number; height: number; data: Uint8Array } | null>;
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

// plans/ground-map.md, part 3: the ground texture, read straight back from the GPU. A dark band at the top of the page and
// white below it: the texture holds the band's colour inside it and white outside, to the pixel.
test.describe('the ground texture', () => {
  test('holds a band’s colour inside the band and the base ground on the white page', async ({ page }) => {
    await open(page, '?held&first=caustics');
    await page.evaluate(() => {
      const hero = document.createElement('section');
      hero.id = 'hero';
      hero.style.cssText = 'background: #0f1a24; height: 50vh;';
      document.body.insertBefore(hero, document.querySelector('main'));
    });
    await page.waitForFunction(() => Reflect.has(window, 'site'));
    await page.evaluate(() => window.fxm.start());
    await page.evaluate(() => window.site?.step(0.5));
    await page.waitForFunction(() => window.fxm.state().uploads > 0);
    const read = await page.evaluate(async () => {
      const ground = await window.fxm.readGround();
      const hero = document.querySelector('#hero')?.getBoundingClientRect();
      const canvas = document.querySelector('canvas[data-htmlgpu-fx]') as HTMLCanvasElement;
      if (!ground || !hero) return null;
      const scale = canvas.width / canvas.clientWidth;
      const at = (x: number, y: number) => {
        const i = (Math.round(y * scale) * ground.width + Math.round(x * scale)) * 4;
        return Array.from(ground.data.subarray(i, i + 4));
      };
      const below = Math.min(canvas.clientHeight - 1, hero.bottom + 4);
      return {
        scale,
        inside: at(40, hero.top + hero.height / 2),
        justInside: at(40, hero.bottom - 1),
        justBelow: at(40, hero.bottom + 1),
        below: at(300, below),
        // The first row below the band and the last in it, to the device pixel.
        lastRow: at(5, Math.round(hero.bottom * scale) / scale - 1 / scale),
        firstRow: at(5, Math.round(hero.bottom * scale) / scale),
        height: hero.height,
        viewHeight: canvas.clientHeight,
      };
    });
    expect(read).not.toBeNull();
    const r = read as NonNullable<typeof read>;
    expect(r.height).toBeGreaterThan(100);
    expect(r.inside).toEqual([15, 26, 36, 255]);
    expect(r.justInside).toEqual([15, 26, 36, 255]);
    expect(r.lastRow).toEqual([15, 26, 36, 255]);
    expect(r.firstRow).toEqual([255, 255, 255, 255]);
    expect(r.below).toEqual([255, 255, 255, 255]);
  });
});

// plans/ground-map.md, criterion 7: snow on the core with the shape of fixtures/bands.html (a dark band, then ground, then a teal
// footer band), through the snow hook. Nothing rests on a band's edge: no flake of the 1,500 is resting in the strip 7 CSS px above
// the dark band's lower edge (inside it) or above the footer band's upper edge, away from the page's content. (A flake rests with
// its centre 2 to 4 px off a surface it stands on.) Today the bands are walls, so flakes rest along the footer's top.
test.describe('snow and a band’s edge', () => {
  test('after 30 s no flake rests along a band’s lower or upper edge', async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, '?held&first=snow');
    await page.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = `
        .tall, #end { display: none; }
        #hero { background: #0f1a24; color: #fff; height: 260px; padding: 16px; box-sizing: border-box; }
        footer { background: #00a295; color: #000; min-height: 200px; }`;
      document.head.append(style);
      const hero = document.createElement('section');
      hero.id = 'hero';
      hero.innerHTML = '<h2 style="margin:0">A dark band</h2>';
      document.body.insertBefore(hero, document.querySelector('main'));
    });
    await page.waitForFunction(() => Reflect.has(window, 'site'));
    await page.evaluate(() => window.fxm.start());
    await page.waitForFunction(() => window.fxm.state().uploads > 0);
    const edges = await page.evaluate(() => {
      const hero = document.querySelector('#hero')?.getBoundingClientRect();
      const foot = document.querySelector('footer')?.getBoundingClientRect();
      if (!hero || !foot) throw new Error('no bands');
      const x = 700;
      const width = 400;
      return {
        heroLower: { x, y: hero.bottom - 7, width, height: 7 },
        footUpper: { x, y: foot.top - 7, width, height: 7 },
        footTop: foot.top,
        view: innerHeight,
      };
    });
    expect(edges.footTop, 'the footer band’s top is in the view').toBeLessThan(edges.view - 40);
    await page.evaluate(() => window.site?.effect('snow'));
    await page.evaluate(() => window.site?.step(30));
    const read = await page.evaluate((r) => window.site?.snow(r), [edges.heroLower, edges.footUpper]);
    console.log(
      `band edges: resting in the dark band's lower strip ${read?.rects[0].resting}, above the footer's top ${read?.rects[1].resting}, of ${read?.total} flakes`,
    );
    expect(read?.total, 'flakes in the view').toBeGreaterThan(0);
    expect(read?.rects[0].resting, 'resting flakes along the dark band’s lower edge').toBe(0);
    expect(read?.rects[1].resting, 'resting flakes along the footer band’s upper edge').toBe(0);
  });

  test('white text on the dark band is content: it seeds the distance field there, as black text does on the white page', async ({
    page,
  }) => {
    await open(page, '?held&first=caustics');
    await page.evaluate(() => {
      const hero = document.createElement('section');
      hero.id = 'hero';
      hero.style.cssText = 'background: #0f1a24; color: #fff; height: 260px; padding: 16px; box-sizing: border-box;';
      hero.innerHTML = '<h2 style="margin:0; font-size: 48px">A dark band</h2>';
      document.body.insertBefore(hero, document.querySelector('main'));
    });
    await page.waitForFunction(() => Reflect.has(window, 'site'));
    await page.evaluate(() => window.fxm.start());
    await page.waitForFunction(() => window.fxm.state().uploads > 0);
    await page.evaluate(() => window.site?.step(1));
    const along = await page.evaluate(() => {
      const r = document.querySelector('#hero h2')?.getBoundingClientRect();
      if (!r) throw new Error('no heading');
      const points: [number, number][] = [];
      for (let x = r.left; x < r.left + 120; x += 2) points.push([x, r.top + r.height / 2]);
      return { points, empty: [1000, r.top + 150] as [number, number] };
    });
    const onText = await page.evaluate((p) => window.site?.halo(p, 'text'), along.points);
    const near = (onText ?? []).filter((d) => d < 1.5).length;
    expect(
      near,
      `of ${along.points.length} points along the heading's middle line, those within 1.5 px of a letter`,
    ).toBeGreaterThanOrEqual(25);
    const [clear] = (await page.evaluate((p) => window.site?.halo(p, 'text'), [along.empty])) ?? [0];
    expect(clear, 'the field over the band’s open ground').toBeGreaterThanOrEqual(40);
  });
});
