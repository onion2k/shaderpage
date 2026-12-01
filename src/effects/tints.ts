// Which tokens each effect is handed as its colours, by name: `main.ts` reads them from the stylesheet when the page is
// wrapped, so that every colour a shader draws comes from `tokens.css` and none is written in WGSL. Kept apart from
// the catalog so that a test can hold the names against the tokens file. Pure.
import type { EffectId } from './catalog';
import type { Colour } from './colour';

/** Each effect's own colours, as read from the page. */
export type Tints = Partial<
  Record<
    EffectId,
    {
      /** The colours on a dark ground (the first set), and the same on a light one: a shader picks by the ground at each pixel. */
      tint: Colour;
      tint2?: Colour;
      tintLight: Colour;
      tint2Light?: Colour;
    }
  >
>;

export interface TintTokens {
  /** The token (without its `--`) for the shader's `tint`. */
  tint: string;
  /** The token for `tint2`, where the effect has two colours. */
  tint2?: string;
}

export const TINTS: Partial<Record<EffectId, TintTokens>> = {
  godrays: { tint: 'light' },
  cobwebs: { tint: 'web' },
  neon: { tint: 'neon-warm', tint2: 'neon-cool' },
  caustics: { tint: 'caustic' },
  // The glint on a flake that catches the light is a brighter white than the flake itself.
  snow: { tint: 'snow', tint2: 'snow-glint' },
  smoke: { tint: 'flame', tint2: 'smoke' },
  water: { tint: 'water' },
  // The glint of a drop on the glass is the page's own text colour.
  rain: { tint: 'text' },
  // Ink bleeds in the colour of the content it comes from, so it has no token of its own. The text is named here because
  // it is the brightest content that bleeds onto the ground: it is what the near-content cap is held against.
  ink: { tint: 'text' },
  // Moss and stems in the one colour, petals in the other.
  garden: { tint: 'moss', tint2: 'petal' },
  // Flecks of sun on a dark ground, and the leaves' shade on a light one: the shader picks by the ground's mode.
  dapple: { tint: 'sun', tint2: 'leaf' },
};
