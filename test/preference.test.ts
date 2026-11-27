import { describe, expect, it } from 'vitest';
import { onSettingChange, startsOn } from '../src/effects/preference';

describe('startsOn', () => {
  it('is off where the system asks for reduced motion, on where it does not', () => {
    expect(startsOn(true)).toBe(false);
    expect(startsOn(false)).toBe(true);
  });
});

describe('onSettingChange: the control follows the system setting until the visitor has used it', () => {
  it('reduce turns effects off and no-preference turns them on, while the visitor has not chosen', () => {
    for (const current of [true, false]) {
      expect(onSettingChange({ reduced: true, chosen: false, current })).toBe(false);
      expect(onSettingChange({ reduced: false, chosen: false, current })).toBe(true);
    }
  });

  it('never moves the state once the visitor has chosen, whatever the setting says', () => {
    for (const reduced of [true, false]) {
      for (const current of [true, false]) {
        expect(onSettingChange({ reduced, chosen: true, current })).toBe(current);
      }
    }
  });
});
