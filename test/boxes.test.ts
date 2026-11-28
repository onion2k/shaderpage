// boxes.ts: the page's measured blocks, in page coordinates, turned into the lists the effects place themselves from
// (plans/shader-effects.md, "Boxes"). Pure: rectangles in, lists out, no page.
import { describe, expect, it } from 'vitest';
import {
  BOX_KINDS,
  MAX_BOXES,
  MAX_FUEL,
  MAX_TUBES,
  MAX_WEBS,
  corners,
  fuelLines,
  tubeLines,
  uniformBoxes,
  type Block,
} from '../src/effects/boxes';

const block = (kind: Block['kind'], x: number, y: number, width: number, height: number): Block => ({
  kind,
  x,
  y,
  width,
  height,
});

/** `n` cards stacked in one column with a gap of 10 between each: n - 1 neighbouring pairs, a corner for each. */
const column = (n: number): Block[] => Array.from({ length: n }, (_, i) => block('card', 0, i * 110, 300, 100));

describe('corners', () => {
  it('puts one where two cards side by side face each other, at the top of the gap', () => {
    const found = corners([block('card', 0, 0, 200, 100), block('card', 224, 0, 200, 100)]);
    expect(found).toEqual([{ x: 200, y: 0, sx: 1, sy: 1, gap: 24, a: 0, b: 1 }]);
  });

  it('puts one where a block sits above another, at the left of what they share', () => {
    const found = corners([block('heading', 20, 0, 400, 40), block('card', 0, 56, 200, 100)]);
    expect(found).toEqual([{ x: 20, y: 40, sx: 1, sy: 1, gap: 16, a: 0, b: 1 }]);
  });

  it('finds a section rule as a neighbour of what sits under it', () => {
    const found = corners([block('rule', 0, 0, 1000, 2), block('heading', 32, 50, 300, 40)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ x: 32, y: 2, gap: 48 });
  });

  it('finds nothing for two rules, two blocks too far apart, or two that barely overlap', () => {
    expect(corners([block('rule', 0, 0, 1000, 2), block('rule', 0, 100, 1000, 2)])).toEqual([]);
    expect(corners([block('card', 0, 0, 200, 100), block('card', 300, 0, 200, 100)])).toEqual([]);
    expect(corners([block('card', 0, 0, 200, 100), block('card', 224, 92, 200, 100)])).toEqual([]);
  });

  it('finds nothing for a block inside another, or two that touch or overlap', () => {
    expect(corners([block('card', 0, 0, 300, 200), block('heading', 20, 20, 200, 30)])).toEqual([]);
    expect(corners([block('card', 0, 0, 200, 100), block('card', 200, 0, 200, 100)])).toEqual([]);
    expect(corners([block('card', 0, 0, 200, 100), block('card', 100, 50, 200, 100)])).toEqual([]);
  });

  it('is the same whichever order the blocks are listed in, apart from the indexes', () => {
    const a = block('card', 0, 0, 200, 100);
    const b = block('card', 224, 0, 200, 100);
    const forward = corners([a, b]);
    const reverse = corners([b, a]);
    expect(reverse).toHaveLength(1);
    expect({ ...reverse[0], a: 0, b: 0 }).toEqual({ ...forward[0], a: 0, b: 0 });
    expect(blocksOf(reverse[0], [b, a])).toEqual(blocksOf(forward[0], [a, b]));
  });

  it('keeps at most MAX_WEBS, and the ones nearest the top of the view', () => {
    const blocks = column(30);
    expect(corners(blocks)).toHaveLength(MAX_WEBS);
    expect(MAX_WEBS).toBe(16);
    const viewTop = 1500;
    const kept = corners(blocks, viewTop);
    expect(kept).toHaveLength(MAX_WEBS);
    const all = corners(blocks, viewTop, Infinity);
    expect(all).toHaveLength(29);
    const far = Math.max(...kept.map((c) => Math.abs(c.y - viewTop)));
    const keptKeys = new Set(kept.map((c) => JSON.stringify(c)));
    const dropped = all.filter((c) => !keptKeys.has(JSON.stringify(c)));
    expect(dropped).toHaveLength(13);
    for (const c of dropped) expect(Math.abs(c.y - viewTop)).toBeGreaterThanOrEqual(far);
  });

  it('does not change what it is given, and gives the same answer twice', () => {
    const blocks = column(5);
    const copy = structuredClone(blocks);
    const first = corners(blocks);
    expect(blocks).toEqual(copy);
    expect(corners(blocks)).toEqual(first);
  });

  it('gives nothing for no blocks or one', () => {
    expect(corners([])).toEqual([]);
    expect(corners([block('card', 0, 0, 10, 10)])).toEqual([]);
  });
});

function blocksOf(c: { a: number; b: number }, list: Block[]): Block[] {
  return [list[c.a], list[c.b]].sort((p, q) => p.x - q.x);
}

describe('tubeLines', () => {
  it('runs one along the middle of a section rule, its full width', () => {
    expect(tubeLines([block('rule', 0, 100, 1000, 2)])).toEqual([{ x1: 0, y1: 101, x2: 1000, y2: 101, kind: 'rule' }]);
  });

  it('runs one down the accent edge of a card, which is 10 wide', () => {
    expect(tubeLines([block('card', 40, 200, 300, 120)])).toEqual([{ x1: 45, y1: 200, x2: 45, y2: 320, kind: 'edge' }]);
  });

  it('runs four round the outline of the button', () => {
    const lines = tubeLines([block('button', 10, 20, 200, 50)]);
    expect(lines).toHaveLength(4);
    expect(lines.every((l) => l.kind === 'outline')).toBe(true);
    const xs = lines.flatMap((l) => [l.x1, l.x2]);
    const ys = lines.flatMap((l) => [l.y1, l.y2]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([10, 210, 20, 70]);
  });

  it('ignores headings, details and the form', () => {
    expect(
      tubeLines([block('heading', 0, 0, 100, 30), block('details', 0, 50, 300, 50), block('form', 0, 120, 300, 80)]),
    ).toEqual([]);
  });

  it('keeps at most MAX_TUBES, the ones nearest the top of the view', () => {
    expect(MAX_TUBES).toBe(6);
    const rules = Array.from({ length: 10 }, (_, i) => block('rule', 0, i * 300, 1000, 2));
    const kept = tubeLines(rules, 1200);
    expect(kept).toHaveLength(6);
    const far = Math.max(...kept.map((l) => Math.abs(l.y1 - 1200)));
    const all = tubeLines(rules, 1200, Infinity);
    expect(all).toHaveLength(10);
    const keptKeys = new Set(kept.map((l) => JSON.stringify(l)));
    for (const l of all.filter((x) => !keptKeys.has(JSON.stringify(x))))
      expect(Math.abs(l.y1 - 1200)).toBeGreaterThanOrEqual(far);
  });
});

describe('fuelLines', () => {
  it('runs one along the top of each heading, its width', () => {
    expect(fuelLines([block('heading', 32, 80, 300, 40), block('card', 0, 0, 10, 10)])).toEqual([
      { x1: 32, y1: 80, x2: 332, y2: 80, kind: 'fuel' },
    ]);
  });

  it('keeps at most MAX_FUEL, the ones nearest the top of the view', () => {
    expect(MAX_FUEL).toBe(8);
    const headings = Array.from({ length: 12 }, (_, i) => block('heading', 0, i * 200, 300, 40));
    const kept = fuelLines(headings, 0);
    expect(kept).toHaveLength(8);
    expect(Math.max(...kept.map((l) => l.y1))).toBe(1400);
    expect(fuelLines(headings, 2200).map((l) => l.y1)).toContain(2200);
  });
});

describe('text blocks', () => {
  it('are no neighbours of anything: no web hangs between a paragraph and a card', () => {
    expect(corners([block('card', 0, 0, 200, 100), block('text', 0, 110, 200, 60)])).toEqual([]);
    expect(corners([block('text', 0, 0, 200, 100), block('text', 224, 0, 200, 100)])).toEqual([]);
  });

  it('are no fuel and no tube', () => {
    expect(fuelLines([block('text', 0, 0, 200, 100)])).toEqual([]);
    expect(tubeLines([block('text', 0, 0, 200, 100)])).toEqual([]);
  });

  it('and a form’s fields are none either: a web hangs between cards and the like, not between a label and an input', () => {
    expect(corners([block('field', 0, 0, 200, 40), block('field', 0, 50, 200, 40)])).toEqual([]);
    expect(corners([block('card', 0, 0, 200, 100), block('field', 0, 110, 200, 40)])).toEqual([]);
    expect(tubeLines([block('field', 0, 0, 200, 40)])).toEqual([]);
  });
});

describe('uniformBoxes', () => {
  it('lists the rectangles of every block, in page coordinates', () => {
    expect(uniformBoxes([block('card', 1, 2, 3, 4), block('rule', 5, 6, 7, 8)])).toEqual([
      { x: 1, y: 2, width: 3, height: 4, kind: BOX_KINDS.card },
      { x: 5, y: 6, width: 7, height: 8, kind: BOX_KINDS.rule },
    ]);
  });

  it('says what each box is, with a code of its own for every kind of block, so that a shader can treat them apart', () => {
    const kinds = ['card', 'heading', 'button', 'details', 'form', 'rule', 'text', 'field'] as const;
    const codes = kinds.map((k) => BOX_KINDS[k]);
    expect(new Set(codes).size).toBe(kinds.length);
    expect(codes.every((c) => Number.isInteger(c) && c >= 1)).toBe(true);
    expect(uniformBoxes(kinds.map((k, i) => block(k, 0, i * 10, 5, 5))).map((b) => b.kind)).toEqual(codes);
  });

  it('holds 64 boxes: the page’s blocks and the boxes of its running text', () => {
    expect(MAX_BOXES).toBe(64);
  });

  it('keeps at most MAX_BOXES, the ones nearest the top of the view', () => {
    const many = Array.from({ length: MAX_BOXES + 10 }, (_, i) => block('card', 0, i * 100, 50, 50));
    expect(uniformBoxes(many)).toHaveLength(MAX_BOXES);
    expect(uniformBoxes(many)[0].y).toBe(0);
    expect(uniformBoxes(many, 4000).map((b) => b.y)).toContain(4000);
  });
});
