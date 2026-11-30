// The colours the generic path hands each effect: built-in defaults (the brochure's own tokens), overridden by
// `--fx-<name>` custom properties on the root, and Rain's which is the root's own text colour.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseColour } from '../src/effects/colour';
import { TINTS } from '../src/effects/tints';
import { DEFAULT_TINTS, LIGHT_TINTS, badTintLine, decideTints, TINT_NAMES } from '../src/fx/tints';
import { contrast, parseHex } from './contrast';
import { colourTokens } from './css-helpers';

const tokens = colourTokens(readFileSync(join(import.meta.dirname, '..', 'src/styles/tokens.css'), 'utf8'));
const WHITE = { r: 1, g: 1, b: 1, a: 1 };

describe('the built-in defaults', () => {
  it('are equal to the tint tokens in tokens.css, name for name', () => {
    const named = Object.values(TINTS)
      .flatMap((t) => [t.tint, t.tint2])
      .filter((n): n is string => n !== undefined && n !== 'text');
    expect(Object.keys(DEFAULT_TINTS).sort()).toEqual([...new Set(named)].sort());
    for (const name of named) {
      expect(DEFAULT_TINTS[name].toLowerCase(), `--${name}`).toBe(tokens.get(name)?.toLowerCase());
    }
  });
  it('are colours the shaders can read', () => {
    for (const [name, text] of Object.entries(DEFAULT_TINTS)) expect(parseColour(text), name).not.toBeNull();
  });
  it('are the names a page may override: each with a --fx- prefix', () => {
    expect(TINT_NAMES).toContain('light');
    expect(TINT_NAMES).toContain('snow-glint');
    expect(TINT_NAMES).toContain('text');
  });
});

describe('decideTints', () => {
  it('with nothing set, is every effect that has tints, at its default', () => {
    const { tints, invalid } = decideTints({}, WHITE);
    expect(invalid).toEqual([]);
    expect(Object.keys(tints).sort()).toEqual(Object.keys(TINTS).sort());
    expect(tints.godrays?.tint).toEqual(parseColour(DEFAULT_TINTS.light));
    expect(tints.neon?.tint).toEqual(parseColour(DEFAULT_TINTS['neon-warm']));
    expect(tints.neon?.tint2).toEqual(parseColour(DEFAULT_TINTS['neon-cool']));
    expect(tints.snow?.tint2).toEqual(parseColour(DEFAULT_TINTS['snow-glint']));
    expect(tints.smoke?.tint2).toEqual(parseColour(DEFAULT_TINTS.smoke));
  });
  it('lets --fx-<name> replace one colour and leave the rest', () => {
    const { tints } = decideTints({ light: '#112233' }, WHITE);
    expect(tints.godrays?.tint).toEqual(parseColour('#112233'));
    expect(tints.caustics?.tint).toEqual(parseColour(DEFAULT_TINTS.caustic));
  });
  it('lets a second colour be replaced by its own name', () => {
    const { tints } = decideTints({ 'neon-cool': 'rgb(0, 255, 0)' }, WHITE);
    expect(tints.neon?.tint2).toEqual(parseColour('rgb(0, 255, 0)'));
    expect(tints.neon?.tint).toEqual(parseColour(DEFAULT_TINTS['neon-warm']));
  });
  it('makes the rain the colour of the root text', () => {
    const text = { r: 0.1, g: 0.2, b: 0.3, a: 1 };
    expect(decideTints({}, text).tints.rain?.tint).toEqual(text);
  });
  it('lets --fx-text replace the root colour for rain', () => {
    expect(decideTints({ text: '#ff0000' }, WHITE).tints.rain?.tint).toEqual(parseColour('#ff0000'));
  });
  it('falls back to white for rain where the root colour cannot be read', () => {
    expect(decideTints({}, null).tints.rain?.tint).toEqual(WHITE);
  });
  it('keeps the default for a value it cannot read, and says which', () => {
    const { tints, invalid } = decideTints({ light: 'banana', web: '' }, WHITE);
    expect(tints.godrays?.tint).toEqual(parseColour(DEFAULT_TINTS.light));
    expect(invalid).toEqual(['light']);
  });
  it('ignores a name that is not a tint', () => {
    const { invalid } = decideTints({ nothing: '#ffffff' }, WHITE);
    expect(invalid).toEqual([]);
  });
});

describe('the two sets of default tints (plans/drop-in.md, part 3)', () => {
  const light = {
    light: '#a35200',
    web: '#5b6b70',
    'neon-warm': '#c2185b',
    'neon-cool': '#00798c',
    caustic: '#00796b',
    snow: '#6b8fb3',
    'snow-glint': '#2f5f8f',
    flame: '#c84a00',
    smoke: '#6e7b80',
    water: '#0f6f8a',
    // Garden's (plans/dissolve-ink-garden.md), shown to Chris with the effect.
    moss: '#3b7a45',
    petal: '#b02e6a',
    // Dappled shade's (plans/quiet-effects.md): the sun is drawn on a dark ground and the leaf on a light one.
    sun: '#8a5a00',
    leaf: '#2f4a3a',
  };
  it("the light set is the one Chris agreed, name for name, and has the dark set's names", () => {
    expect(LIGHT_TINTS).toEqual(light);
    expect(Object.keys(LIGHT_TINTS).sort()).toEqual(Object.keys(DEFAULT_TINTS).sort());
  });
  it.each(Object.entries(DEFAULT_TINTS))('dark set: %s is at least 3:1 against --ground', (name, hex) => {
    const ground = tokens.get('ground') as string;
    expect(contrast(parseHex(hex), parseHex(ground)), `--${name} ${hex} on ${ground}`).toBeGreaterThanOrEqual(3);
  });
  it.each(Object.entries(LIGHT_TINTS))('light set: %s is at least 3:1 against white', (name, hex) => {
    expect(contrast(parseHex(hex), parseHex('#ffffff')), `--${name} ${hex}`).toBeGreaterThanOrEqual(3);
  });
  it('would catch a tint too pale for its ground', () => {
    expect(contrast(parseHex('#ffc27a'), parseHex('#ffffff'))).toBeLessThan(3);
  });
  it('ground mode 0 picks the dark set and 1 the light one', () => {
    const dark = decideTints({}, WHITE, 0).tints;
    const pale = decideTints({}, WHITE, 1).tints;
    expect(dark.godrays?.tint).toEqual(parseColour(DEFAULT_TINTS.light));
    expect(pale.godrays?.tint).toEqual(parseColour(LIGHT_TINTS.light));
    expect(pale.neon?.tint2).toEqual(parseColour(LIGHT_TINTS['neon-cool']));
    expect(pale.snow?.tint2).toEqual(parseColour(LIGHT_TINTS['snow-glint']));
    expect(pale.smoke?.tint2).toEqual(parseColour(LIGHT_TINTS.smoke));
  });
  it('a --fx-<name> override wins over either set', () => {
    for (const mode of [0, 1] as const) {
      const { tints } = decideTints({ light: '#112233' }, WHITE, mode);
      expect(tints.godrays?.tint, `mode ${mode}`).toEqual(parseColour('#112233'));
    }
  });
  it('a value that cannot be read falls back to the set the mode picks', () => {
    const { tints, invalid } = decideTints({ web: 'banana' }, WHITE, 1);
    expect(invalid).toEqual(['web']);
    expect(tints.cobwebs?.tint).toEqual(parseColour(LIGHT_TINTS.web));
  });
  it('rain with no readable text colour is white on a dark ground and black on a light one', () => {
    expect(decideTints({}, null, 0).tints.rain?.tint).toEqual(WHITE);
    expect(decideTints({}, null, 1).tints.rain?.tint).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });
});

describe('badTintLine', () => {
  it('names the property and its value, in the console’s [fx] shape', () => {
    expect(badTintLine('snow', ' lots ')).toBe(
      '[fx] --fx-snow is "lots", which is not a colour the shaders can read; the default is used.',
    );
  });
});
