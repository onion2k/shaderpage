// What the effects state should be, given the system's reduced-motion setting and whether the visitor has used the
// control themself. Pure: main.ts reads the setting and the control and acts on the answer. Without the second rule a
// visitor who turned effects on in a reduced-motion system would have them switched off again by the next change of
// setting.

/**
 * Effects start on unless the system asks for reduced motion. A still effect (Shadows, Paper) has no motion of its own,
 * so it starts on either way (plans/quiet-effects.md, decision 1).
 */
export function startsOn(reduced: boolean, still: boolean): boolean {
  return !reduced || still;
}

export interface SettingChange {
  /** The system now asks for reduced motion. */
  reduced: boolean;
  /** The visitor has pressed the control at least once. */
  chosen: boolean;
  /** Whether effects are wanted now. */
  current: boolean;
  /** The effect chosen has no motion of its own. */
  still: boolean;
}

/** The state wanted after the setting changes: the system's, until the visitor has chosen, and then the visitor's. */
export function onSettingChange({ reduced, chosen, current, still }: SettingChange): boolean {
  return chosen ? current : startsOn(reduced, still);
}
