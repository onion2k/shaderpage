// Criterion 12: every text and ground pairing the page uses is at least 7:1, and every control edge and focus ring
// at least 3:1. The table below is the page's pairings, said once; a colour the page starts using has to be added
// here, and the page may not hold a colour literal outside the tokens. The shader moves pixels and never changes
// their colour, so what holds for the tokens holds for the page while an effect runs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, parseHex } from './contrast';

const ROOT = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

/** Custom properties of the tokens file that are colours, by name (`--ground` is `ground`), with `var()` followed. */
export function colourTokens(css: string): Map<string, string> {
  const raw = new Map<string, string>();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([\w-]+)\s*:\s*([^;}]+)[;}]/g)) {
    raw.set(m[1], m[2].trim());
  }
  const out = new Map<string, string>();
  for (const [name, value] of raw) {
    let v = value;
    for (let hops = 0; hops < 5; hops++) {
      const ref = /^var\(\s*--([\w-]+)\s*\)$/.exec(v);
      if (!ref) break;
      v = raw.get(ref[1]) ?? v;
    }
    if (/^#[0-9a-f]{6}$/i.test(v)) out.set(name, v);
  }
  return out;
}

/** A colour written out in a file other than the tokens: hex, a colour function or a named colour. */
export function colourLiterals(source: string): string[] {
  const named =
    'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|aqua|lime|maroon|olive|fuchsia|brown|gold|cyan|magenta|beige|ivory|tan|coral|salmon|crimson|indigo|violet';
  const re = new RegExp(
    `#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\\(|(?:^|[\\s:,(])(?:${named})(?=[\\s;,)!}]|$)`,
    'gi',
  );
  return [...source.matchAll(re)].map((m) => m[0].trim());
}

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
  it('no colour is a token that no pairing and no stylesheet uses', () => {
    const site = read('src/styles/site.css');
    const named = new Set(PAIRINGS.flatMap((p) => [p.fg, p.bg]));
    for (const name of tokens.keys()) {
      expect(named.has(name) || site.includes(`var(--${name})`), `--${name} is unused`).toBe(true);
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
