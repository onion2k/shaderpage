// Reads the page's blocks off the laid-out page, as rectangles in page coordinates, for boxes.ts to turn into lists.
// A block's place is measured against the scrolling container, plus how far it is scrolled, so that it does not
// move as the page does. It only reads: it never changes the page, or the page would be painted again for ever.
import type { Block, BlockKind } from './effects/boxes';

const BLOCKS: [string, BlockKind][] = [
  ['.card', 'card'],
  ['h1, h2, h3', 'heading'],
  ['.button', 'button'],
  ['details', 'details'],
  ['#hello-form', 'form'],
];

/** The elements that carry a section rule, and which of their sides it is. */
const RULES: [string, 'top' | 'bottom'][] = [
  ['.top', 'bottom'],
  ['main > section', 'top'],
  ['footer', 'top'],
];

export function measureBlocks(container: HTMLElement): Block[] {
  const origin = container.getBoundingClientRect();
  const at = (r: DOMRect, kind: BlockKind, height = r.height, top = r.top): Block => ({
    kind,
    x: r.left - origin.left + container.scrollLeft,
    y: top - origin.top + container.scrollTop,
    width: r.width,
    height,
  });

  const blocks: Block[] = [];
  for (const [selector, kind] of BLOCKS) {
    for (const el of Array.from(container.querySelectorAll(selector))) {
      let rect = el.getBoundingClientRect();
      if (kind === 'heading') {
        // The text's own width, not the block's: fire runs along the words.
        const range = document.createRange();
        range.selectNodeContents(el);
        rect = range.getBoundingClientRect();
      }
      if (rect.width > 0 && rect.height > 0) blocks.push(at(rect, kind));
    }
  }
  for (const [selector, side] of RULES) {
    for (const el of Array.from(container.querySelectorAll(selector))) {
      const rect = el.getBoundingClientRect();
      const width = parseFloat(getComputedStyle(el)[side === 'top' ? 'borderTopWidth' : 'borderBottomWidth']);
      if (rect.width > 0 && width > 0)
        blocks.push(at(rect, 'rule', width, side === 'top' ? rect.top : rect.bottom - width));
    }
  }
  // A form's fields and its button: pale slabs, like a card, that the light is not held back from as it is from type.
  for (const el of Array.from(container.querySelectorAll('#hello-form input, #hello-form button'))) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) blocks.push(at(rect, 'field'));
  }
  // Running text, last, so that the indexes of every other block stay as they were: the box of each paragraph, list
  // item (a card is a block already), summary, label, the nav, the site name and the header's two buttons. No shader reads these now (snow's
  // one-cell-deep rule for body text went with its falling-sand grid); they stay so that the uniform boxes of every effect are as they were.
  for (const el of Array.from(
    container.querySelectorAll('p, li:not(.card), summary, label, nav a, .top .name, .top button'),
  )) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) blocks.push(at(rect, 'text'));
  }
  return blocks;
}
