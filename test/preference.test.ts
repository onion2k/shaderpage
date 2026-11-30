import { describe, expect, it } from 'vitest';
import { onSettingChange, startsOn } from '../src/effects/preference';

describe('startsOn', () => {
  it('is off where the system asks for reduced motion, on where it does not', () => {
    expect(startsOn(true, false)).toBe(false);
    expect(startsOn(false, false)).toBe(true);
  });

  it('is on for a still effect even where the system asks for reduced motion (plans/quiet-effects.md, decision 1)', () => {
    expect(startsOn(true, true)).toBe(true);
    expect(startsOn(false, true)).toBe(true);
  });
});

describe('onSettingChange: the control follows the system setting until the visitor has used it', () => {
  it('reduce turns effects off and no-preference turns them on, while the visitor has not chosen', () => {
    for (const current of [true, false]) {
      expect(onSettingChange({ reduced: true, chosen: false, current, still: false })).toBe(false);
      expect(onSettingChange({ reduced: false, chosen: false, current, still: false })).toBe(true);
    }
  });

  it('leaves a still effect on when reduce is set, while the visitor has not chosen', () => {
    expect(onSettingChange({ reduced: true, chosen: false, current: true, still: true })).toBe(true);
    expect(onSettingChange({ reduced: false, chosen: false, current: true, still: true })).toBe(true);
  });

  it('never moves the state once the visitor has chosen, whatever the setting says', () => {
    for (const reduced of [true, false]) {
      for (const current of [true, false]) {
        for (const still of [true, false]) {
          expect(onSettingChange({ reduced, chosen: true, current, still })).toBe(current);
        }
      }
    }
  });
});
