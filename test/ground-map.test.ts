// The ground map's rectangles (plans/ground-map.md, criterion 3): the bands in page coordinates turned into what is drawn
// in the view: culled to it, offset by the scroll, in document order, and capped with the nearest the top kept. Pure.
import { describe, expect, it } from 'vitest';
import type { Colour } from '../src/effects/colour';
import { BANDS_MAX, groundRects } from '../src/effects/ground-map';

const red: Colour = { r: 1, g: 0, b: 0, a: 1 };
const blue: Colour = { r: 0, g: 0, b: 1, a: 1 };
const band = (y: number, height: number, colour = red, x = 0, width = 1000) => ({ x, y, width, height, colour });
const view = { width: 800, height: 600 };

describe('groundRects', () => {
  it('has none where there are no bands', () => {
    expect(groundRects([], { x: 0, y: 0 }, view)).toEqual([]);
  });

  it('offsets each band by the scroll, in both directions', () => {
    const [r] = groundRects([band(900, 300, blue, 40, 500)], { x: 10, y: 500 }, view);
    expect(r).toEqual({ x: 30, y: 400, width: 500, height: 300, colour: blue });
  });

  it('leaves out a band wholly above, below, left or right of the view, and one that only touches it', () => {
    const bands = [
      band(-300, 300),
      band(600, 100),
      band(0, 100, red, 800, 50),
      band(0, 100, red, -50, 50),
      band(100, 100),
    ];
    const got = groundRects(bands, { x: 0, y: 0 }, view);
    expect(got.map((r) => r.y)).toEqual([100]);
  });

  it('keeps a band that runs past the view at either end, whole (the pass clips it)', () => {
    const got = groundRects([band(-200, 500), band(500, 400)], { x: 0, y: 0 }, view);
    expect(got.map((r) => [r.y, r.height])).toEqual([
      [-200, 500],
      [500, 400],
    ]);
  });

  it('keeps document order, a band inside a band coming after it, whatever their places', () => {
    const outer = band(0, 500, red);
    const inner = band(100, 100, blue, 100, 200);
    const later = band(50, 20, red);
    const got = groundRects([outer, inner, later], { x: 0, y: 0 }, view);
    expect(got.map((r) => r.colour)).toEqual([red, blue, red]);
    expect(got.map((r) => r.y)).toEqual([0, 100, 50]);
  });

  it('caps at BANDS_MAX, keeping the nearest the top, still in document order', () => {
    expect(BANDS_MAX).toBe(256);
    // 300 bands of 1 px, listed from the bottom of a tall view up, so that the document's first are the lowest.
    const tall = { width: 800, height: 400 };
    const bands = Array.from({ length: 300 }, (_, i) => band(299 - i, 1));
    const got = groundRects(bands, { x: 0, y: 0 }, tall);
    expect(got).toHaveLength(BANDS_MAX);
    // The 44 lowest (y 256 to 299) are the ones left out.
    expect(Math.max(...got.map((r) => r.y))).toBe(255);
    expect(got.map((r) => r.y)).toEqual(Array.from({ length: BANDS_MAX }, (_, i) => 255 - i));
  });

  it('counts a band that begins above the view as at the top, for the cap', () => {
    const tall = { width: 800, height: 1000 };
    const bands = [band(-500, 800, blue), ...Array.from({ length: 300 }, (_, i) => band(i, 1))];
    const got = groundRects(bands, { x: 0, y: 0 }, tall, 3);
    expect(got.map((r) => r.colour === blue || r.y)).toEqual([true, 0, 1]);
  });

  it('does not change what it is given', () => {
    const bands = [band(0, 100)];
    groundRects(bands, { x: 5, y: 5 }, view);
    expect(bands).toEqual([band(0, 100)]);
  });
});
