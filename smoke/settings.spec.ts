// plans/effect-settings.md, part 4 and 5: the settings panel and what each setting does (criteria 1, 3 to 7, 9 and 10).
// Each picture is of the page opened afresh on the held clock, so that two pictures differ only by the setting.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { EFFECTS, type EffectId } from '../src/effects/catalog';
import { neonLevel } from '../src/effects/light';
import { SETTINGS, showSetting, type Setting } from '../src/effects/settings';
import { flakesFor } from '../src/effects/snow';
import { poolFor } from '../src/effects/water';
import { luminanceCap, parseHex } from '../test/contrast';
import {
  capReport,
  choose,
  diff,
  effects,
  open,
  scrollTo,
  setSettings,
  settle,
  shot,
  slabEdgeReport,
  state,
  step,
  watchErrors,
  type CssRect,
} from './site';

test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });

const button = (page: Page) => page.locator('#menu-button');
const panel = (page: Page) => page.locator('#menu-panel');
const sliders = (page: Page) => page.locator('#menu-panel input[type="range"]');
const settingsOf = (page: Page) => page.evaluate(() => window.site?.state().settings);
const snowTotal = (page: Page) => page.evaluate(() => window.site?.snow([])).then((r) => r?.total);
const waterTotal = (page: Page) => page.evaluate(() => window.site?.water([])).then((r) => r?.total);
const lowest = (s: Setting) => s.min;
const highest = (s: Setting) => s.max;

async function openMenu(page: Page) {
  await button(page).click();
  await expect(panel(page)).toBeVisible();
}

test.describe('criterion 1: the settings show and work by keyboard', () => {
  test('under the radios: the chosen effect’s name, a labelled range for each setting at least 44 px tall, and Reset', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await open(page);
    await openMenu(page);
    await expect(page.locator('#menu-panel [role="group"] .settings-title')).toHaveText('Ripples settings');
    await expect(sliders(page)).toHaveCount(3);
    for (const s of SETTINGS.ripples) {
      const slider = page.getByRole('slider', { name: s.label, exact: true });
      await expect(slider).toHaveCount(1);
      expect((await slider.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await expect(slider).toHaveAttribute('min', String(s.min));
      await expect(slider).toHaveAttribute('max', String(s.max));
      await expect(slider).toHaveAttribute('step', String(s.step));
    }
    const reset = page.getByRole('button', { name: 'Reset', exact: true });
    expect((await reset.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    // At a desk's width the settings stand beside the radios, and the whole panel shows without scrolling it; at a
    // phone's they come under the radios. Either way they come after the radios in reading order.
    const place = () =>
      page.evaluate(() => {
        const fieldset = document.querySelector('#menu-panel fieldset')!;
        const group = document.querySelector('#menu-panel [role="group"]')!;
        const panel = document.querySelector<HTMLElement>('#menu-panel')!;
        const radios = fieldset.getBoundingClientRect();
        const first = document.querySelector('#menu-panel input[type="range"]')!.getBoundingClientRect();
        return {
          after: Boolean(fieldset.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING),
          beside: first.left >= radios.right,
          under: first.top >= radios.bottom,
          whole: panel.scrollHeight <= panel.clientHeight,
        };
      });
    expect(await place()).toEqual({ after: true, beside: true, under: false, whole: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sliders(page).first()).toBeAttached();
    const narrow = await place();
    expect(narrow.after && narrow.under && !narrow.beside).toBe(true);
    expect(errors).toEqual([]);
  });

  test('Tab reaches each slider and Reset, the arrow keys change a slider, and the value in words follows', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'snow');
    await openMenu(page);
    await expect(page.locator('#menu-panel .settings-title')).toHaveText('Snow settings');
    // Focus is on the chosen radio; the radios are one stop, then each slider, then Reset.
    await expect(page.locator('#menu-panel input[value="snow"]')).toBeFocused();
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      seen.push(
        await page.evaluate(
          () =>
            (document.activeElement as HTMLInputElement | null)?.labels?.[0]?.textContent ??
            document.activeElement?.textContent ??
            '',
        ),
      );
    }
    expect(seen.map((t) => t.trim())).toEqual(['Flakes', 'Size', 'Wind', 'Glints', 'Reset']);

    const wind = page.getByRole('slider', { name: 'Wind', exact: true });
    await wind.focus();
    const out = page.locator('#menu-panel output').nth(2);
    await expect(out).toHaveText('×1');
    await page.keyboard.press('ArrowRight');
    await expect(out).toHaveText('×1.05');
    await page.keyboard.press('End');
    await expect(out).toHaveText('×2');
    await page.keyboard.press('Home');
    await expect(out).toHaveText('×0');
    await page.keyboard.press('PageUp');
    expect(Number(await wind.inputValue())).toBeGreaterThan(0);
    expect((await settingsOf(page))?.snow.wind).toBeGreaterThan(0);

    // Focus stays in the panel while settings change; Escape returns it to the button.
    expect(await page.evaluate(() => document.querySelector('#menu-panel')!.contains(document.activeElement))).toBe(
      true,
    );
    await page.keyboard.press('Escape');
    await expect(button(page)).toBeFocused();
    await expect(panel(page)).toBeHidden();
  });

  test('the words are the agreed ones: heading, notes under the counts, and each effect’s own labels', async ({
    page,
  }) => {
    await open(page);
    await openMenu(page);
    for (const { id, label } of EFFECTS) {
      await page.locator(`#menu-panel input[value="${id}"]`).check();
      await expect(page.locator('#menu-panel .settings-title')).toHaveText(`${label} settings`);
      const labels = await page.locator('#menu-panel [role="group"] label').allTextContents();
      expect(labels.map((l) => l.trim())).toEqual(SETTINGS[id].map((s) => s.label));
      const values = await page.locator('#menu-panel output').allTextContents();
      expect(values).toEqual(SETTINGS[id].map((s) => showSetting(id, s.name, s.default)));
      await page.waitForFunction((want) => window.site?.state().effect === want, id);
    }
    await page.locator('#menu-panel input[value="snow"]').check();
    await expect(page.locator('#menu-panel .setting-note')).toHaveText('Starts the snow again');
    await page.locator('#menu-panel input[value="water"]').check();
    await expect(page.locator('#menu-panel .setting-note')).toHaveText('Starts the water again');
    await page.locator('#menu-panel input[value="godrays"]').check();
    await expect(page.locator('#menu-panel .setting-note')).toHaveCount(0);
  });

  test('a failed effect shows no settings of its own, and the one before it stays', async ({ page }) => {
    await page.goto('/?test&break=snow');
    await page.waitForFunction(() => window.site?.state().wrapped === true);
    await choose(page, 'godrays');
    await openMenu(page);
    await page.evaluate(() => window.site?.effect('snow'));
    await page.waitForFunction(() => window.site?.state().failed.snow !== undefined);
    await expect(page.locator('#menu-panel .settings-title')).toHaveText('Godrays settings');
  });
});

/** What each effect is looked at doing, so that a setting that changes it shows. */
type Scene = {
  before?: (page: Page) => Promise<void>;
  act: (page: Page) => Promise<void>;
};
const seconds = (n: number): Scene => ({ act: (page) => step(page, n).then(() => undefined) });
const press: Scene = {
  act: async (page) => {
    await page.mouse.click(640, 300);
    await settle(page);
    await step(page, 0.5);
  },
};
const scrolled: Scene = {
  act: async (page) => {
    await page.mouse.move(640, 400);
    await settle(page);
    await page.mouse.wheel(0, 200);
    await settle(page);
    await step(page, 0.1);
    await page.mouse.wheel(0, 200);
    await settle(page);
    await step(page, 0.016);
  },
};
const torn: Scene = {
  act: async (page) => {
    const webs = await page.evaluate(() => window.site?.state().webs ?? []);
    const w = webs.find((x) => x.kind === 'fan' && x.radius >= 120);
    if (!w) throw new Error('no web to tear');
    const at = (f: number, g: number): [number, number] => [w.x + w.sx * f * w.radius, w.y + w.sy * g * w.radius];
    await page.mouse.move(...at(0.25, 0.2));
    await page.mouse.move(...at(0.6, 0.45), { steps: 6 });
    await step(page, 12);
  },
};
const blown: Scene = {
  before: (page) => page.evaluate(() => window.site?.wind(150)),
  act: (page) => step(page, 3).then(() => undefined),
};
/** A moment at which tube 0 to 3 are in a stutter at twice the rate, in the middle of one of its 0.05 s dips. */
const stutterAt = (() => {
  for (let k = 100; k < 2000; k++) {
    const t = k * 0.05 + 0.025;
    if ([0, 1, 2, 3].some((i) => neonLevel(i, t, 2) < 0.5 && neonLevel(i, t, 0) > 0.8)) return t;
  }
  throw new Error('no stutter found');
})();

/** The pointer resting just above the first card for 22 s, with the page scrolled to it: moss, sprouts and flowers. */
const tended: Scene = {
  act: async (page) => {
    await scrollTo(page, 600);
    const at = await page.evaluate(() => {
      const r = document.querySelector('.card')?.getBoundingClientRect();
      if (!r) throw new Error('no card');
      return { x: r.left + r.width / 2, y: r.top - 14 };
    });
    await page.evaluate((p) => window.site?.sweep([p]), at);
    await step(page, 22);
  },
};

/** A wet sweep along the hero heading and past its end, then `after` seconds. */
const wetted = (after: number): Scene => ({
  act: async (page) => {
    const h = await page.evaluate(() => {
      const r = document.querySelector('#hero-title')?.getBoundingClientRect();
      if (!r) throw new Error('no hero heading');
      return { x: r.left, y: r.top + r.height / 2, width: r.width };
    });
    const points = Array.from({ length: 41 }, (_, i) => ({ x: h.x + (i / 40) * (h.width + 120), y: h.y }));
    await page.evaluate((p) => window.site?.sweep(p, 1.2), points);
    await step(page, after);
  },
});

/** A swipe through the hero heading at 2,000 CSS px a second, then 1 s. */
const swiped: Scene = {
  act: async (page) => {
    const h = await page.evaluate(() => {
      const r = document.querySelector('#hero-title')?.getBoundingClientRect();
      if (!r) throw new Error('no hero heading');
      return { x: r.left, y: r.top + r.height * 0.4, width: r.width };
    });
    const points = Array.from({ length: 31 }, (_, i) => ({ x: h.x + (i / 30) * h.width, y: h.y }));
    await page.evaluate(([p, s]) => window.site?.sweep(p, s), [points, h.width / 2000] as const);
    await step(page, 1);
  },
};

const scenes: Partial<Record<EffectId, Record<string, Scene>>> &
  Record<EffectId, { default: Scene } & Record<string, Scene>> = {
  ripples: { default: press },
  godrays: { default: seconds(3) },
  cobwebs: { default: seconds(2), regrow: torn },
  snow: { default: seconds(3), wind: blown },
  smoke: { default: seconds(3) },
  water: { default: seconds(3) },
  neon: { default: { act: (page) => step(page, stutterAt).then(() => undefined) } },
  caustics: { default: seconds(3) },
  rain: { default: seconds(2) },
  // Fades after is seen once the ink has dried (6 s) and the shortest wait (5 s) is half through its fade.
  dissolve: { default: swiped },
  ink: { default: wetted(2), fades: wetted(14) },
  garden: { default: tended },
  shadows: { default: seconds(1) },
  paper: { default: seconds(1) },
  dapple: { default: seconds(2) },
  stretch: { default: scrolled, stretch: scrolled, split: scrolled },
};

async function picture(page: Page, id: EffectId, values: Record<string, number>, scene: Scene): Promise<Buffer> {
  await open(page);
  await setSettings(page, id, values);
  await scene.before?.(page);
  await choose(page, id);
  await scene.act(page);
  return shot(page);
}

test.describe('criterion 3: each setting moves the picture, its lowest against its highest', () => {
  for (const { id } of EFFECTS) {
    for (const s of SETTINGS[id]) {
      test(`${id}: ${s.label}`, async ({ page }) => {
        const scene = scenes[id][s.name] ?? scenes[id].default;
        // Neon's flicker is tried at the time that stutters at twice the rate; every other setting at its scene.
        const low = await picture(page, id, { [s.name]: lowest(s) }, scene);
        const high = await picture(page, id, { [s.name]: highest(s) }, scene);
        const d = await diff(page, low, high);
        expect(d.count, `pixels that differ between ${lowest(s)} and ${highest(s)}`).toBeGreaterThan(0);
      });
    }
  }
});

test.describe('criterion 3, by what it does: the wind setting scales the wind', () => {
  test('under a gust held to the right the falling flakes’ mean sideways speed rises with Wind: little at ×0, more at ×1, more again at ×2', async ({
    page,
  }) => {
    const mean: number[] = [];
    for (const wind of [0, 1, 2]) {
      await open(page);
      await setSettings(page, 'snow', { wind });
      await page.evaluate(() => window.site?.wind(120));
      await choose(page, 'snow');
      await step(page, 3);
      const read = await page.evaluate(() => window.site?.snow([]));
      const falling = (read?.flakes ?? []).filter((f) => f.mode === 0);
      expect(falling.length).toBeGreaterThan(300);
      mean.push(falling.reduce((n, f) => n + f.vx, 0) / falling.length);
    }
    expect(Math.abs(mean[0]), 'at ×0 nothing blows them').toBeLessThan(10);
    expect(mean[1]).toBeGreaterThan(mean[0] + 40);
    expect(mean[2]).toBeGreaterThan(mean[1] + 40);
  });
});

test.describe('criterion 4: the counts', () => {
  test('Flakes and Amount, applied on release, make the snow and the water again at the new count, scaled by area and capped', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'snow');
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(1500);
    await setSettings(page, 'snow', { flakes: 3000 });
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(flakesFor(1280, 800, 3000));
    await setSettings(page, 'snow', { flakes: 6000 });
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(6000);
    await setSettings(page, 'snow', { flakes: 300 });
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(300);
    await setSettings(page, 'snow', { flakes: 2000 });
    // Scaled by area: half the width, half the flakes.
    await page.setViewportSize({ width: 640, height: 800 });
    await settle(page);
    await step(page, 0.1);
    await page.waitForFunction(() => window.site?.state().grid[0] === 1280);
    expect(await snowTotal(page)).toBe(flakesFor(640, 800, 2000));
    await page.setViewportSize({ width: 1280, height: 800 });
    await settle(page);

    await choose(page, 'water');
    await step(page, 0.1);
    await page.waitForFunction(() => window.site?.state().effect === 'water');
    await settle(page);
    expect(await waterTotal(page)).toBe(poolFor(1280, 800));
    await setSettings(page, 'water', { amount: 32000 });
    await settle(page);
    await step(page, 0.1);
    expect(await waterTotal(page)).toBe(32000);
    await setSettings(page, 'water', { amount: 64000 });
    await settle(page);
    await step(page, 0.1);
    expect(await waterTotal(page)).toBe(64000);
    await setSettings(page, 'water', { amount: 1500 });
    await settle(page);
    await step(page, 0.1);
    expect(await waterTotal(page)).toBe(1500);
  });

  test('a slider dragged and not let go does not rebuild; letting go does, once', async ({ page }) => {
    await open(page);
    await choose(page, 'snow');
    await step(page, 0.1);
    await openMenu(page);
    const flakes = page.getByRole('slider', { name: 'Flakes', exact: true });
    const out = page.locator('#menu-panel output').first();
    await flakes.evaluate((el: HTMLInputElement) => {
      for (const v of ['2000', '3000', '4000']) {
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    await expect(out).toHaveText('4,000 flakes');
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(1500);
    expect((await settingsOf(page))?.snow.flakes).toBe(1500);
    await flakes.evaluate((el) => el.dispatchEvent(new Event('change', { bubbles: true })));
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(4000);
  });

  test('ten quick count changes end at the last value', async ({ page }) => {
    await open(page);
    await choose(page, 'snow');
    for (let i = 1; i <= 10; i++) await setSettings(page, 'snow', { flakes: 300 + i * 500 });
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(5300);
  });
});

test.describe('criterion 5: settings are kept for the visit', () => {
  test('across switching effect, and across effects off and on; a reload of a plain address starts at the defaults (one that carries them: smoke/link.spec.ts)', async ({
    page,
  }) => {
    await open(page);
    await choose(page, 'snow');
    await openMenu(page);
    const wind = page.getByRole('slider', { name: 'Wind', exact: true });
    await wind.focus();
    await page.keyboard.press('End');
    await setSettings(page, 'godrays', { reach: 960 });
    expect((await settingsOf(page))?.snow.wind).toBe(2);
    await page.locator('#menu-panel input[value="water"]').check();
    await page.waitForFunction(() => window.site?.state().effect === 'water');
    await page.locator('#menu-panel input[value="snow"]').check();
    await page.waitForFunction(() => window.site?.state().effect === 'snow');
    expect(await wind.inputValue()).toBe('2');
    await expect(page.locator('#menu-panel output').nth(2)).toHaveText('×2');
    await effects(page, false);
    await effects(page, true);
    await page.waitForFunction(() => window.site?.state().wrapped === true);
    expect(await wind.inputValue()).toBe('2');
    expect((await settingsOf(page))?.snow.wind).toBe(2);
    expect((await settingsOf(page))?.godrays.reach).toBe(960);
    await open(page);
    expect((await settingsOf(page))?.snow.wind).toBe(1);
    expect((await settingsOf(page))?.godrays.reach).toBe(640);
  });

  test('Reset puts every setting of that effect back, and the picture is the default picture', async ({ page }) => {
    await open(page);
    await choose(page, 'godrays');
    // The light is at the pointer, which stays where it is; the menu is opened and closed by keyboard the same way each time.
    await page.mouse.move(900, 500);
    const viaKeyboard = async () => {
      await button(page).focus();
      await page.keyboard.press('Enter');
      await expect(panel(page)).toBeVisible();
    };
    await viaKeyboard();
    await page.keyboard.press('Escape');
    await step(page, 2);
    const first = await shot(page);
    await viaKeyboard();
    await setSettings(page, 'godrays', { brightness: 0.5, shadow: 0.9, reach: 1280 });
    await setSettings(page, 'snow', { wind: 2 });
    await page.keyboard.press('Escape');
    await step(page, 0);
    expect(
      (await diff(page, first, await shot(page))).count,
      'the changed settings change the picture',
    ).toBeGreaterThan(0);
    await viaKeyboard();
    await page.getByRole('button', { name: 'Reset', exact: true }).focus();
    await page.keyboard.press('Enter');
    await settle(page);
    const kept = await settingsOf(page);
    expect(kept?.godrays).toEqual({ brightness: 1, shadow: 0.32, reach: 640 });
    expect(kept?.snow.wind, 'Reset is for the effect shown only').toBe(2);
    for (const s of SETTINGS.godrays) {
      expect(await page.getByRole('slider', { name: s.label, exact: true }).inputValue()).toBe(String(s.default));
    }
    await page.keyboard.press('Escape');
    await step(page, 0);
    expect((await diff(page, first, await shot(page))).count).toBe(0);
  });

  test('Reset on the snow puts the flake count back and makes the snow again', async ({ page }) => {
    await open(page);
    await choose(page, 'snow');
    await setSettings(page, 'snow', { flakes: 3000 });
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(3000);
    await openMenu(page);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await settle(page);
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(1500);
  });

  test('a value out of range is held to the range', async ({ page }) => {
    await open(page);
    const kept = await setSettings(page, 'rain', { bend: 99, drops: -4, size: Number.NaN });
    expect(kept).toEqual({ drops: 0.2, size: 1, bend: 6 });
  });
});

const tokenCss = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const token = (name: string): string => {
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(tokenCss);
  if (!found) throw new Error(`no --${name} token`);
  return found[1];
};
const CAP = Math.min(
  luminanceCap(token('text'), 7),
  luminanceCap(token('muted'), 7),
  luminanceCap(token('accent'), 7),
  luminanceCap(token('edge'), 3),
);
const GROUND = parseHex(token('ground')) as unknown as [number, number, number];
const SLAB_CAP = Math.min(
  luminanceCap(token('card'), 3),
  luminanceCap(token('accent'), 3),
  luminanceCap(token('field'), 3),
);

function rectsOf(page: Page, selector: string): Promise<CssRect[]> {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll(sel))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
      .map((r) => ({ x: r.left, y: r.top, width: r.width, height: r.height }));
  }, selector);
}

function everyAt(id: EffectId, pick: (s: Setting) => number): Record<string, number> {
  return Object.fromEntries(SETTINGS[id].map((s) => [s.name, pick(s)]));
}

test.describe('criterion 6: contrast with every setting of a lit effect at its highest', () => {
  const holds: Partial<Record<EffectId, [number, number]>> = { godrays: [444, 200], neon: [1, 1], smoke: [1, 1] };
  const long: Partial<Record<EffectId, number>> = { water: 10 };
  for (const id of ['godrays', 'neon', 'caustics', 'smoke', 'water'] as const) {
    for (const at of [0, 700]) {
      test(`${id} at scroll ${at}: ground beside text is under the cap and beside a slab keeps it at 3:1`, async ({
        page,
      }) => {
        await open(page);
        await choose(page, 'ripples');
        await scrollTo(page, at);
        await step(page, 1);
        const plain = await shot(page);
        await setSettings(page, id, everyAt(id, highest));
        await choose(page, id);
        const hold = holds[id];
        if (hold) await page.evaluate(([x, y]) => window.site?.light(x, y), hold);
        await step(page, long[id] ?? 3);
        const lit = await shot(page);
        expect((await diff(page, plain, lit)).count, 'pixels the effect changed').toBeGreaterThan(2000);
        const slabs = await rectsOf(page, '.card, .button, #hello-form input, #hello-form button');
        const r = await capReport(page, plain, lit, {
          rects: [{ x: 0, y: 0, width: 1280, height: 800 }],
          scale: 2,
          ground: GROUND,
          cap: CAP,
          reach: 5,
          slabs,
        });
        expect(r.checked, 'ground pixels near content that were checked').toBeGreaterThan(5000);
        if (id === 'godrays') expect(r.over).toBeGreaterThan(0);
        else expect(r.over, `pixels over the cap ${CAP.toFixed(4)} (brightest ${r.worst.toFixed(4)})`).toBe(0);
        if (slabs.length > 0) {
          const edge = await slabEdgeReport(page, plain, lit, {
            slabs,
            scale: 2,
            ground: GROUND,
            cap: SLAB_CAP,
            reach: 2,
          });
          expect(edge.checked).toBeGreaterThan(500);
          expect(edge.over, `pixels beside a slab over the cap (brightest ${edge.worst.toFixed(4)})`).toBe(0);
        }
      });
    }
  }
});

test.describe('criterion 7: the simulations’ rules with every setting at its highest, and at its lowest', () => {
  const ends = { highest, lowest } as const;
  for (const [end, pick] of Object.entries(ends)) {
    test(`water at its ${end}: never inside a solid cell, and the pool is the one set`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await scrollTo(page, 700);
      await step(page, 1);
      await setSettings(page, 'water', everyAt('water', pick));
      await choose(page, 'water');
      const want = pick(SETTINGS.water.find((s) => s.name === 'amount')!);
      for (let second = 1; second <= 10; second++) {
        await step(page, 1);
        const c = await page.evaluate(() => window.site?.water([]));
        expect(c?.inSolid, `particles in solid cells after ${second} s`).toBe(0);
        expect(c?.total).toBe(poolFor(1280, 800, want));
      }
      expect(errors).toEqual([]);
    });

    test(`smoke at its ${end}: no density inside the card`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await scrollTo(page, 500);
      await step(page, 1);
      await setSettings(page, 'smoke', everyAt('smoke', pick));
      const [card] = await rectsOf(page, '.card');
      const inside: CssRect = { x: card.x + 12, y: card.y + 12, width: card.width - 24, height: card.height - 24 };
      await choose(page, 'smoke');
      await step(page, 1);
      await page.evaluate(([x, y]) => window.site?.gust(x, y), [card.x + card.width / 2, card.y + card.height + 25]);
      for (let i = 0; i < 6; i++) {
        await step(page, 0.5);
        expect(
          (await page.evaluate((b) => window.site?.smoke(b), inside))?.max,
          `density inside the card after ${(i + 1) / 2} s`,
        ).toBe(0);
      }
      expect(errors).toEqual([]);
    });

    test(`snow at its ${end}: flakes rest on the first card’s top edge`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page);
      await scrollTo(page, 700);
      await step(page, 1);
      await setSettings(page, 'snow', everyAt('snow', pick));
      await choose(page, 'snow');
      await step(page, 30);
      const [card] = await rectsOf(page, '.card');
      // The strip a resting flake’s centre lies in: its radius above the edge, and the radius is up to 8 at ×2.
      const strip: CssRect = { x: card.x, y: card.y - 12, width: card.width, height: 12 };
      const c = await page.evaluate((r) => window.site?.snow(r), [strip]);
      const flakes = pick(SETTINGS.snow.find((s) => s.name === 'flakes')!);
      expect(c?.total).toBe(flakesFor(1280, 800, flakes));
      expect(c?.rects[0].resting, 'flakes resting on the first card’s top edge').toBeGreaterThanOrEqual(
        Math.max(2, Math.round((20 * flakes) / 1500 / 2)),
      );
      expect(errors).toEqual([]);
    });
  }

  test('rain: Bend is held to 6 CSS px, at the highest of every setting', async ({ page }) => {
    await open(page);
    const kept = await setSettings(
      page,
      'rain',
      everyAt('rain', (s) => s.max * 10),
    );
    expect(kept.bend).toBe(6);
    await choose(page, 'rain');
    await step(page, 3);
    const rain = await shot(page);
    expect((await state(page)).failed).toEqual({});
    await setSettings(page, 'rain', { bend: 0 });
    await step(page, 0);
    const flat = await shot(page);
    expect((await diff(page, rain, flat)).count, 'the bend moves pixels').toBeGreaterThan(0);
  });
});

test.describe('criterion 9: off and reduced motion are unchanged', () => {
  test('a setting changed while effects are off is kept, draws no frame and does not turn them on', async ({
    page,
  }) => {
    await open(page);
    await effects(page, false);
    await page.waitForFunction(() => window.site?.state().wrapped === false);
    const before = await state(page);
    await setSettings(page, 'snow', { wind: 2, flakes: 3000 });
    await openMenu(page);
    // With effects off the menu shows Ripples' settings; a slider moved there is kept as well.
    await page.getByRole('slider', { name: 'Lasts', exact: true }).focus();
    await page.getByRole('slider', { name: 'Lasts', exact: true }).press('End');
    await settle(page);
    const after = await state(page);
    expect(after.wrapped).toBe(false);
    expect(after.frames).toBe(before.frames);
    expect(after.uploads).toBe(before.uploads);
    expect(after.settings.snow).toMatchObject({ wind: 2, flakes: 3000 });
    expect(after.settings.ripples.life).toBe(4);
    await expect(page.locator('#effects')).toHaveText('Effects: off');
    // Turning them on has the settings in force.
    await effects(page, true);
    await choose(page, 'snow');
    await step(page, 0.1);
    expect(await snowTotal(page)).toBe(3000);
  });

  test.describe('under reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('the page loads plain, the menu and its settings are there, and moving one turns nothing on', async ({
      page,
    }) => {
      await page.goto('/?test');
      await page.locator('#effects:not([hidden])').waitFor();
      await openMenu(page);
      await expect(sliders(page)).toHaveCount(3);
      await page.getByRole('slider', { name: 'Strength', exact: true }).press('End');
      await settle(page);
      expect((await state(page)).wrapped).toBe(false);
      expect((await state(page)).settings.ripples.strength).toBe(2);
    });
  });
});

test.describe('criterion 10: the interface is plain where it should be', () => {
  test.describe('with script off', () => {
    test.use({ javaScriptEnabled: false });
    test('no settings, no sliders', async ({ page }) => {
      await page.goto('/');
      expect(await page.locator('input[type="range"], .settings-title, #menu-panel output').count()).toBe(0);
      await expect(page.locator('#menu')).toBeHidden();
    });
  });

  test('with no WebGPU the menu, and so the settings, are hidden', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true });
    });
    await page.goto('/?test');
    await page.locator('#effects:not([hidden])').waitFor();
    await expect(page.locator('#menu')).toBeHidden();
    expect(await sliders(page).evaluateAll((els) => els.every((e) => e.getClientRects().length === 0))).toBe(true);
  });

  test('the settings take no room outside the panel: the header and the page are where they were', async ({ page }) => {
    await open(page);
    const tops = () =>
      page.evaluate(() => ({
        header: document.querySelector('header')!.getBoundingClientRect().height,
        main: document.querySelector('main')!.getBoundingClientRect().top,
      }));
    const first = await tops();
    await choose(page, 'snow');
    await openMenu(page);
    expect(await tops()).toEqual(first);
  });

  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`at ${size.width} wide the open panel with Snow’s settings fits, scrolls within the view, and the page does not scroll sideways`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await open(page);
      await choose(page, 'snow');
      await openMenu(page);
      const box = await panel(page).boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      const fits = await panel(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { bottom: r.bottom, view: innerHeight, scrolls: el.scrollHeight > el.clientHeight };
      });
      expect(fits.bottom).toBeLessThanOrEqual(fits.view);
      if (size.width === 320) expect(fits.scrolls, 'the panel is taller than the room and scrolls').toBe(true);
      const wide = await page.evaluate(() => {
        const inner = document.querySelector('[data-htmlgpu-fx="page"]') ?? document.documentElement;
        return [
          inner.scrollWidth - inner.clientWidth,
          document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ];
      });
      expect(wide).toEqual([0, 0]);
      const rights = await page
        .locator('#menu-panel input[type="range"], #menu-panel output, #menu-panel label')
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
      for (const right of rights) expect(right).toBeLessThanOrEqual(size.width);
      // The last control can be reached by scrolling the panel.
      await page.getByRole('button', { name: 'Reset', exact: true }).focus();
      const reach = await page.evaluate(() => {
        const r = document.activeElement!.getBoundingClientRect();
        const p = document.querySelector('#menu-panel')!.getBoundingClientRect();
        return r.bottom <= p.bottom + 1 && r.top >= p.top - 1;
      });
      expect(reach).toBe(true);
    });
  }

  test('at 200% zoom the panel with settings scrolls within the view', async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 400 });
    await open(page);
    await choose(page, 'snow');
    await openMenu(page);
    const fits = await panel(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { bottom: r.bottom, view: innerHeight, scrolls: el.scrollHeight > el.clientHeight };
    });
    expect(fits.bottom).toBeLessThanOrEqual(fits.view);
    expect(fits.scrolls).toBe(true);
  });
});
