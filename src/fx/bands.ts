// Bands: the full-width blocks of plain colour on a page (a dark hero on a white page), which are ground in their own
// colour and not cards (plans/ground-map.md). Pure: `measureGeneric` gathers the facts and keeps the colours, and the
// decisions are here, table-tested. Nothing here reads the page.
import type { Colour } from '../effects/colour';
import type { Box, ElementFacts } from './measure-generic';

/** A card, and a band, are at least this many CSS px tall (and a card this wide). */
export const MIN_CARD = 48;
/** A band is tall where it is at least this share of the view's height... */
export const BAND_TALL = 1 / 3;
/** ...or covers at least this share of the root's area (the covering walk's rule, `COVERS` in ground.ts). */
export const BAND_AREA = 0.5;
/** A box fills its column, and touches a sibling, within this many CSS px. */
export const FIT = 1;
/** A background differs from the ground when some channel is further off than this (about 8 of 255). */
const DIFFERS = 0.03;

export const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
export const FIELDS = new Set(['input', 'select', 'textarea']);

/** Whether a background colour shows against a ground. */
export function differs(background: Colour, ground: Colour): boolean {
  const a = background.a;
  if (a <= 0) return false;
  const over = (c: 'r' | 'g' | 'b') => background[c] * a + ground[c] * (1 - a);
  return (['r', 'g', 'b'] as const).some((c) => Math.abs(over(c) - ground[c]) > DIFFERS);
}

/** A band: an element that paints a plain colour as the ground of what is inside it. In page coordinates, opaque. */
export interface Band extends Box {
  colour: Colour;
  el: HTMLElement;
}

/** The colour a background shows as when laid over a ground, opaque. */
export function laid(background: Colour, ground: Colour): Colour {
  const a = background.a;
  const mix = (c: 'r' | 'g' | 'b') => background[c] * a + ground[c] * (1 - a);
  return { r: mix('r'), g: mix('g'), b: mix('b'), a: 1 };
}

const isControl = (f: ElementFacts) =>
  HEADINGS.has(f.tag) ||
  FIELDS.has(f.tag) ||
  f.tag === 'button' ||
  f.tag === 'hr' ||
  (f.tag === 'a' && f.role === 'button');

const fills = (r: Box, column: Box) =>
  Math.abs(r.x - column.x) <= FIT && Math.abs(r.x + r.width - (column.x + column.width)) <= FIT;

/**
 * Whether an element is a band, given the ground beneath it (the innermost band that holds it, else the base ground) and
 * the root's area. A band paints a plain colour that differs from the ground, fills its column, is in the flow and at
 * least `MIN_CARD` tall, and is either tall (`BAND_TALL` of the view) or stacked against a sibling that fills the
 * column too; a box covering half the root is one whatever else. `data-fx-solid` makes a card and wins;
 * `data-fx-ground` skips the column, height and stacking tests and needs only a plain colour.
 */
export function decideBand(facts: ElementFacts, beneath: Colour, rootArea: number): boolean {
  if (facts.ignored || facts.solid || isControl(facts)) return false;
  const { rect, background, border } = facts;
  if (!background || background.a <= 0 || facts.hasImage || facts.radius || facts.shadow) return false;
  if (facts.position === 'fixed' || facts.position === 'sticky') return false;
  if (!(rect.width > 0 && rect.height > 0)) return false;
  if (!differs(background, beneath)) return false;
  if (facts.groundMark) return true;
  if (facts.position === 'absolute' || border.left > 0 || border.right > 0) return false;
  if (rect.width * rect.height >= rootArea * BAND_AREA) return true;
  const column = facts.parentBox;
  if (rect.height < MIN_CARD || !column || !fills(rect, column)) return false;
  if (rect.height >= facts.viewHeight * BAND_TALL) return true;
  const { prev, next } = facts;
  return (
    (prev !== null && rect.y - (prev.y + prev.height) <= FIT && fills(prev, column)) ||
    (next !== null && next.y - (rect.y + rect.height) <= FIT && fills(next, column))
  );
}

/**
 * The ground beneath an element: the colour of the innermost band that holds it, else the base ground. `ancestors` is
 * what each element that holds it is, outermost first: its band's colour, or null where it is no band.
 */
export function groundBeneath(ancestors: readonly (Colour | null)[], base: Colour): Colour {
  for (let i = ancestors.length - 1; i >= 0; i--) {
    const c = ancestors[i];
    if (c) return c;
  }
  return base;
}
