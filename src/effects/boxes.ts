// The page's blocks (cards, headings, the hero button, `<details>`, the form, section rules) as rectangles in page
// coordinates, turned into the lists the effects place themselves from: corners between neighbouring blocks for
// webs, tube lines for neon, fuel lines along heading tops for fire, and the rectangles themselves for the shader.
// Each list is capped as plans/shader-effects.md says, keeping the ones nearest the top of the view. main.ts
// measures the blocks; nothing here touches the page. Pure.

/**
 * What a block is. `text` is the box of a paragraph, list item, summary, label, nav link, the site name or a header button: running text,
 * which is not a slab, and which only the snow's solid grid reads (to keep its heaps one cell deep there); no web, tube
 * or flame uses it. A `heading` is not a slab for snow, water or smoke either: they meet its letters.
 * `field` is a form's input or button: a pale slab, like a card, that no web, tube or flame uses either.
 */
export type BlockKind = 'card' | 'heading' | 'button' | 'details' | 'form' | 'rule' | 'text' | 'field';

/** The code of each kind of block in the shader's `boxKinds`: a shader treats the kinds apart (solid.wgsl). */
export const BOX_KINDS: Record<BlockKind, number> = {
  card: 1,
  heading: 2,
  button: 3,
  details: 4,
  form: 5,
  rule: 6,
  text: 7,
  field: 8,
};

/** A rectangle in page coordinates, CSS pixels, with what kind of block it is. */
export interface Block {
  kind: BlockKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A web's anchor: where two neighbouring blocks face each other. */
export interface Corner {
  /** The apex, page coordinates. */
  x: number;
  y: number;
  /** The quarter the web fans into, from the apex, as a sign on each axis. */
  sx: 1 | -1;
  sy: 1 | -1;
  /** The clear space between the two blocks, CSS pixels. */
  gap: number;
  /** Indexes into the blocks given. */
  a: number;
  b: number;
}

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'rule' | 'edge' | 'outline' | 'fuel';
}

export const MAX_WEBS = 16;
export const MAX_TUBES = 6;
export const MAX_FUEL = 8;
export const MAX_BOXES = 64;

/** Blocks further apart than this are not neighbours: no web spans them, CSS pixels. */
export const WEB_REACH = 64;
/** Blocks that share less than this of a side are not neighbours either. */
export const MIN_SHARED = 16;
/** The width of a card's accent edge, from `--card-edge`, CSS pixels. */
export const CARD_EDGE = 10;

/** The `limit` items nearest the top of the view by `at`, nearest first; equal ones stay in the order given. */
function nearest<T>(items: readonly T[], at: (item: T) => number, viewTop: number, limit: number): T[] {
  return items
    .map((item, index) => ({ item, index, d: Math.abs(at(item) - viewTop) }))
    .sort((p, q) => p.d - q.d || p.index - q.index)
    .slice(0, limit)
    .map((e) => e.item);
}

/** Where the two ranges [a0, a1] and [b0, b1] overlap: its start and its length (negative when they do not). */
function shared(a0: number, a1: number, b0: number, b1: number): { start: number; length: number } {
  const start = Math.max(a0, b0);
  return { start, length: Math.min(a1, b1) - start };
}

export function corners(blocks: readonly Block[], viewTop = 0, limit = MAX_WEBS): Corner[] {
  const found: Corner[] = [];
  for (let i = 0; i < blocks.length; i++) {
    for (let j = i + 1; j < blocks.length; j++) {
      const p = blocks[i];
      const q = blocks[j];
      if (p.kind === 'rule' && q.kind === 'rule') continue;
      // Running text has no neighbours: a web hangs between blocks, not between lines.
      if (p.kind === 'text' || q.kind === 'text' || p.kind === 'field' || q.kind === 'field') continue;
      // Above and below: the one with the higher top is `a`, the gap is from its bottom to the other's top.
      const [top, bottom] = p.y <= q.y ? [i, j] : [j, i];
      const t = blocks[top];
      const b = blocks[bottom];
      const gapY = b.y - (t.y + t.height);
      const overX = shared(t.x, t.x + t.width, b.x, b.x + b.width);
      if (gapY > 0 && gapY <= WEB_REACH && overX.length >= MIN_SHARED) {
        found.push({ x: overX.start, y: t.y + t.height, sx: 1, sy: 1, gap: gapY, a: top, b: bottom });
        continue;
      }
      // Side by side.
      const [left, right] = p.x <= q.x ? [i, j] : [j, i];
      const l = blocks[left];
      const r = blocks[right];
      const gapX = r.x - (l.x + l.width);
      const overY = shared(l.y, l.y + l.height, r.y, r.y + r.height);
      if (gapX > 0 && gapX <= WEB_REACH && overY.length >= MIN_SHARED) {
        found.push({ x: l.x + l.width, y: overY.start, sx: 1, sy: 1, gap: gapX, a: left, b: right });
      }
    }
  }
  return nearest(found, (c) => c.y, viewTop, limit);
}

export function tubeLines(blocks: readonly Block[], viewTop = 0, limit = MAX_TUBES): Line[] {
  const lines: Line[] = [];
  for (const k of blocks) {
    if (k.kind === 'rule') {
      const y = k.y + k.height / 2;
      lines.push({ x1: k.x, y1: y, x2: k.x + k.width, y2: y, kind: 'rule' });
    } else if (k.kind === 'card') {
      const x = k.x + CARD_EDGE / 2;
      lines.push({ x1: x, y1: k.y, x2: x, y2: k.y + k.height, kind: 'edge' });
    } else if (k.kind === 'button') {
      const [x0, y0, x1, y1] = [k.x, k.y, k.x + k.width, k.y + k.height];
      lines.push(
        { x1: x0, y1: y0, x2: x1, y2: y0, kind: 'outline' },
        { x1: x1, y1: y0, x2: x1, y2: y1, kind: 'outline' },
        { x1: x1, y1: y1, x2: x0, y2: y1, kind: 'outline' },
        { x1: x0, y1: y1, x2: x0, y2: y0, kind: 'outline' },
      );
    }
  }
  return nearest(lines, (l) => Math.min(l.y1, l.y2), viewTop, limit);
}

export function fuelLines(blocks: readonly Block[], viewTop = 0, limit = MAX_FUEL): Line[] {
  const lines: Line[] = blocks
    .filter((k) => k.kind === 'heading')
    .map((k) => ({ x1: k.x, y1: k.y, x2: k.x + k.width, y2: k.y, kind: 'fuel' }));
  return nearest(lines, (l) => l.y1, viewTop, limit);
}

/** A rectangle as the shader is given it: with the code of what it is. */
export interface BoxValue extends Rect {
  kind: number;
}

export function uniformBoxes(blocks: readonly Block[], viewTop = 0, limit = MAX_BOXES): BoxValue[] {
  return nearest(blocks, (k) => k.y, viewTop, limit).map(({ x, y, width, height, kind }) => ({
    x,
    y,
    width,
    height,
    kind: BOX_KINDS[kind],
  }));
}
