// Reading the ground colour from the CSS: what getComputedStyle hands back for a custom property is the token's own
// text, so the parser takes the forms a stylesheet can hold it in. Pure.
import { describe, expect, it } from 'vitest';
import { parseColour } from '../src/effects/colour';

const close = (got: ReturnType<typeof parseColour>, want: [number, number, number, number]) => {
  expect(got).not.toBeNull();
  const g = got as NonNullable<typeof got>;
  expect([g.r, g.g, g.b, g.a].map((v) => Math.round(v * 1000) / 1000)).toEqual(
    want.map((v) => Math.round(v * 1000) / 1000),
  );
};

describe('parseColour', () => {
  it('reads the ground token as the tokens file writes it, with the whitespace getComputedStyle keeps', () => {
    close(parseColour(' #0c2f3a'), [12 / 255, 47 / 255, 58 / 255, 1]);
    close(parseColour('#0C2F3A\n'), [12 / 255, 47 / 255, 58 / 255, 1]);
  });

  it('reads short hex, and hex with alpha', () => {
    close(parseColour('#fff'), [1, 1, 1, 1]);
    close(parseColour('#0f08'), [0, 1, 0, 0x88 / 255]);
    close(parseColour('#ff000080'), [1, 0, 0, 128 / 255]);
  });

  it('reads rgb() and rgba() with commas, spaces, percentages and a slash alpha', () => {
    close(parseColour('rgb(12, 47, 58)'), [12 / 255, 47 / 255, 58 / 255, 1]);
    close(parseColour('rgb(12 47 58)'), [12 / 255, 47 / 255, 58 / 255, 1]);
    close(parseColour('rgba(255, 0, 0, 0.5)'), [1, 0, 0, 0.5]);
    close(parseColour('rgb(100% 0% 50% / 25%)'), [1, 0, 0.5, 0.25]);
    close(parseColour('RGB(0 0 0 / 0.5)'), [0, 0, 0, 0.5]);
  });

  it('refuses what it cannot read, rather than guessing a colour', () => {
    for (const text of [
      '',
      '  ',
      'teal',
      '#12',
      '#12345',
      '#ggg',
      'rgb(1 2)',
      'rgb(a b c)',
      'hsl(0 0% 0%)',
      'var(--x)',
    ]) {
      expect(parseColour(text), JSON.stringify(text)).toBeNull();
    }
  });

  it('clamps channels to 0..1', () => {
    close(parseColour('rgb(300, -5, 0)'), [1, 0, 0, 1]);
  });
});
