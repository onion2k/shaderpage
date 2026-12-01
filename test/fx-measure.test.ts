// What the generic measurer makes of an element. The reader only gathers facts (a rectangle in page coordinates, the
// element's own background, which of its borders are drawn); `classify` is pure over them and is held here, with the
// table in plans/drop-in.md, part 2.
import { describe, expect, it } from 'vitest';
import { classify, MIN_CARD, RULE_SHARE, type ElementFacts } from '../src/fx/measure-generic';

const GROUND = { r: 1, g: 1, b: 1, a: 1 };
const ROOT_WIDTH = 1000;
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };

function facts(over: Partial<ElementFacts> = {}): ElementFacts {
  return {
    tag: 'div',
    role: null,
    type: null,
    solid: false,
    ignored: false,
    rect: { x: 10, y: 20, width: 200, height: 100 },
    textRect: null,
    background: null,
    hasImage: false,
    radius: false,
    shadow: false,
    parentBox: null,
    prev: null,
    next: null,
    viewHeight: 800,
    position: 'static',
    groundMark: false,
    border: NONE,
    ...over,
  };
}
const kinds = (f: ElementFacts) => classify(f, GROUND, ROOT_WIDTH).map((b) => b.kind);

describe('classify', () => {
  it.each(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])('%s is a heading, measured by its text', (tag) => {
    const text = { x: 12, y: 22, width: 90, height: 30 };
    expect(classify(facts({ tag, textRect: text }), GROUND, ROOT_WIDTH)).toEqual([{ kind: 'heading', ...text }]);
  });
  it('a heading with no text drawn is nothing', () => {
    expect(kinds(facts({ tag: 'h2', textRect: { x: 0, y: 0, width: 0, height: 0 } }))).toEqual([]);
  });
  it('a button, and a link with role=button, are buttons', () => {
    expect(kinds(facts({ tag: 'button' }))).toEqual(['button']);
    expect(kinds(facts({ tag: 'a', role: 'button' }))).toEqual(['button']);
    expect(kinds(facts({ tag: 'a' }))).toEqual([]);
  });
  it('an input, a select and a textarea are fields; a hidden input is nothing', () => {
    for (const tag of ['input', 'select', 'textarea']) expect(kinds(facts({ tag }))).toEqual(['field']);
    expect(kinds(facts({ tag: 'input', type: 'hidden' }))).toEqual([]);
  });
  it('a control is that and not also a card, though its background differs', () => {
    expect(kinds(facts({ tag: 'button', background: { r: 0, g: 0, b: 0, a: 1 } }))).toEqual(['button']);
  });
  it('an hr is a rule, as thick as it is drawn, at least a pixel', () => {
    expect(classify(facts({ tag: 'hr', rect: { x: 0, y: 50, width: 300, height: 0 } }), GROUND, ROOT_WIDTH)).toEqual([
      { kind: 'rule', x: 0, y: 50, width: 300, height: 1 },
    ]);
    expect(
      classify(facts({ tag: 'hr', rect: { x: 0, y: 50, width: 300, height: 2 } }), GROUND, ROOT_WIDTH)[0].height,
    ).toBe(2);
  });

  describe('rules from borders', () => {
    const wide = { x: 0, y: 100, width: ROOT_WIDTH * RULE_SHARE + 1, height: 80 };
    it('a drawn top border wider than 60% of the root is a rule at the element top', () => {
      expect(classify(facts({ rect: wide, border: { ...NONE, top: 2 } }), GROUND, ROOT_WIDTH)).toEqual([
        { kind: 'rule', x: 0, y: 100, width: wide.width, height: 2 },
      ]);
    });
    it('a bottom border is a rule at the element bottom', () => {
      expect(classify(facts({ rect: wide, border: { ...NONE, bottom: 3 } }), GROUND, ROOT_WIDTH)).toEqual([
        { kind: 'rule', x: 0, y: 177, width: wide.width, height: 3 },
      ]);
    });
    it('both are two rules', () => {
      expect(kinds(facts({ rect: wide, border: { ...NONE, top: 1, bottom: 1 } }))).toEqual(['rule', 'rule']);
    });
    it('exactly 60% is not wider than 60%: it is no rule, only a bordered box', () => {
      const rect = { ...wide, width: ROOT_WIDTH * RULE_SHARE };
      expect(kinds(facts({ rect, border: { ...NONE, top: 2 } }))).toEqual(['card']);
    });
    it('a box with a border all round is a card, not rules', () => {
      expect(kinds(facts({ rect: wide, border: { top: 2, right: 2, bottom: 2, left: 2 } }))).toEqual(['card']);
    });
  });

  describe('cards', () => {
    const paper = { r: 0.9, g: 0.95, b: 0.95, a: 1 };
    it('an element whose own background differs from the ground is a card', () => {
      expect(classify(facts({ background: paper }), GROUND, ROOT_WIDTH)).toEqual([
        { kind: 'card', x: 10, y: 20, width: 200, height: 100 },
      ]);
    });
    it('a background the same as the ground is not', () => {
      expect(kinds(facts({ background: GROUND }))).toEqual([]);
      expect(kinds(facts({ background: { r: 0.99, g: 1, b: 1, a: 1 } }))).toEqual([]);
    });
    it('a translucent background is judged laid over the ground', () => {
      expect(kinds(facts({ background: { r: 0, g: 0, b: 0, a: 0.01 } }))).toEqual([]);
      expect(kinds(facts({ background: { r: 0, g: 0, b: 0, a: 0.5 } }))).toEqual(['card']);
    });
    it('no background, or a clear one, is not', () => {
      expect(kinds(facts({ background: null }))).toEqual([]);
      expect(kinds(facts({ background: { r: 0, g: 0, b: 0, a: 0 } }))).toEqual([]);
    });
    it('a background image makes a card', () => {
      expect(kinds(facts({ hasImage: true }))).toEqual(['card']);
    });
    it('a visible border on any side makes a card', () => {
      expect(kinds(facts({ border: { ...NONE, left: 4 } }))).toEqual(['card']);
    });
    it('is held to at least 48 by 48 CSS px', () => {
      const small = (width: number, height: number) =>
        kinds(facts({ background: paper, rect: { x: 0, y: 0, width, height } }));
      expect(small(MIN_CARD, MIN_CARD)).toEqual(['card']);
      expect(small(MIN_CARD - 1, 200)).toEqual([]);
      expect(small(200, MIN_CARD - 1)).toEqual([]);
    });
  });

  describe('opt in and opt out', () => {
    it('data-fx-solid makes a card of an element that is none, of any size', () => {
      expect(classify(facts({ solid: true, rect: { x: 1, y: 2, width: 10, height: 10 } }), GROUND, ROOT_WIDTH)).toEqual(
        [{ kind: 'card', x: 1, y: 2, width: 10, height: 10 }],
      );
    });
    it('data-fx-solid does not change what a heading or a control already is', () => {
      expect(kinds(facts({ tag: 'button', solid: true }))).toEqual(['button']);
      expect(kinds(facts({ tag: 'h1', solid: true, textRect: { x: 0, y: 0, width: 5, height: 5 } }))).toEqual([
        'heading',
      ]);
    });
    it('an ignored element is nothing, whatever it is', () => {
      expect(kinds(facts({ ignored: true, solid: true }))).toEqual([]);
      expect(kinds(facts({ ignored: true, tag: 'button' }))).toEqual([]);
      expect(kinds(facts({ ignored: true, tag: 'hr' }))).toEqual([]);
    });
  });

  it('an element with no area is nothing', () => {
    expect(kinds(facts({ solid: true, rect: { x: 0, y: 0, width: 0, height: 50 } }))).toEqual([]);
    expect(kinds(facts({ tag: 'button', rect: { x: 0, y: 0, width: 50, height: 0 } }))).toEqual([]);
  });
});
