// What a drop-in script decides before it touches the page, said as pure functions: whether it should run at all, what
// its script tag's `data-*` attributes ask of the effect's settings, and what the page's own toggle should show. The
// DOM, the console and `window` are entry.ts's; nothing here reads them, so each rule is held by a unit test.
import type { EffectId } from '../effects/catalog';
import { startsOn } from '../effects/preference';
import { findSetting, SETTINGS } from '../effects/settings';
import { support, type Has } from '../canvas/support';

/** The attribute names that are not settings. */
export const ROOT_ATTRIBUTE = 'data-fx-root';
export const CONTROL_ATTRIBUTE = 'data-fx-control';

/** What `window.fx.state()` says, and what an `fx:state` event carries. */
export interface FxState {
  effect: EffectId;
  /** Effects are wanted on (what a toggle shows). */
  on: boolean;
  /** The page is in the canvas and drawing. */
  running: boolean;
  /** Why effects cannot run here, or null. */
  reason: string | null;
}

export type Start =
  /** Another drop-in script is already here: this one does nothing. */
  | { kind: 'guard' }
  /** This browser cannot draw the effect: the page is left as it is. */
  | { kind: 'unsupported'; reason: string }
  /** Run, starting on unless the system asks for reduced motion (the visitor's own press then moves it, as in the brochure). */
  | { kind: 'run'; on: boolean };

export interface StartFacts {
  /** `window.fx` exists already. */
  existing: boolean;
  has: Has;
  /** The system's reduced-motion setting at load. */
  reduced: boolean;
}

export function decideStart({ existing, has, reduced }: StartFacts): Start {
  if (existing) return { kind: 'guard' };
  const result = support(has);
  if (!result.ok) return { kind: 'unsupported', reason: result.reason };
  return { kind: 'run', on: startsOn(reduced) };
}

export interface Attribute {
  name: string;
  value: string;
}

export interface Parsed {
  /** Each setting named, with its value held to its range and rounded to its step. */
  values: Record<string, number>;
  /** One line for each attribute that was ignored. */
  warnings: string[];
}

/** A value held to `min` and `max` and rounded to the nearest `step` from `min`, with the float noise taken off. */
export function roundToStep(value: number, min: number, max: number, step: number): number {
  const held = Math.min(max, Math.max(min, value));
  const decimals = (String(step).split('.')[1] ?? '').length;
  const rounded = Number((min + Math.round((held - min) / step) * step).toFixed(decimals));
  return Math.min(max, Math.max(min, rounded));
}

/**
 * Reads the `data-*` attributes of a script tag for one effect: `data-<setting>` for each of its settings, and the two
 * of the drop-in's own, which are read elsewhere and are not warned of. An attribute that is not a data attribute is not
 * ours to judge; a data attribute that names no setting of this effect, or whose value is not a number, is ignored.
 */
export function parseAttributes(id: EffectId, attributes: readonly Attribute[]): Parsed {
  const values: Record<string, number> = {};
  const warnings: string[] = [];
  for (const { name, value } of attributes) {
    if (!name.startsWith('data-') || name === ROOT_ATTRIBUTE || name === CONTROL_ATTRIBUTE) continue;
    const key = name.slice('data-'.length);
    const setting = findSetting(id, key);
    if (!setting) {
      const known = SETTINGS[id].map((s) => `data-${s.name}`).join(', ');
      warnings.push(`${name} is not a setting of ${id} and was ignored (its settings: ${known}).`);
      continue;
    }
    const text = value.trim();
    const number = text === '' ? Number.NaN : Number(text);
    if (!Number.isFinite(number)) {
      warnings.push(`${name}="${value}" is not a number and was ignored.`);
      continue;
    }
    values[key] = roundToStep(number, setting.min, setting.max, setting.step);
  }
  return { values, warnings };
}

export interface ControlView {
  /** The page's toggle may be shown (`hidden` taken off), because effects can run. */
  show: boolean;
  /** `aria-pressed`: effects are on. Only where the toggle is shown. */
  pressed: boolean;
}

/** What the page's own toggle should say: shown only once effects can run, and pressed while they are wanted. */
export function controlView(state: Pick<FxState, 'on' | 'reason'>): ControlView {
  const show = state.reason === null;
  return { show, pressed: show && state.on };
}
