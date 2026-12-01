// The colours an effect is handed on a host page: the built-in defaults, which are the brochure's own tokens
// (test/fx-tints.test.ts holds them equal to tokens.css), each replaced by a `--fx-<name>` custom property set on the
// root where the page sets one. Rain's is the root's own text colour. There are two sets of defaults, and the ground's
// mode (src/effects/ground-mode.ts) picks one: the dark set is the brochure's; the light set is darker, for a ground
// that the lit effects shade. The reader asks the browser; `decideTints` is pure over what it was told.
import { parseColour, type Colour } from '../effects/colour';
import type { GroundMode } from '../effects/ground-mode';
import { TINTS, type Tints } from '../effects/tints';

/** The default of each tint token, by the token's name (`--light` is `light`), as tokens.css says it. */
export const DEFAULT_TINTS: Readonly<Record<string, string>> = {
  light: '#ffc27a',
  web: '#bfe3e0',
  'neon-warm': '#ff4d8d',
  'neon-cool': '#3fe6ff',
  caustic: '#7ff0e6',
  snow: '#f1f9ff',
  'snow-glint': '#ffffff',
  flame: '#ff8a3d',
  smoke: '#a9bcc0',
  water: '#35b6c9',
  moss: '#7fc48a',
  petal: '#ff9fc4',
  sun: '#ffd89a',
  leaf: '#a8c8b0',
};

/**
 * The defaults on a light ground (Chris, 2026-11-28), each at least 3:1 against white (test/fx-tints.test.ts). A warm
 * light is a warm shade there: the lit shaders take `1 - tint` from the ground in place of adding the tint to it.
 */
export const LIGHT_TINTS: Readonly<Record<string, string>> = {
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
  moss: '#3b7a45',
  petal: '#b02e6a',
  sun: '#8a5a00',
  leaf: '#2f4a3a',
};

/** Every name a page may set as `--fx-<name>`: the defaults', and `text` for Rain. */
export const TINT_NAMES: readonly string[] = [...Object.keys(DEFAULT_TINTS), 'text'];

const WHITE: Colour = { r: 1, g: 1, b: 1, a: 1 };
const BLACK: Colour = { r: 0, g: 0, b: 0, a: 1 };

/**
 * `custom` is each `--fx-<name>` the page set, by name, as text; an empty value is not set. `text` is the root's
 * computed `color`, or null where it could not be read (white on a dark ground, black on a light one). Both sets of
 * defaults are made, since the ground is read at each pixel (plans/ground-map.md): the dark set is `tint` and `tint2`,
 * the light set `tintLight` and `tint2Light`; a `--fx-<name>` sets both to the one colour (decision 5). `invalid` is the
 * names whose value was set and could not be read, each once.
 */
export function decideTints(
  custom: Readonly<Partial<Record<string, string>>>,
  text: Colour | null,
): { tints: Tints; invalid: string[] } {
  const invalid: string[] = [];
  const pick = (name: string, mode: GroundMode): Colour => {
    const set = custom[name]?.trim();
    if (set) {
      const parsed = parseColour(set);
      if (parsed) return parsed;
      if (mode === 0) invalid.push(name);
    }
    if (name === 'text') return text ?? (mode === 1 ? BLACK : WHITE);
    const fallback = parseColour((mode === 1 ? LIGHT_TINTS : DEFAULT_TINTS)[name]);
    if (!fallback) throw new Error(`the built-in tint ${name} is not a colour`);
    return fallback;
  };
  const tints: Tints = {};
  for (const [id, names] of Object.entries(TINTS)) {
    tints[id as keyof Tints] = {
      tint: pick(names.tint, 0),
      tint2: names.tint2 ? pick(names.tint2, 0) : undefined,
      tintLight: pick(names.tint, 1),
      tint2Light: names.tint2 ? pick(names.tint2, 1) : undefined,
    };
  }
  return { tints, invalid };
}

/** The console's line for a `--fx-<name>` whose value is not a colour. */
export function badTintLine(name: string, value: string): string {
  return `[fx] --fx-${name} is "${value.trim()}", which is not a colour the shaders can read; the default is used.`;
}

/** Reads the root's `--fx-*` properties and its text colour, and warns once of each value that is not a colour. */
export function readTints(root: HTMLElement): Tints {
  const style = getComputedStyle(root);
  const custom: Record<string, string> = {};
  for (const name of TINT_NAMES) custom[name] = style.getPropertyValue(`--fx-${name}`);
  const { tints, invalid } = decideTints(custom, parseColour(style.color));
  for (const name of invalid) {
    console.warn(badTintLine(name, custom[name]));
  }
  return tints;
}
