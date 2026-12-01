// Reads any page's blocks, as rectangles in page coordinates, for boxes.ts to turn into lists: the generic path's
// measure, where the brochure's own (src/measure.ts) knows its classes. It only reads: it never changes the page, or
// the page would be painted again for ever. The reader gathers facts about each element; `classify` is pure over
// them, and decides what the element is to the effects, with the kinds and caps the effects already have:
//   h1-h6 -> heading (the text's own width); button, a[role=button] -> button; input, select, textarea -> field;
//   hr, and a drawn top or bottom border wider than 60% of the root -> rule;
//   an element whose own background differs from the ground, or with a drawn border, at least 48 by 48 -> card.
// `[data-fx-solid]` makes a card of an element that is none of those, and `[data-fx-ignore]` leaves an element and all
// that is inside it out.
import type { Block } from '../effects/boxes';
import type { Colour } from '../effects/colour';
import { parseColour } from '../effects/colour';
import { decideBand, differs, FIELDS, groundBeneath, HEADINGS, laid, MIN_CARD, type Band } from './bands';
import { FX_ATTR } from '../canvas/wrap-style';

export { MIN_CARD };
/** A border is a rule where it is wider than this share of the root's width. */
export const RULE_SHARE = 0.6;
/** The most elements read in one measure, so that a page of many thousands cannot make one frame long. */
export const MAX_ELEMENTS = 5000;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the reader found of one element. */
export interface ElementFacts {
  /** Lower-case tag name. */
  tag: string;
  role: string | null;
  /** An input's `type`, lower case. */
  type: string | null;
  /** Has `data-fx-solid`. */
  solid: boolean;
  /** Is, or is inside, an element with `data-fx-ignore`. */
  ignored: boolean;
  /** The border box, in page coordinates. */
  rect: Box;
  /** A heading's text, in page coordinates. */
  textRect: Box | null;
  /** The element's own computed background colour, or null for none. */
  background: Colour | null;
  /** Has a background image or gradient. */
  hasImage: boolean;
  /** The computed `border-radius` of any corner is more than 0. */
  radius: boolean;
  /** Has a `box-shadow`. */
  shadow: boolean;
  /** The computed `position`. */
  position: string;
  /** The parent's content box (inside its border and padding), in page coordinates; null with no parent in the root. */
  parentBox: Box | null;
  /** The border box of the previous and the next sibling element that is laid out, or null. */
  prev: Box | null;
  next: Box | null;
  /** The height of the view (the scrolling element), in CSS px. */
  viewHeight: number;
  /** Has `data-fx-ground`: a band, of any size, if it has a plain colour. */
  groundMark: boolean;
  /** The width of each border that is drawn (a style, a width and a colour that shows), else 0. */
  border: { top: number; right: number; bottom: number; left: number };
}

const has = (r: Box) => r.width > 0 && r.height > 0;
const block = (kind: Block['kind'], r: Box): Block => ({ kind, x: r.x, y: r.y, width: r.width, height: r.height });

export function classify(facts: ElementFacts, ground: Colour, rootWidth: number): Block[] {
  if (facts.ignored) return [];
  const { tag, rect, border } = facts;
  if (HEADINGS.has(tag)) return facts.textRect && has(facts.textRect) ? [block('heading', facts.textRect)] : [];
  if (!has(rect) && tag !== 'hr') return [];
  if (tag === 'button' || (tag === 'a' && facts.role === 'button')) return [block('button', rect)];
  if (FIELDS.has(tag)) return facts.type === 'hidden' ? [] : [block('field', rect)];
  if (tag === 'hr') {
    if (rect.width <= 0) return [];
    return [{ kind: 'rule', x: rect.x, y: rect.y, width: rect.width, height: Math.max(1, rect.height) }];
  }

  const out: Block[] = [];
  const open = border.left === 0 && border.right === 0;
  // A rule is a line across, not the edge of a box: a border on every side is a card's.
  if (open && rect.width > rootWidth * RULE_SHARE) {
    if (border.top > 0) out.push({ kind: 'rule', x: rect.x, y: rect.y, width: rect.width, height: border.top });
    if (border.bottom > 0) {
      out.push({
        kind: 'rule',
        x: rect.x,
        y: rect.y + rect.height - border.bottom,
        width: rect.width,
        height: border.bottom,
      });
    }
  }
  const bordered = border.top > 0 || border.right > 0 || border.bottom > 0 || border.left > 0;
  const own = facts.hasImage || (facts.background !== null && differs(facts.background, ground));
  const big = rect.width >= MIN_CARD && rect.height >= MIN_CARD;
  // A box with only a top or bottom border across the page is a rule above, and a card only if it has a ground of its own.
  const edgeOnly = open && rect.width > rootWidth * RULE_SHARE && !own;
  if (facts.solid || (big && (own || (bordered && !edgeOnly)))) out.push(block('card', rect));
  return out;
}

// Elements that hold no layout of their own to read.
const SKIP = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'head', 'title', 'br', 'wbr', 'area']);

const RADII = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
];

const origin = (container: HTMLElement) => {
  const r = container.getBoundingClientRect();
  return { x: r.left - container.scrollLeft, y: r.top - container.scrollTop };
};

function drawn(style: CSSStyleDeclaration, side: 'Top' | 'Right' | 'Bottom' | 'Left'): number {
  const kind = style.getPropertyValue(`border-${side.toLowerCase()}-style`);
  if (kind === 'none' || kind === 'hidden') return 0;
  const width = parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`));
  if (!(width > 0)) return 0;
  const colour = parseColour(style.getPropertyValue(`border-${side.toLowerCase()}-color`));
  return colour && colour.a <= 0 ? 0 : width;
}

/** What one measure found: the blocks, and the bands of colour (in document order, so an inner one after its outer). */
export interface Measured {
  blocks: Block[];
  bands: Band[];
}

/**
 * The generic measure for a page, given the base ground that was read. The elements read are those inside the
 * container's one child (the root), which is not itself a block. Each element is judged against the ground beneath it:
 * the innermost band that holds it, else the base. A marked band's computed background is transparent (the sheet
 * clears it), so the colour it had is kept by element between measures. The covering walk's carriers are marked before the
 * first measure, so their colours, read by the walk, are handed in as `carriers` to start what is kept (a grey wrapper
 * round a white sheet is then a band in its own grey).
 */
export function measureGeneric(
  ground: Colour,
  carriers: readonly { el: HTMLElement; colour: Colour }[] = [],
): (container: HTMLElement) => Measured {
  const kept = new WeakMap<HTMLElement, Colour>();
  for (const c of carriers) kept.set(c.el, c.colour);
  return (container) => {
    const site = container.firstElementChild;
    if (!(site instanceof HTMLElement)) return { blocks: [], bands: [] };
    const at = origin(container);
    const page = (r: DOMRect): Box => ({ x: r.left - at.x, y: r.top - at.y, width: r.width, height: r.height });
    const siteRect = site.getBoundingClientRect();
    const rootWidth = siteRect.width;
    const viewHeight = container.clientHeight;
    const parents = new Map<HTMLElement, Box>();
    const parentBox = (p: HTMLElement | null): Box | null => {
      if (!p) return null;
      let box = parents.get(p);
      if (!box) {
        const s = getComputedStyle(p);
        const n = (k: string) => parseFloat(s.getPropertyValue(k)) || 0;
        const r = page(p.getBoundingClientRect());
        const l = n('border-left-width') + n('padding-left');
        const t = n('border-top-width') + n('padding-top');
        box = {
          x: r.x + l,
          y: r.y + t,
          width: r.width - l - n('border-right-width') - n('padding-right'),
          height: r.height - t - n('border-bottom-width') - n('padding-bottom'),
        };
        parents.set(p, box);
      }
      return box;
    };
    const sibling = (el: HTMLElement, way: 'previousElementSibling' | 'nextElementSibling'): Box | null => {
      for (let s = el[way]; s; s = s[way]) {
        if (SKIP.has(s.localName)) continue;
        const r = page(s.getBoundingClientRect());
        if (r.width > 0 && r.height > 0) return r;
      }
      return null;
    };
    const rootArea = rootWidth * siteRect.height;
    const blocks: Block[] = [];
    const bands: Band[] = [];
    const isBand = new WeakMap<HTMLElement, Colour>();
    const elements = site.querySelectorAll('*');
    const count = Math.min(elements.length, MAX_ELEMENTS);
    for (let i = 0; i < count; i++) {
      const el = elements[i];
      if (!(el instanceof HTMLElement)) continue;
      const tag = el.localName;
      if (SKIP.has(tag)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      const ignored = el.closest('[data-fx-ignore]') !== null;
      let textRect: Box | null = null;
      if (!ignored && HEADINGS.has(tag)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        textRect = page(range.getBoundingClientRect());
      }
      // A marked element reads transparent: the colour it had is the one kept.
      const marked = el.getAttribute(FX_ATTR) === 'ground';
      const read = parseColour(style.backgroundColor);
      const background = marked ? (kept.get(el) ?? null) : read && read.a > 0 ? read : null;
      const facts: ElementFacts = {
        tag,
        role: el.getAttribute('role'),
        type: el instanceof HTMLInputElement ? el.type.toLowerCase() : null,
        solid: el.hasAttribute('data-fx-solid'),
        ignored,
        rect: page(rect),
        textRect,
        background,
        hasImage: style.backgroundImage !== 'none',
        radius: RADII.some((side) => parseFloat(style.getPropertyValue(side)) > 0),
        shadow: style.boxShadow !== 'none',
        position: style.position,
        parentBox: parentBox(el.parentElement),
        prev: sibling(el, 'previousElementSibling'),
        next: sibling(el, 'nextElementSibling'),
        viewHeight,
        groundMark: el.hasAttribute('data-fx-ground'),
        border: {
          top: drawn(style, 'Top'),
          right: drawn(style, 'Right'),
          bottom: drawn(style, 'Bottom'),
          left: drawn(style, 'Left'),
        },
      };
      const chain: (Colour | null)[] = [];
      for (let p = el.parentElement; p && p !== container; p = p.parentElement) chain.unshift(isBand.get(p) ?? null);
      const beneath = groundBeneath(chain, ground);
      let out = classify(facts, beneath, rootWidth);
      if (!ignored && decideBand(facts, beneath, rootArea) && background) {
        const colour = laid(background, beneath);
        kept.set(el, background);
        isBand.set(el, colour);
        bands.push({ ...facts.rect, colour, el });
        // A band is ground, not a slab: its own rules (a drawn border) stay.
        out = out.filter((b) => b.kind !== 'card');
      }
      blocks.push(...out);
    }
    return { blocks, bands };
  };
}
