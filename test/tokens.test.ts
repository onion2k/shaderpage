// Criterion 12: every text and ground pairing the page uses is at least 7:1, and every control edge and focus ring
// at least 3:1. The table below is the page's pairings, said once; a colour the page starts using has to be added
// here, and the page may not hold a colour literal outside the tokens. The shader moves pixels and never changes
// their colour, so what holds for the tokens holds for the page while an effect runs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/effects/catalog';
import { TINTS } from '../src/effects/tints';
import { colourLiterals, colourTokens } from './css-helpers';
import {
  addLight,
  contrast,
  luminance,
  luminanceCap,
  luminanceFloor,
  mixLight,
  parseHex,
  shadeLight,
} from './contrast';
import { LIGHT_TINTS } from '../src/fx/tints';

const ROOT = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const tokens = colourTokens(read('src/styles/tokens.css'));

function tok(name: string): string {
  const v = tokens.get(name);
  if (!v) throw new Error(`token --${name} is not a colour in tokens.css`);
  return v;
}

interface Pairing {
  what: string;
  fg: string;
  bg: string;
  min: number;
}

const TEXT = 7;
const EDGE = 3;
const PAIRINGS: Pairing[] = [
  { what: 'body text on the ground', fg: 'text', bg: 'ground', min: TEXT },
  { what: 'muted text on the ground', fg: 'muted', bg: 'ground', min: TEXT },
  { what: 'links on the ground', fg: 'accent', bg: 'ground', min: TEXT },
  { what: 'body text on the hero grid line', fg: 'text', bg: 'grid', min: TEXT },
  { what: 'ink on a filled button or the skip link', fg: 'on-accent', bg: 'accent', min: TEXT },
  { what: 'ink on a step card', fg: 'on-card', bg: 'card', min: TEXT },
  { what: 'typed text in a field', fg: 'field-text', bg: 'field', min: TEXT },
  { what: 'the edge of a quiet button, a question and a rule, on the ground', fg: 'edge', bg: 'ground', min: EDGE },
  { what: 'the edge of a field, on the field', fg: 'field-edge', bg: 'field', min: EDGE },
  { what: 'the focus ring, on the ground', fg: 'accent', bg: 'ground', min: EDGE },
  { what: 'the filled button against the ground', fg: 'accent', bg: 'ground', min: EDGE },
  { what: 'the field against the ground', fg: 'field', bg: 'ground', min: EDGE },
];

describe('the helpers, on fixtures', () => {
  it('reads colour tokens and follows var()', () => {
    const t = colourTokens(':root { --a: #112233; --b: var(--a); --size: 1rem; /* --c: #000000; */ }');
    expect([...t]).toEqual([
      ['a', '#112233'],
      ['b', '#112233'],
    ]);
  });
  it('finds hex, colour functions and named colours, and not selectors or custom-property names', () => {
    expect(colourLiterals('a { color: #fff; background: rgb(0 0 0); border-color: Red; }')).toEqual([
      '#fff',
      'rgb(',
      'Red',
    ]);
    expect(
      colourLiterals('a { color: var(--text); background: transparent; } #how { margin: 0 } .white-box { }'),
    ).toEqual([]);
  });
});

describe('the tokens', () => {
  it('read the colours the table names', () => {
    for (const p of PAIRINGS) expect([tok(p.fg), tok(p.bg)]).toHaveLength(2);
  });
  it('no colour is a token that no pairing, no stylesheet and no effect uses', () => {
    const site = read('src/styles/site.css');
    const named = new Set(PAIRINGS.flatMap((p) => [p.fg, p.bg]));
    const tinted = new Set(Object.values(TINTS).flatMap((t) => [t.tint, t.tint2 ?? '']));
    for (const name of tokens.keys()) {
      expect(named.has(name) || site.includes(`var(--${name})`) || tinted.has(name), `--${name} is unused`).toBe(true);
    }
  });

  it.each(PAIRINGS.map((p) => [`${p.what} (${p.fg} on ${p.bg}, at least ${p.min}:1)`, p] as const))(
    '%s',
    (_name, p) => {
      expect(contrast(parseHex(tok(p.fg)), parseHex(tok(p.bg)))).toBeGreaterThanOrEqual(p.min);
    },
  );
});

describe('no colour literal outside the tokens', () => {
  it('site.css holds none', () => {
    expect(colourLiterals(read('src/styles/site.css'))).toEqual([]);
  });
  it('index.html holds none, in a style tag, a style attribute or a presentation attribute', () => {
    // Anchors and ids look like short hex colours (#decade), so the values of href, id, for and aria-* are set aside.
    const html = read('index.html').replace(/\s(?:href|id|for|aria-[\w-]+|name|class)="[^"]*"/g, '');
    expect(colourLiterals(html)).toEqual([]);
  });
});

describe('the colours the effects are handed (plans/shader-effects.md, decision 6)', () => {
  it('are tokens, each a six-digit colour the shaders can read, and every effect that names one names a real one', () => {
    for (const [id, t] of Object.entries(TINTS)) {
      for (const name of [t.tint, t.tint2].filter((n): n is string => n !== undefined)) {
        expect(tokens.has(name), `${id}: --${name}`).toBe(true);
      }
    }
    for (const name of [
      'light',
      'web',
      'neon-warm',
      'neon-cool',
      'caustic',
      'snow',
      'snow-glint',
      'flame',
      'smoke',
      'water',
    ])
      expect(tokens.has(name), name).toBe(true);
  });

  it('are named for the effects that the plan gives them to', () => {
    expect(TINTS.godrays).toEqual({ tint: 'light' });
    expect(TINTS.cobwebs).toEqual({ tint: 'web' });
    expect(TINTS.neon).toEqual({ tint: 'neon-warm', tint2: 'neon-cool' });
    expect(TINTS.caustics).toEqual({ tint: 'caustic' });
    expect(TINTS.snow).toEqual({ tint: 'snow', tint2: 'snow-glint' });
    expect(TINTS.smoke).toEqual({ tint: 'flame', tint2: 'smoke' });
    expect(TINTS.water).toEqual({ tint: 'water' });
    expect(TINTS.rain).toEqual({ tint: 'text' });
  });
});

describe('the light an effect lays on the ground stays readable near content (criterion 6)', () => {
  // Everything that is drawn on the ground in a colour of its own, with the ratio it is held to. The cap is the
  // brightest ground that keeps the dimmest of them at its ratio: it is lower than the one that keeps `--muted` text
  // at 7:1, because the links' accent is dimmer than that text and the edge of a rule or button is held to 3:1.
  const ON_GROUND: [string, number][] = [
    ['text', TEXT],
    ['muted', TEXT],
    ['accent', TEXT],
    ['edge', EDGE],
  ];
  const cap = Math.min(...ON_GROUND.map(([name, min]) => luminanceCap(tok(name), min)));
  const ground = parseHex(tok('ground'));
  const brightening = EFFECTS.filter((e) => e.brightens && TINTS[e.id] !== undefined);

  /** `const NAME = 0.06;` read from an effect's shader file, as test/tokens.test.ts reads nothing else of the shader. */
  function constant(file: string, name: string): number {
    const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(read(file));
    if (!found) throw new Error(`${file} does not declare const ${name}`);
    return parseFloat(found[1]);
  }

  it('has a cap above the ground itself, and below what muted text alone would allow', () => {
    expect(cap).toBeGreaterThan(luminance(ground));
    expect(cap).toBeLessThanOrEqual(luminanceCap(tok('muted'), TEXT));
  });

  // Godrays is left out at Chris's word (2026-11-28): its light sits at the mouse, so the visitor sets how bright the
  // ground beside the text is by where they put it, and the text's own pixels cast its shadows with no dimmed outline.
  const NEAR_HELD = ['smoke', 'water', 'neon', 'caustics', 'ink', 'garden', 'dapple'] as const;

  it('is held for Smoke and fire, Water, Neon, Caustics, Ink bleed, Garden and Dappled shade: every brightening effect with a tint but Godrays', () => {
    expect(brightening.map((e) => e.id).filter((id) => id !== 'godrays')).toEqual([...NEAR_HELD]);
  });

  it('is not applied by Godrays, whose shadows come from the page itself and not from the blurred outline', () => {
    const wgsl = read('src/effects/godrays.wgsl');
    // Only on a light ground (Chris, 2026-11-28): there its shade is held near content, and on a dark one nothing is.
    expect(wgsl).toMatch(/if \(u\.ground_mode > 0\.5\) \{\s*k = near_content\(/);
    expect(wgsl).not.toMatch(/occupancy\(/);
    expect(wgsl).toMatch(/letter\(textureSampleLevel\(halo,/);
    expect(wgsl).toMatch(/fn letter\(d: f32\) -> f32 \{\s*return 1\.0 - smoothstep\(0\.0, 1\.0, d\);/);
  });

  it.each(NEAR_HELD)('%s: its brightest light near content, in every colour it uses, is under the cap', (id) => {
    const near = constant(`src/effects/${id}.wgsl`, 'LIGHT_NEAR_MAX');
    expect(near).toBeGreaterThan(0);
    const t = TINTS[id];
    for (const name of [t?.tint, t?.tint2].filter((n): n is string => n !== undefined)) {
      const lit = addLight(ground, parseHex(tok(name)), near);
      expect(luminance(lit), `${id}: --${name} at ${near}`).toBeLessThanOrEqual(cap);
    }
  });

  it.each(NEAR_HELD)('%s: the shader applies the constant round content, through the halo', (id) => {
    const wgsl = read(`src/effects/${id}.wgsl`);
    expect(wgsl).toMatch(/near_content\(/);
    expect(wgsl).toMatch(/LIGHT_NEAR_MAX/);
    expect(wgsl).toMatch(/textureSampleLevel\(halo/);
  });

  it('would catch a light that was too bright: twice the constant breaks the cap', () => {
    const near = constant('src/effects/caustics.wgsl', 'LIGHT_NEAR_MAX');
    expect(luminance(addLight(ground, parseHex(tok('caustic')), near * 4))).toBeGreaterThan(cap);
  });
});

describe('the light an effect lays on the ground beside a slab keeps the slab at 3:1', () => {
  // A slab is a pale block of the page: a card, the hero button, a form's field or its button. What matters beside one is
  // the slab's own edge against the ground, and the distance field is not seeded from it, so within 2 CSS px of its edge
  // the light is held (common.wgsl's near_slab) to what keeps the dimmest slab colour at 3:1.
  const SLABS = ['card', 'accent', 'field'];
  const cap = Math.min(...SLABS.map((name) => luminanceCap(tok(name), EDGE)));
  const ground = parseHex(tok('ground'));
  const laid: Record<string, 'add' | 'mix'> = {
    godrays: 'add',
    neon: 'add',
    caustics: 'add',
    smoke: 'mix',
    water: 'mix',
    ink: 'mix',
    garden: 'mix',
    dapple: 'add',
  };
  const lit = ['godrays', 'smoke', 'water', 'neon', 'caustics', 'ink', 'garden', 'dapple'] as const;

  const constant = (file: string, name: string): number => {
    const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(read(file));
    if (!found) throw new Error(`${file} does not declare const ${name}`);
    return parseFloat(found[1]);
  };

  it('has a cap above the ground, and above what text on the ground is held to (slabs are paler than that)', () => {
    expect(cap).toBeGreaterThan(luminance(ground));
    expect(cap).toBeGreaterThan(luminanceCap(tok('edge'), EDGE));
  });

  it('is held for every lit effect that moves (Shadows and Paper, which are still and have no tint, are held below)', () => {
    expect(EFFECTS.filter((e) => e.brightens && !e.still).map((e) => e.id)).toEqual([...lit]);
  });

  it.each(lit)('%s: its brightest light within 2 CSS px of a slab, in every colour it uses, is under the cap', (id) => {
    const k = constant(`src/effects/${id}.wgsl`, 'SLAB_NEAR_MAX');
    expect(k).toBeGreaterThan(0);
    const t = TINTS[id];
    for (const name of [t?.tint, t?.tint2].filter((n): n is string => n !== undefined)) {
      const colour = parseHex(tok(name));
      const result = laid[id] === 'add' ? addLight(ground, colour, k) : mixLight(ground, colour, k);
      expect(luminance(result), `${id}: --${name} at ${k}`).toBeLessThanOrEqual(cap);
    }
  });

  it.each(lit)('%s: the shader applies the constant beside slabs, by distance to their boxes', (id) => {
    const wgsl = read(`src/effects/${id}.wgsl`);
    expect(wgsl).toMatch(/near_slab\(/);
    expect(wgsl).toMatch(/slab_distance\(/);
    expect(wgsl).toMatch(/SLAB_NEAR_MAX/);
  });

  it('would catch a light that was too bright: the light’s own far maximum breaks the cap beside a slab', () => {
    const far = constant('src/effects/godrays.wgsl', 'LIGHT_FAR_MAX');
    expect(luminance(addLight(ground, parseHex(tok('light')), far))).toBeGreaterThan(cap);
  });
});

describe('the distance field is seeded from text on the ground, not from slabs', () => {
  it('halo.wgsl leaves out the pixels inside a slab box, by the kinds the shared file names', () => {
    const halo = read('src/effects/halo.wgsl');
    expect(halo).toMatch(/fs_seed/);
    expect(halo).toMatch(/in_slab\(/);
    expect(read('src/effects/common.wgsl')).toMatch(/fn\s+in_slab\b/);
  });
});

describe('a brightness setting at its highest is still held by the caps (plans/effect-settings.md, criterion 6)', () => {
  // Each lit effect's Brightness (or Smoke, for smoke) is a multiplier handed in `u.params`. It must go in before the caps,
  // which stay as consts and are applied last: so that a higher setting brightens open ground and no further beside text
  // or a slab. The shader's own order is held here; the picture is held by smoke/settings.spec.ts at the highest values.
  const caught: [string, string, RegExp][] = [
    [
      'godrays',
      'content',
      /var k = LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x[^;]*;\s*if \(u\.ground_mode > 0\.5\) \{\s*k = near_content\(k, LIGHT_NEAR_MAX/,
    ],
    ['godrays', 'slab', /near_slab\(\s*k,\s*SLAB_NEAR_MAX/],
    ['neon', 'content', /near_content\(\s*LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x/],
    ['neon', 'slab', /near_slab\(\s*k,\s*SLAB_NEAR_MAX/],
    ['caustics', 'content', /near_content\(\s*LIGHT_FAR_MAX\s*\*\s*u\.params\[0\]\.x/],
    ['caustics', 'slab', /near_slab\(\s*k,\s*SLAB_NEAR_MAX/],
  ];
  it.each(caught)('%s: the setting goes in under the cap near %s', (id, _where, pattern) => {
    expect(read(`src/effects/${id}.wgsl`)).toMatch(pattern);
  });

  it('smoke: the Smoke setting thickens the density before the light is held to the caps', () => {
    const text = read('src/effects/smoke.wgsl');
    expect(text.indexOf('u.params[0].x')).toBeGreaterThan(0);
    expect(text.indexOf('u.params[0].x')).toBeLessThan(text.indexOf('near_content('));
    expect(text).toMatch(/near_slab\(k, SLAB_NEAR_MAX/);
  });

  it('godrays, neon, caustics: the highest setting times the far light is over the near cap, so the cap is what holds', () => {
    const constant = (file: string, name: string): number => {
      const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(read(file));
      if (!found) throw new Error(`${file} does not declare const ${name}`);
      return parseFloat(found[1]);
    };
    const highest = { godrays: 1.5, neon: 1, caustics: 1.5 } as const;
    for (const id of ['godrays', 'neon', 'caustics'] as const) {
      const file = `src/effects/${id}.wgsl`;
      const reach = constant(file, 'LIGHT_FAR_MAX') * highest[id];
      expect(reach, `${id}: the brightest the setting could lay in the open`).toBeGreaterThan(
        constant(file, 'SLAB_NEAR_MAX'),
      );
    }
  });

  it('keeps the setting ranges the test above assumes', async () => {
    const { SETTINGS } = await import('../src/effects/settings');
    const max = (id: 'godrays' | 'neon' | 'caustics') => SETTINGS[id].find((s) => s.name === 'brightness')?.max;
    expect([max('godrays'), max('neon'), max('caustics')]).toEqual([1.5, 1, 1.5]);
  });
});

describe('on a light ground the lit effects shade it, and the same caps hold the shade (plans/drop-in.md, part 3)', () => {
  // The brochure's caps are worked out from its own tokens. On a host page the text and the slabs are the page's, so what
  // is held here is the common case the light fixture is: near-black ink (#111111) on white, 7:1 as text and 3:1 as the
  // edge of a dark slab, with the light set's tints. A host page with paler text or a darker border is the page's own
  // (the readme says so).
  const white = parseHex('#ffffff');
  const INK = '#111111';
  const textFloor = luminanceFloor(INK, TEXT);
  const slabFloor = luminanceFloor(INK, EDGE);
  const lit = ['godrays', 'smoke', 'water', 'neon', 'caustics', 'garden', 'dapple'] as const;
  // Dappled shade holds its shade near text by a constant of its own on a light ground, held below.
  const NEAR_HELD = ['smoke', 'water', 'neon', 'caustics', 'garden'] as const;
  const laidOn: Record<string, 'shade' | 'mix'> = {
    godrays: 'shade',
    neon: 'shade',
    caustics: 'shade',
    smoke: 'mix',
    water: 'mix',
    garden: 'mix',
    dapple: 'shade',
  };
  const constant = (file: string, name: string): number => {
    const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(read(file));
    if (!found) throw new Error(`${file} does not declare const ${name}`);
    return parseFloat(found[1]);
  };
  const tintsOf = (id: (typeof lit)[number]) => {
    const t = TINTS[id];
    return [t?.tint, t?.tint2]
      .filter((n): n is string => n !== undefined)
      .map((n) => [n, parseHex(LIGHT_TINTS[n])] as const);
  };
  const laid = (id: (typeof lit)[number], colour: ReturnType<typeof parseHex>, k: number) =>
    laidOn[id] === 'shade' ? shadeLight(white, colour, k) : mixLight(white, colour, k);

  it('has a floor below white, so that there is room to shade', () => {
    expect(textFloor).toBeLessThan(luminance(white));
    expect(slabFloor).toBeLessThan(textFloor);
  });

  it.each(NEAR_HELD)('%s: the most it shades within the halo of content keeps ink at 7:1', (id) => {
    const near = constant(`src/effects/${id}.wgsl`, 'LIGHT_NEAR_MAX');
    for (const [name, colour] of tintsOf(id)) {
      expect(luminance(laid(id, colour, near)), `${id}: --${name} at ${near}`).toBeGreaterThanOrEqual(textFloor);
    }
  });

  it.each(lit)('%s: the most it shades within 2 CSS px of a slab keeps a dark slab at 3:1', (id) => {
    const k = constant(`src/effects/${id}.wgsl`, 'SLAB_NEAR_MAX');
    for (const [name, colour] of tintsOf(id)) {
      expect(luminance(laid(id, colour, k)), `${id}: --${name} at ${k}`).toBeGreaterThanOrEqual(slabFloor);
    }
  });

  it('ink bleed: its own colour is the page’s ink, and mixed in near content at its cap it keeps that ink at 7:1', () => {
    // Ink has no tint of its own on a host page: it bleeds the page's own text, here the fixture's near-black.
    const near = constant('src/effects/ink.wgsl', 'LIGHT_NEAR_MAX');
    expect(luminance(mixLight(white, parseHex(INK), near))).toBeGreaterThanOrEqual(textFloor);
    const slab = constant('src/effects/ink.wgsl', 'SLAB_NEAR_MAX');
    expect(luminance(mixLight(white, parseHex(INK), slab))).toBeGreaterThanOrEqual(slabFloor);
  });

  it('dappled shade: its shade near text on a light ground, which the cap holds at any Strength, keeps ink at 7:1', () => {
    const near = constant('src/effects/dapple.wgsl', 'SHADE_NEAR_MAX');
    expect(read('src/effects/dapple.wgsl')).toMatch(/select\(LIGHT_NEAR_MAX, SHADE_NEAR_MAX, light\)/);
    for (const [name, colour] of tintsOf('dapple'))
      expect(luminance(laid('dapple', colour, near)), `--${name}`).toBeGreaterThanOrEqual(textFloor);
  });

  it('would catch a shade that was too deep: the far maximum of Neon breaks the text floor', () => {
    const far = constant('src/effects/neon.wgsl', 'LIGHT_FAR_MAX');
    expect(luminance(shadeLight(white, parseHex(LIGHT_TINTS['neon-warm']), far))).toBeLessThan(textFloor);
  });

  it.each(['godrays', 'caustics', 'neon'] as const)(
    '%s: the shader lays its light through `lay`, which shades on a light ground',
    (id) => {
      expect(read(`src/effects/${id}.wgsl`)).toMatch(/lay\(/);
      expect(read(`src/effects/${id}.wgsl`)).not.toMatch(/min\(u\.ground\.rgb/);
    },
  );

  it('common.wgsl: `lay` adds on a dark ground and takes (1 - tint) times the light from a light one', () => {
    const wgsl = read('src/effects/common.wgsl');
    expect(wgsl).toMatch(/fn lay\(/);
    expect(wgsl).toMatch(/u\.ground_mode/);
    expect(wgsl).toMatch(/max\(base - \(vec3f\(1\.0\) - tint\) \* k, vec3f\(0\.0\)\)/);
  });
});

describe('the still effects change the ground within the caps (plans/quiet-effects.md, criteria 8 and 12)', () => {
  // Shadows takes from the ground and Paper moves it a level or two either way; neither has a tint, so each is held here
  // by its own sum. On the brochure's dark ground a shade only darkens a ground that everything on it is paler than; on
  // white it is held as the lit effects' shade is, against the light fixture's near-black ink.
  const constant = (file: string, name: string): number => {
    const found = new RegExp(`const\\s+${name}\\s*(?::\\s*f32)?\\s*=\\s*([0-9.]+)\\s*;`).exec(read(file));
    if (!found) throw new Error(`${file} does not declare const ${name}`);
    return parseFloat(found[1]);
  };
  const ground = parseHex(tok('ground'));
  const white = parseHex('#ffffff');
  const INK = '#111111';
  const textCap = Math.min(
    ...['text', 'muted', 'accent'].map((n) => luminanceCap(tok(n), TEXT)),
    luminanceCap(tok('edge'), EDGE),
  );
  const slabCap = Math.min(...['card', 'accent', 'field'].map((n) => luminanceCap(tok(n), EDGE)));
  // White times (1 - k), as the shader does: the same as taking k of black from it.
  const shade = (c: ReturnType<typeof parseHex>, k: number) => shadeLight(c, parseHex('#000000'), k);

  it.each(['shadows', 'paper'] as const)('%s: applies both caps, through the halo of text and the slab boxes', (id) => {
    const wgsl = read(`src/effects/${id}.wgsl`);
    expect(wgsl).toMatch(/near_content\([^;]*LIGHT_NEAR_MAX, d\)/);
    expect(wgsl).toMatch(/let d = textureSampleLevel\(halo_text/);
    expect(wgsl).toMatch(/near_slab\([^;]*SLAB_NEAR_MAX/);
    expect(wgsl).toMatch(/slab_distance\(/);
  });

  it('shadows: casts nothing near text, and on the dark ground only darkens what everything on it is paler than', () => {
    expect(constant('src/effects/shadows.wgsl', 'LIGHT_NEAR_MAX')).toBe(0);
    for (const name of ['text', 'muted', 'accent', 'edge', 'card', 'field'])
      expect(luminance(parseHex(tok(name))), `--${name}`).toBeGreaterThan(luminance(ground));
  });

  it('shadows: the most it shades beside a slab on white keeps a dark slab at 3:1', () => {
    const k = constant('src/effects/shadows.wgsl', 'SLAB_NEAR_MAX');
    expect(luminance(shade(white, k))).toBeGreaterThanOrEqual(luminanceFloor(INK, EDGE));
  });

  it('paper: its most near text and beside a slab keeps the brochure under its caps and ink on white at 7:1 and 3:1', () => {
    const near = constant('src/effects/paper.wgsl', 'LIGHT_NEAR_MAX');
    const slab = constant('src/effects/paper.wgsl', 'SLAB_NEAR_MAX');
    expect(luminance(addLight(ground, white, near))).toBeLessThanOrEqual(textCap);
    expect(luminance(addLight(ground, white, slab))).toBeLessThanOrEqual(slabCap);
    expect(luminance(shade(white, near))).toBeGreaterThanOrEqual(luminanceFloor(INK, TEXT));
    expect(luminance(shade(white, slab))).toBeGreaterThanOrEqual(luminanceFloor(INK, EDGE));
  });

  it('would catch a shadow that was too deep beside a slab: its far maximum at ×2, on white, is under the floor of text', () => {
    const far = constant('src/effects/shadows.wgsl', 'SHADOW_MAX') * 2;
    expect(luminance(shade(white, far))).toBeLessThan(luminanceFloor(INK, TEXT));
  });
});
