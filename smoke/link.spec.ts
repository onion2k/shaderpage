// plans/deep-link.md, criteria 3 to 8: `?effect=<id>&<setting>=<value>` opens the brochure on that effect with those
// settings, and the address follows the visitor's choices through `history.replaceState`. `?test`, time held.
import { expect, test, type Page } from '@playwright/test';
import { choose, settle, state, watchErrors } from './site';

test.use({ viewport: { width: 1280, height: 800 } });

/** Opens an address as given (it carries `?test`) and waits until the page has decided what it is. */
async function go(page: Page, address: string, expectOn = true): Promise<void> {
  await page.goto(address);
  await page.locator('#effects:not([hidden])').waitFor();
  if (expectOn) {
    await page.waitForFunction(() => {
      const s = window.site?.state();
      return s !== undefined && s.wrapped && s.uploads >= 1;
    });
  }
  await settle(page);
}

const search = (page: Page) => page.evaluate(() => location.search);
const radio = (page: Page, id: string) => page.locator(`#menu-panel input[value="${id}"]`);
const slider = (page: Page, name: string) => page.locator(`#setting-${name}`);

/** The `[fx]` lines the page writes to the console, from the moment of the call. */
function fxLines(page: Page): string[] {
  const seen: string[] = [];
  page.on('console', (m) => {
    if (m.text().startsWith('[fx]')) seen.push(m.text());
  });
  return seen;
}

test.describe('criterion 3: a link opens the effect with its settings', () => {
  test('?effect=snow&wind=1.5&flakes=3000: Snow drawn, both settings kept, the menu and the slider say so', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const lines = fxLines(page);
    await go(page, '/?test&effect=snow&wind=1.5&flakes=3000');
    const s = await state(page);
    expect(s.effect).toBe('snow');
    expect(s.settings.snow.wind).toBe(1.5);
    expect(s.settings.snow.flakes).toBe(3000);
    await expect(radio(page, 'snow')).toBeChecked();
    await expect(page.locator('#menu-button')).toHaveText('Effect: Snow');
    await expect(page.locator('.setting', { hasText: 'Wind' }).locator('output')).toHaveText('×1.5');
    await expect(slider(page, 'wind')).toHaveValue('1.5');
    expect(lines).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a value outside the range is held to it and one between steps is rounded', async ({ page }) => {
    await go(page, '/?test&effect=snow&wind=9&flakes=3049');
    const s = await state(page);
    expect(s.settings.snow.wind).toBe(2);
    expect(s.settings.snow.flakes).toBe(3000);
  });
});

test.describe('criteria 4 and 5: the address follows the visitor, and a reload keeps what it says', () => {
  test('choosing Paper writes ?effect=paper with test kept; letting go of Grain at ×2 adds grain=2; no history entry', async ({
    page,
  }) => {
    await go(page, '/?test');
    const length = await page.evaluate(() => history.length);
    expect(await search(page)).toBe('?test');
    await page.locator('#menu-button').click();
    await radio(page, 'paper').check();
    await page.waitForFunction(() => window.site?.state().effect === 'paper');
    expect(await search(page)).toBe('?test&effect=paper');

    await slider(page, 'grain').focus();
    await page.keyboard.press('End');
    expect((await state(page)).settings.paper.grain).toBe(2);
    expect(await search(page)).toBe('?test&effect=paper&grain=2');
    expect(await page.evaluate(() => history.length)).toBe(length);
  });

  test('a slider that moves but is not let go does not rewrite the address', async ({ page }) => {
    await go(page, '/?test&effect=paper');
    await page.locator('#menu-button').click();
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('#setting-grain');
      if (!input) throw new Error('no grain slider');
      input.value = '2';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect((await state(page)).settings.paper.grain).toBe(2);
    expect(await search(page)).toBe('?test&effect=paper');
    await page.evaluate(() =>
      document.querySelector('#setting-grain')?.dispatchEvent(new Event('change', { bubbles: true })),
    );
    expect(await search(page)).toBe('?test&effect=paper&grain=2');
  });

  test('Reset takes the settings out of the address, and choosing Ripples at its defaults leaves the address plain', async ({
    page,
  }) => {
    await go(page, '/?test&effect=paper&grain=2#questions');
    await page.locator('#menu-button').click();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    expect(await search(page)).toBe('?test&effect=paper');
    await radio(page, 'ripples').check();
    await page.waitForFunction(() => window.site?.state().effect === 'ripples');
    expect(await search(page)).toBe('?test');
    expect(await page.evaluate(() => location.hash)).toBe('#questions');
  });

  test('switching effect drops the old effect’s settings from the address, and a setting kept for the visit comes back with its effect', async ({
    page,
  }) => {
    await go(page, '/?test&effect=snow&wind=1.5');
    await page.locator('#menu-button').click();
    await radio(page, 'paper').check();
    await page.waitForFunction(() => window.site?.state().effect === 'paper');
    expect(await search(page)).toBe('?test&effect=paper');
    await radio(page, 'snow').check();
    await page.waitForFunction(() => window.site?.state().effect === 'snow');
    expect(await search(page)).toBe('?test&effect=snow&wind=1.5');
  });

  test('the test API’s settings and effect calls do not write the address', async ({ page }) => {
    await go(page, '/?test');
    await choose(page, 'snow');
    await page.evaluate(() => window.site?.settings('snow', { wind: 2 }));
    expect(await search(page)).toBe('?test');
  });

  test('reloading the written address opens Paper with Grain at ×2; a plain address opens Ripples at the defaults', async ({
    page,
  }) => {
    await go(page, '/?test');
    await page.locator('#menu-button').click();
    await radio(page, 'paper').check();
    await page.waitForFunction(() => window.site?.state().effect === 'paper');
    await slider(page, 'grain').focus();
    await page.keyboard.press('End');
    const written = page.url();
    await go(page, written);
    const s = await state(page);
    expect(s.effect).toBe('paper');
    expect(s.settings.paper.grain).toBe(2);
    await expect(slider(page, 'grain')).toHaveValue('2');
    await go(page, '/?test');
    const plain = await state(page);
    expect(plain.effect).toBe('ripples');
    expect(plain.settings.paper.grain).toBe(1);
  });
});

test.describe('criterion 6: reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('a link to Snow loads plain with Snow chosen in the menu; a link to Shadows loads on', async ({ page }) => {
    await go(page, '/?test&effect=snow&wind=1.5', false);
    let s = await state(page);
    expect(s.wrapped).toBe(false);
    expect(s.effect).toBe('snow');
    expect(s.settings.snow.wind).toBe(1.5);
    await expect(page.locator('#menu-button')).toHaveText('Effect: Snow');
    await expect(radio(page, 'snow')).toBeChecked();
    await expect(page.locator('#effects')).toHaveAttribute('aria-pressed', 'false');

    await go(page, '/?test&effect=shadows');
    s = await state(page);
    expect(s.wrapped).toBe(true);
    expect(s.effect).toBe('shadows');
  });
});

test.describe('criterion 7: what cannot be read is ignored, and said', () => {
  test('?effect=nope&wind=x opens Ripples at the defaults with one console line for each name ignored', async ({
    page,
  }) => {
    const lines = fxLines(page);
    await go(page, '/?test&effect=nope&wind=x');
    const s = await state(page);
    expect(s.effect).toBe('ripples');
    expect(s.settings.snow.wind).toBe(1);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('effect=nope');
    expect(lines[1]).toContain('wind');
  });

  test('an unknown setting and a value that is not a number each get a line, and the effect still opens', async ({
    page,
  }) => {
    const lines = fxLines(page);
    await go(page, '/?test&effect=snow&colour=red&wind=fast');
    const s = await state(page);
    expect(s.effect).toBe('snow');
    expect(s.settings.snow.wind).toBe(1);
    expect(lines).toHaveLength(2);
  });

  test('a setting with no effect is ignored without a line', async ({ page }) => {
    const lines = fxLines(page);
    await go(page, '/?test&wind=2');
    const s = await state(page);
    expect(s.effect).toBe('ripples');
    expect(s.settings.snow.wind).toBe(1);
    expect(lines).toEqual([]);
  });

  test('a linked effect that will not build: the core refuses its first effect, so effects are unavailable with the reason, the page stays plain and the address is not written (the plan said Ripples would be drawn: it is not)', async ({
    page,
  }) => {
    await page.goto('/?test&break=snow&effect=snow&wind=1.5');
    await expect(page.locator('#effects')).toBeDisabled();
    await expect(page.locator('#effects-note')).toContainText('snow effect failed');
    const s = await state(page);
    expect(s.wrapped).toBe(false);
    expect(await search(page)).toBe('?test&break=snow&effect=snow&wind=1.5');
  });
});

test.describe('criterion 8: the #section is kept', () => {
  test('/?effect=snow#questions opens Snow at the section, and a question still opens', async ({ page }) => {
    await go(page, '/?test&effect=snow#questions');
    expect((await state(page)).effect).toBe('snow');
    const top = await page.evaluate(() => document.getElementById('questions')?.getBoundingClientRect().top ?? NaN);
    expect(Math.abs(top)).toBeLessThanOrEqual(1);
    const first = page.locator('#questions details').first();
    await first.locator('summary').click();
    await expect(first).toHaveJSProperty('open', true);
    expect(await page.evaluate(() => location.hash)).toBe('#questions');
  });
});
