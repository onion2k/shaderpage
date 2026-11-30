// Criterion 1: with script off the page shows all its content and every link, <details> and control works; and with
// script on the small form that script reveals does what it says. Run in Chrome, headless, on the dev server.
import { expect, test, type Page } from '@playwright/test';

const SECTIONS = [
  { id: 'how', heading: 'How it works', link: 'How it works' },
  { id: 'still', heading: 'Still a web page', link: 'Still a web page' },
  { id: 'questions', heading: 'Questions', link: 'Questions' },
  { id: 'hello', heading: 'Say hello', link: 'Say hello' },
];

async function noOverflow(page: Page) {
  const w = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(w.scroll).toBeLessThanOrEqual(w.client);
}

test.describe('with script off', () => {
  test.use({ javaScriptEnabled: false });

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('shows the one h1 and a heading for every section', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const s of SECTIONS) {
      await expect(page.getByRole('heading', { level: 2, name: s.heading, exact: true })).toBeVisible();
    }
  });

  test('an address that carries ?effect= and its settings is the plain page, unchanged (plans/deep-link.md, criterion 9)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?effect=snow&wind=1.5&flakes=3000');
    await expect(page.locator('#effects')).toBeHidden();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page).toHaveScreenshot('plain-1280.png', { fullPage: true, maxDiffPixels: 0, threshold: 0 });
  });

  test('hides the form, shows the sentence that stands in for it, and hides the effects control', async ({ page }) => {
    await expect(page.locator('#hello-form')).toBeHidden();
    await expect(page.locator('#hello-fallback')).toBeVisible();
    await expect(page.locator('#hello-fallback')).toContainText('small form appears here when script is on');
    await expect(page.locator('#effects')).toBeHidden();
  });

  test('every nav link moves its section to the top, or as near as the page can scroll', async ({ page }) => {
    for (const s of SECTIONS) {
      await page.getByRole('navigation').getByRole('link', { name: s.link, exact: true }).click();
      const { top, atEnd } = await page.evaluate((id) => {
        const el = document.getElementById(id);
        if (!el) throw new Error(`no #${id}`);
        const root = document.documentElement;
        return {
          top: el.getBoundingClientRect().top,
          atEnd: Math.ceil(window.scrollY + window.innerHeight) >= root.scrollHeight - 1,
        };
      }, s.id);
      if (!atEnd) expect(Math.abs(top)).toBeLessThanOrEqual(1);
      else expect(top).toBeLessThan(await page.evaluate(() => window.innerHeight));
      await expect(page.getByRole('heading', { level: 2, name: s.heading, exact: true })).toBeInViewport();
    }
  });

  test('a question opens by click and by keyboard', async ({ page }) => {
    const first = page.locator('details').first();
    const second = page.locator('details').nth(1);
    await first.locator('summary').click();
    await expect(first).toHaveJSProperty('open', true);
    await second.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(second).toHaveJSProperty('open', true);
    await page.keyboard.press('Space');
    await expect(second).toHaveJSProperty('open', false);
  });

  test('the first Tab lands on the skip link, and it goes to the main content', async ({ page }) => {
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#content$/);
  });

  test('every link and button is at least 44 by 44 CSS px, except links inside a sentence', async ({ page }) => {
    const small = await page
      .locator('nav a, header button:not([hidden], [hidden] *), summary, a.button, footer li a')
      .evaluateAll((els) =>
        els
          .map((e) => {
            const r = e.getBoundingClientRect();
            return { text: e.textContent.trim(), w: r.width, h: r.height };
          })
          .filter((r) => r.w < 44 || r.h < 44),
      );
    expect(small).toEqual([]);
  });

  test('has no animation or transition running', async ({ page }) => {
    const n = await page.evaluate(() => document.getAnimations().length);
    expect(n).toBe(0);
  });

  for (const [w, h] of [
    [320, 640],
    [390, 844],
    [1280, 800],
    [640, 400], // 1280 by 800 at 200% zoom
  ] as const) {
    test(`does not scroll sideways at ${w} by ${h}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await noOverflow(page);
    });
  }
});

test.describe('with script on', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('shows the form and hides the sentence that stood in for it', async ({ page }) => {
    await expect(page.locator('#hello-form')).toBeVisible();
    await expect(page.locator('#hello-fallback')).toBeHidden();
  });

  test('typing a name and pressing the button shows the reply', async ({ page }) => {
    await page.getByLabel('Your name').fill('  Chris ');
    await page.getByRole('button', { name: 'Say hello' }).click();
    await expect(page.getByRole('status')).toHaveText('Hello, Chris. Nothing was sent: this page has no server.');
  });

  test('pressing Enter in the field does the same, and the page does not reload', async ({ page }) => {
    await page.getByLabel('Your name').fill('Ada');
    await page.getByLabel('Your name').press('Enter');
    await expect(page.getByRole('status')).toHaveText('Hello, Ada. Nothing was sent: this page has no server.');
    await expect(page).toHaveURL(/\/$/);
  });

  test('an empty field shows its message', async ({ page }) => {
    await page.getByRole('button', { name: 'Say hello' }).click();
    await expect(page.getByRole('status')).toHaveText('Type a name first.');
  });
});
