import { describe, expect, it } from 'vitest';
import { BODY_BOX, pinTranslate } from '../src/canvas/wrap-style';

describe('pinTranslate', () => {
  it('cancels the scroll with no translate of the page’s own', () => {
    expect(pinTranslate('none', 0, 600)).toBe('0px 600px');
    expect(pinTranslate('', 12.345, 0)).toBe('12.35px 0px');
  });
  it('composes with one the page gave, and keeps a third value', () => {
    expect(pinTranslate('10px 5px', 0, 600)).toBe('10px calc(5px + 600px)');
    expect(pinTranslate('50%', 3, 4)).toBe('calc(50% + 3px) 4px');
    expect(pinTranslate('1px 2px 3px', 0, 0)).toBe('1px 2px 3px');
  });
});

describe('BODY_BOX', () => {
  it('names margin, padding and border on every side', () => {
    for (const side of ['top', 'right', 'bottom', 'left']) {
      for (const p of ['margin', 'padding', 'border']) {
        expect(BODY_BOX.some((n) => n.startsWith(`${p}-${side}`))).toBe(true);
      }
    }
  });
});
