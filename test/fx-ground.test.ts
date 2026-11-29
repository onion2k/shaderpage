// The ground the generic path reads from a host page: the computed background of the root and of each ancestor to
// `html`, laid over white. The reader only asks the browser; `decideGround` is pure over what it was told, and is held
// here. A background image or gradient cannot be drawn as one flat colour, so it says why the masked effects must not
// start.
import { describe, expect, it } from 'vitest';
import { decideGround, plainGroundLine, type LayerFacts } from '../src/fx/ground';

const layer = (backgroundColor: string, backgroundImage = 'none'): LayerFacts => ({ backgroundColor, backgroundImage });
const CLEAR = 'rgba(0, 0, 0, 0)';
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 5);

describe('decideGround', () => {
  it('takes the own background of the root first', () => {
    const g = decideGround([layer('rgb(12, 47, 58)'), layer('rgb(255, 0, 0)'), layer('rgb(0, 0, 255)')]);
    near(g.colour.r, 12 / 255);
    near(g.colour.g, 47 / 255);
    near(g.colour.b, 58 / 255);
    near(g.colour.a, 1);
    expect(g.blocked).toBeNull();
  });
  it('goes up to the ancestor that has one when the root has none', () => {
    const g = decideGround([layer(CLEAR), layer(CLEAR), layer('rgb(0, 0, 255)')]);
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
    const g = decideGround([layer('rgba(0, 0, 0, 0.5)'), layer(CLEAR)]);
    near(g.colour.r, 0.5);
    near(g.colour.b, 0.5);
    near(g.colour.a, 1);
    const h = decideGround([layer('rgba(0, 0, 0, 0.5)'), layer('rgb(255, 0, 0)')]);
    near(h.colour.r, 0.5);
    near(h.colour.g, 0);
  });
  it('reads the space-separated form a browser may report', () => {
    near(decideGround([layer('rgb(255 128 0 / 1)')]).colour.g, 128 / 255);
  });
  it('is blocked, with a reason that names the image, by a gradient or an image on any layer', () => {
    for (const image of ['linear-gradient(red, blue)', 'url("a.png")', 'radial-gradient(circle, red, blue)']) {
      const g = decideGround([layer('rgb(255, 255, 255)', image), layer(CLEAR)]);
      expect(g.blocked, image).toMatch(/image or gradient/);
      expect(g.blocked).toMatch(/Ripples and Rain/);
      expect(decideGround([layer(CLEAR), layer('rgb(1, 2, 3)', image)]).blocked).not.toBeNull();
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

describe('plainGroundLine', () => {
  it('names the effect and says what is behind the page, as the readme words it', () => {
    expect(plainGroundLine('Godrays')).toBe(
      '[fx] Godrays needs a plain background colour; this page has a gradient or image behind it.',
    );
  });
});
