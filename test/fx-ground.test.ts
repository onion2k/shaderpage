// The ground the generic path reads from a host page: the computed background of the root and of each ancestor to
// `html`, laid over white. The reader only asks the browser; `decideGround` is pure over what it was told, and is held
// here. A background image or gradient cannot be drawn as one flat colour, so it says why the masked effects must not
// start. The chain is read from `html` down: the ancestors to the root, then the one child at each level that covers half
// of the root's area, which is where a wrapper's own ground (plans/covering-ground.md) is found.
import { describe, expect, it } from 'vitest';
import { decideGround, plainGroundLine, type LayerFacts } from '../src/fx/ground';

const layer = (backgroundColor: string, backgroundImage = 'none'): LayerFacts => ({ backgroundColor, backgroundImage });
/** A level below the root: `covers` says whether its box is half the root's area or more, `fixed` that it is `position: fixed`. */
const below = (backgroundColor: string, covers: boolean, extra: Partial<LayerFacts> = {}): LayerFacts => ({
  backgroundColor,
  backgroundImage: 'none',
  coversHalf: covers,
  ...extra,
});
const WHITE = 'rgb(255, 255, 255)';
const TEAL = 'rgb(0, 162, 149)';
const rgb = (g: { colour: { r: number; g: number; b: number } }) =>
  [g.colour.r, g.colour.g, g.colour.b].map((v) => Math.round(v * 255));
const CLEAR = 'rgba(0, 0, 0, 0)';
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 5);

describe('decideGround', () => {
  it('takes the own background of the root over its ancestors', () => {
    const g = decideGround([layer('rgb(0, 0, 255)'), layer('rgb(255, 0, 0)'), layer('rgb(12, 47, 58)')]);
    near(g.colour.r, 12 / 255);
    near(g.colour.g, 47 / 255);
    near(g.colour.b, 58 / 255);
    near(g.colour.a, 1);
    expect(g.blocked).toBeNull();
  });
  it('goes up to the ancestor that has one when the root has none', () => {
    const g = decideGround([layer('rgb(0, 0, 255)'), layer(CLEAR), layer(CLEAR)]);
    expect([g.colour.r, g.colour.g, g.colour.b]).toEqual([0, 0, 1]);
  });
  it('counts a ground that is transparent all the way up as white', () => {
    expect(decideGround([layer(CLEAR), layer('transparent'), layer(CLEAR)]).colour).toEqual({
      r: 1,
      g: 1,
      b: 1,
      a: 1,
    });
  });
  it('lays a translucent layer over the layers behind it, and white behind them all', () => {
    const g = decideGround([layer(CLEAR), layer('rgba(0, 0, 0, 0.5)')]);
    near(g.colour.r, 0.5);
    near(g.colour.b, 0.5);
    near(g.colour.a, 1);
    const h = decideGround([layer('rgb(255, 0, 0)'), layer('rgba(0, 0, 0, 0.5)')]);
    near(h.colour.r, 0.5);
    near(h.colour.g, 0);
  });
  it('reads the space-separated form a browser may report', () => {
    near(decideGround([layer('rgb(255 128 0 / 1)')]).colour.g, 128 / 255);
  });
  it('is blocked, with a reason that names the image, by a gradient or an image on any layer', () => {
    for (const image of ['linear-gradient(red, blue)', 'url("a.png")', 'radial-gradient(circle, red, blue)']) {
      const g = decideGround([layer(CLEAR), layer('rgb(255, 255, 255)', image)]);
      expect(g.blocked, image).toMatch(/image or gradient/);
      expect(g.blocked).toMatch(/Ripples and Rain/);
      expect(decideGround([layer('rgb(1, 2, 3)', image), layer(CLEAR)]).blocked).not.toBeNull();
    }
  });
  it('is not blocked by `none`, or by nothing said', () => {
    expect(decideGround([layer('rgb(1, 2, 3)', 'none')]).blocked).toBeNull();
    expect(decideGround([layer('rgb(1, 2, 3)', '')]).blocked).toBeNull();
  });
  it('refuses a colour it cannot read, and a chain with nothing in it', () => {
    expect(() => decideGround([layer('oklch(0.5 0.1 200)')])).toThrow(/oklch/);
    expect(() => decideGround([])).toThrow();
  });
});

describe('decideGround below the root (plans/covering-ground.md, criterion 1)', () => {
  // Each existing fixture's chain, written out: `html`, `body`, then what the walk follows from `body` (the layout div and
  // `main`, which paint nothing; the fixed header is passed over and never in the chain). The colour is the body's, as before.
  const fixtures: Record<string, { chain: LayerFacts[]; colour: number[]; blocked: boolean }> = {
    'light.html': {
      chain: [layer(CLEAR), layer(WHITE), below(CLEAR, true), below(CLEAR, true)],
      colour: [255, 255, 255],
      blocked: false,
    },
    'dark.html': {
      chain: [layer(CLEAR), layer('rgb(15, 26, 36)'), below(CLEAR, true), below(CLEAR, true)],
      colour: [15, 26, 36],
      blocked: false,
    },
    'root.html': { chain: [layer(CLEAR), layer(WHITE), below(CLEAR, true)], colour: [255, 255, 255], blocked: false },
    'control.html': {
      chain: [layer(CLEAR), layer(WHITE), below(CLEAR, true)],
      colour: [255, 255, 255],
      blocked: false,
    },
    'two.html': { chain: [layer(CLEAR), layer(WHITE), below(CLEAR, true)], colour: [255, 255, 255], blocked: false },
    'gradient.html': {
      chain: [
        layer(CLEAR),
        layer(WHITE, 'linear-gradient(rgb(255, 255, 255), rgb(204, 221, 238))'),
        below(CLEAR, true),
      ],
      colour: [255, 255, 255],
      blocked: true,
    },
  };
  for (const [name, f] of Object.entries(fixtures)) {
    it(`${name}: the colour is the one the root and its ancestors give, with no carrier`, () => {
      const g = decideGround(f.chain);
      expect(rgb(g)).toEqual(f.colour);
      expect(g.blocked !== null).toBe(f.blocked);
      expect(g.carriers).toEqual([]);
    });
  }
  it('a chain where only html and body paint is the colour it was, with no carrier', () => {
    const g = decideGround([layer(CLEAR), layer(TEAL)]);
    expect(rgb(g)).toEqual([0, 162, 149]);
    expect(g.carriers).toEqual([]);
  });
  it('a white main covering more than half under a teal body gives white, with main as the carrier', () => {
    const g = decideGround([layer(CLEAR), layer(TEAL), below(WHITE, true)]);
    expect(rgb(g)).toEqual([255, 255, 255]);
    expect(g.carriers).toEqual([2]);
    expect(g.blocked).toBeNull();
  });
  it('a child covering under half is not followed, nor is anything below it', () => {
    const g = decideGround([layer(CLEAR), layer(TEAL), below(WHITE, false), below('rgb(255, 0, 0)', true)]);
    expect(rgb(g)).toEqual([0, 162, 149]);
    expect(g.carriers).toEqual([]);
  });
  it('a translucent carrier is laid over the colour beneath, and is a carrier', () => {
    const g = decideGround([layer(CLEAR), layer('rgb(0, 0, 0)'), below('rgba(255, 255, 255, 0.5)', true)]);
    near(g.colour.r, 0.5);
    near(g.colour.b, 0.5);
    expect(g.carriers).toEqual([2]);
  });
  it('a gradient on a covering child blocks, and a transparent one is passed through to the one inside it', () => {
    expect(
      decideGround([layer(CLEAR), layer(TEAL), below(CLEAR, true, { backgroundImage: 'linear-gradient(red, blue)' })])
        .blocked,
    ).toMatch(/image or gradient/);
    const g = decideGround([layer(CLEAR), layer(TEAL), below(CLEAR, true), below(WHITE, true)]);
    expect(rgb(g)).toEqual([255, 255, 255]);
    expect(g.carriers).toEqual([3]);
  });
  it('a child under half with a gradient does not block, since it is not followed', () => {
    expect(
      decideGround([layer(CLEAR), layer(TEAL), below(WHITE, false, { backgroundImage: 'url("a.png")' })]).blocked,
    ).toBeNull();
  });
  it('a fixed child is passed over: it gives no colour and is no carrier', () => {
    const g = decideGround([layer(CLEAR), layer(TEAL), below(WHITE, true, { fixed: true })]);
    expect(rgb(g)).toEqual([0, 162, 149]);
    expect(g.carriers).toEqual([]);
  });
  it('two nested carriers: the deepest colour wins, and both are carriers', () => {
    const g = decideGround([layer(CLEAR), layer(TEAL), below('rgb(221, 221, 221)', true), below(WHITE, true)]);
    expect(rgb(g)).toEqual([255, 255, 255]);
    expect(g.carriers).toEqual([2, 3]);
  });
});

describe('plainGroundLine', () => {
  it('names the effect and says what is behind the page, as the readme words it', () => {
    expect(plainGroundLine('Godrays')).toBe(
      '[fx] Godrays needs a plain background colour; this page has a gradient or image behind it.',
    );
  });
});
