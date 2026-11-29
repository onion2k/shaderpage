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

/** A card is at least this many CSS px each way. */
export const MIN_CARD = 48;
/** A border is a rule where it is wider than this share of the root's width. */
export const RULE_SHARE = 0.6;
/** A background differs from the ground when some channel is further off than this (about 8 of 255). */
const DIFFERS = 0.03;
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
  /** The width of each border that is drawn (a style, a width and a colour that shows), else 0. */
  border: { top: number; right: number; bottom: number; left: number };
}

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const FIELDS = new Set(['input', 'select', 'textarea']);

function differs(background: Colour, ground: Colour): boolean {
  const a = background.a;
  if (a <= 0) return false;
  const over = (c: 'r' | 'g' | 'b') => background[c] * a + ground[c] * (1 - a);
  return (['r', 'g', 'b'] as const).some((c) => Math.abs(over(c) - ground[c]) > DIFFERS);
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

/**
 * The generic measure for a page, given the ground that was read. The elements read are those inside the container's
 * one child (the root), which is not itself a block.
 */
export function measureGeneric(ground: Colour): (container: HTMLElement) => Block[] {
  return (container) => {
    const site = container.firstElementChild;
    if (!(site instanceof HTMLElement)) return [];
    const at = origin(container);
    const page = (r: DOMRect): Box => ({ x: r.left - at.x, y: r.top - at.y, width: r.width, height: r.height });
    const rootWidth = site.getBoundingClientRect().width;
    const blocks: Block[] = [];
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
      const background = parseColour(style.backgroundColor);
      const facts: ElementFacts = {
        tag,
        role: el.getAttribute('role'),
        type: el instanceof HTMLInputElement ? el.type.toLowerCase() : null,
        solid: el.hasAttribute('data-fx-solid'),
        ignored,
        rect: page(rect),
        textRect,
        background: background && background.a > 0 ? background : null,
        hasImage: style.backgroundImage !== 'none',
        border: {
          top: drawn(style, 'Top'),
          right: drawn(style, 'Right'),
          bottom: drawn(style, 'Bottom'),
          left: drawn(style, 'Left'),
        },
      };
      blocks.push(...classify(facts, ground, rootWidth));
    }
    return blocks;
  };
}
