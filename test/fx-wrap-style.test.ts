// The style the wrap carries with it, so that a host page needs none of the brochure's stylesheet. It is held to the
// project's own rules: no colour literal (the ground is set from the value read, not written here), no motion, and no
// name that a host page is likely to use.
import { describe, expect, it } from 'vitest';
import { FX_ATTR, WRAP_CSS } from '../src/canvas/wrap-style';
import { colourLiterals } from './css-helpers';

describe('the wrap style', () => {
  it('holds no colour literal', () => {
    expect(colourLiterals(WRAP_CSS)).toEqual([]);
  });
  it('holds no animation, transition or smooth scrolling', () => {
    expect(WRAP_CSS).not.toMatch(/animation|transition|scroll-behavior|@keyframes/i);
  });
  it('names only prefixed attributes: no id and no class selector', () => {
    expect(WRAP_CSS).not.toMatch(/(^|[\s,{>+~])[#.][a-z_-]/i);
    expect(WRAP_CSS).toContain(`[${FX_ATTR}`);
    expect(FX_ATTR).toBe('data-htmlgpu-fx');
  });
  it('lets the masked state take the page container background away over the one written inline', () => {
    expect(WRAP_CSS).toMatch(/="masked"\][^{]*\{[^}]*background:\s*none\s*!important/);
  });
  it('holds nothing about the ground itself', () => {
    expect(WRAP_CSS).not.toMatch(/--ground|var\(/);
  });
});
