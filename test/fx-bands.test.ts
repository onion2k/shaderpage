// Bands (plans/ground-map.md, criteria 1 and 2): `decideBand` and `groundBeneath` are pure over the facts the reader
// gathers, and `classify` is given the ground beneath an element. The existing fixtures' elements are judged as before.
import { describe, expect, it } from 'vitest';
import { BAND_TALL, decideBand, groundBeneath } from '../src/fx/bands';
import { classify, type Box, type ElementFacts } from '../src/fx/measure-generic';

const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const GREY = { r: 0.8, g: 0.8, b: 0.8, a: 1 };
const DARK = { r: 0.06, g: 0.1, b: 0.14, a: 1 };
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const VIEW = 900;
const ROOT_WIDTH = 1000;
const rect = (width: number, height: number) => ({ x: 0, y: 100, width, height });
const ROOT_AREA = 2560 * 6000;
// A centred 1200 px column on a 2560 px root.
const COLUMN: Box = { x: 680, y: 0, width: 1200, height: 6000 };
const at = (y: number, height: number, over: Partial<Box> = {}): Box => ({ x: 680, y, width: 1200, height, ...over });

function facts(over: Partial<ElementFacts> = {}): ElementFacts {
  return {
    tag: 'section',
    role: null,
    type: null,
    solid: false,
    ignored: false,
    rect: at(1000, VIEW / 3),
    textRect: null,
    background: DARK,
    hasImage: false,
    radius: false,
    shadow: false,
    position: 'static',
    groundMark: false,
    parentBox: COLUMN,
    prev: null,
    next: null,
    viewHeight: VIEW,
    border: NONE,
    ...over,
  };
}
const band = (f: ElementFacts, beneath = WHITE) => decideBand(f, beneath, ROOT_AREA);

describe('decideBand', () => {
  it('BAND_TALL is a third of the view', () => expect(BAND_TALL).toBeCloseTo(1 / 3));
  it('a dark section filling a centred column, a third of the view tall, is a band', () => {
    expect(band(facts())).toBe(true);
    expect(band(facts({ rect: at(1000, VIEW / 3 - 1) }))).toBe(false);
  });
  it('a shorter section with ground above and below is not; touching a plain sibling that fills the column, it is', () => {
    const short = at(1000, 200);
    expect(band(facts({ rect: short }))).toBe(false);
    expect(band(facts({ rect: short, prev: at(900, 100) }))).toBe(true);
    expect(band(facts({ rect: short, next: at(1200, 100) }))).toBe(true);
    expect(band(facts({ rect: short, prev: at(900, 100.5) }))).toBe(true);
    expect(band(facts({ rect: short, prev: at(880, 100) }))).toBe(false);
  });
  it('a sibling that does not fill the column does not stack it', () => {
    const short = at(1000, 200);
    expect(band(facts({ rect: short, prev: at(900, 100, { width: 600 }) }))).toBe(false);
    expect(band(facts({ rect: short, prev: at(900, 100, { x: 700 }) }))).toBe(false);
  });
  it('two plain sections of different colours touching in the column are both bands', () => {
    const one = at(1000, 200);
    const two = at(1200, 200);
    expect(band(facts({ rect: one, next: two, background: DARK }))).toBe(true);
    expect(band(facts({ rect: two, prev: one, background: GREY }))).toBe(true);
  });
  it('a box that leaves 16 px of the column at its side does not fill it', () => {
    expect(band(facts({ rect: at(1000, 400, { x: 696, width: 1184 }) }))).toBe(false);
    expect(band(facts({ rect: at(1000, 400, { width: 1184 }) }))).toBe(false);
    expect(band(facts({ rect: at(1000, 400, { x: 680.8, width: 1199.2 }) }))).toBe(true);
  });
  it('a box covering half the root is a band, whatever else', () => {
    const big = { x: 100, y: 0, width: 1000, height: ROOT_AREA / 1000 / 2 };
    expect(band(facts({ rect: big }))).toBe(true);
  });
  it.each([
    ['a left border', { border: { ...NONE, left: 2 } }],
    ['a right border', { border: { ...NONE, right: 2 } }],
    ['a radius', { radius: true }],
    ['a box-shadow', { shadow: true }],
    ['a gradient', { hasImage: true }],
    ['fixed', { position: 'fixed' }],
    ['sticky', { position: 'sticky' }],
    ['absolute', { position: 'absolute' }],
    ['ignored', { ignored: true }],
    ['no background', { background: null }],
  ] as [string, Partial<ElementFacts>][])('%s stops it', (_, over) => {
    expect(band(facts(over))).toBe(false);
  });
  it('a top or bottom border does not', () => {
    expect(band(facts({ border: { ...NONE, top: 2, bottom: 2 } }))).toBe(true);
  });
  it('one 47 px tall is not, even stacked', () => {
    expect(band(facts({ rect: at(1000, 47), prev: at(900, 100) }))).toBe(false);
    expect(band(facts({ rect: at(1000, 48), prev: at(900, 100) }))).toBe(true);
  });
  it.each([
    ['h1', {}],
    ['button', {}],
    ['input', {}],
    ['select', {}],
    ['textarea', {}],
    ['hr', {}],
    ['a', { role: 'button' }],
  ] as [string, Partial<ElementFacts>][])('a %s never is', (tag, over) => {
    expect(band(facts({ tag, ...over }))).toBe(false);
  });
  it('data-fx-solid wins, even with data-fx-ground', () => {
    expect(band(facts({ solid: true }))).toBe(false);
    expect(band(facts({ solid: true, groundMark: true }))).toBe(false);
  });
  it('data-fx-ground makes a narrow, short plain box one, but not a gradient, radius, shadow or fixed one', () => {
    const small = { rect: { x: 700, y: 1000, width: 120, height: 20 }, groundMark: true };
    expect(band(facts(small))).toBe(true);
    expect(band(facts({ ...small, hasImage: true }))).toBe(false);
    expect(band(facts({ ...small, radius: true }))).toBe(false);
    expect(band(facts({ ...small, shadow: true }))).toBe(false);
    expect(band(facts({ ...small, position: 'fixed' }))).toBe(false);
  });
  it('a background the same colour as the ground beneath is not one', () => {
    expect(band(facts({ background: WHITE }))).toBe(false);
    expect(band(facts({ background: { ...WHITE, r: 0.99 } }))).toBe(false);
    expect(band(facts({ background: GREY }), GREY)).toBe(false);
    expect(band(facts({ background: WHITE }), GREY)).toBe(true);
  });
  it('a translucent colour is judged laid over the ground', () => {
    expect(band(facts({ background: { r: 0, g: 0, b: 0, a: 0.02 } }))).toBe(false);
    expect(band(facts({ background: { r: 0, g: 0, b: 0, a: 0.5 } }))).toBe(true);
  });
  it.each([
    ['1280', 1280, 800],
    ['390', 390, 844],
  ])("the fixtures' plain card, with 16 px of ground above and below, is not a band at %s", (_, width, view) => {
    // minimal.html: a `.card` in `main` (16 px padding), margin 16px 0, 80 px tall; the cards of the other fixtures
    // have a border or are narrower than their column.
    const column = { x: 16, y: 0, width: width - 32, height: 3000 };
    const card = { x: 16, y: 200, width: width - 32, height: 80 };
    const f = facts({
      tag: 'div',
      background: { r: 0.91, g: 0.933, b: 0.965, a: 1 },
      rect: card,
      parentBox: column,
      prev: { ...card, y: 100, height: 68 },
      next: { ...card, y: 296, height: 60 },
      viewHeight: view,
    });
    expect(band(f)).toBe(false);
    const bordered = facts({ ...f, border: { top: 1, right: 1, bottom: 1, left: 1 } });
    expect(band(bordered)).toBe(false);
  });
});

describe('groundBeneath', () => {
  it('is the base ground with no band above', () => {
    expect(groundBeneath([], WHITE)).toBe(WHITE);
    expect(groundBeneath([null, null], WHITE)).toBe(WHITE);
  });
  it('is the innermost band that holds the element', () => {
    expect(groundBeneath([GREY], WHITE)).toBe(GREY);
    expect(groundBeneath([GREY, null, DARK, null], WHITE)).toBe(DARK);
  });
});

describe('classify with the ground beneath', () => {
  const card = (background: ElementFacts['background']) =>
    facts({ tag: 'div', rect: { x: 40, y: 150, width: 300, height: 120 }, background });
  const kinds = (f: ElementFacts, ground: typeof WHITE) => classify(f, ground, ROOT_WIDTH).map((b) => b.kind);

  it('a white card on a grey band is a card', () => {
    expect(kinds(card(WHITE), groundBeneath([GREY], WHITE))).toEqual(['card']);
  });
  it('a grey box on a grey band is not', () => {
    expect(kinds(card(GREY), groundBeneath([GREY], WHITE))).toEqual([]);
  });
  it('a card on no band is judged as today, for the existing fixtures', () => {
    // The shapes light.html, dark.html, control.html and sheet.html make: white or pale cards on the ground, the same
    // colour as it, and a form's controls. No band holds any of them, so the ground beneath is the base ground.
    const light = { r: 0.933, g: 0.949, b: 0.969, a: 1 };
    const dark = { r: 0.059, g: 0.102, b: 0.141, a: 1 };
    const pale = { r: 0.847, g: 0.871, b: 0.902, a: 1 };
    const cases: [ElementFacts, typeof WHITE, string[]][] = [
      [card(light), WHITE, ['card']],
      [card(WHITE), WHITE, []],
      [card(pale), dark, ['card']],
      [card(dark), dark, []],
      [facts({ tag: 'button' }), WHITE, ['button']],
      [facts({ tag: 'p', background: null, rect: rect(300, 40) }), WHITE, []],
    ];
    for (const [f, ground, want] of cases) {
      expect(kinds(f, groundBeneath([], ground))).toEqual(want);
      expect(classify(f, groundBeneath([], ground), ROOT_WIDTH)).toEqual(classify(f, ground, ROOT_WIDTH));
    }
  });
});
