// Which tokens each effect is handed as its colours, by name: `main.ts` reads them from the stylesheet when the page is
// wrapped, so that every colour a shader draws comes from `tokens.css` and none is written in WGSL. Kept apart from
// the catalog so that a test can hold the names against the tokens file. Pure.
import type { EffectId } from './catalog';
import type { Colour } from './colour';

/** Each effect's own colours, as read from the page. */
export type Tints = Partial<Record<EffectId, { tint: Colour; tint2?: Colour }>>;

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
};
