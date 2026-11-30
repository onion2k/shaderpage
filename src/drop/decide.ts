// What a drop-in script decides before it touches the page, said as pure functions: whether it should run at all, what
// its script tag's `data-*` attributes ask of the effect's settings, and what the page's own toggle should show. The
// DOM, the console and `window` are entry.ts's; nothing here reads them, so each rule is held by a unit test.
import type { EffectId } from '../effects/catalog';
import { startsOn } from '../effects/preference';
import { findSetting, roundToStep } from '../effects/settings';

import { support, type Has } from '../canvas/support';

export { roundToStep };

/** What every line the script writes to the console begins with. */
export const TAG = '[fx]';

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
  /** Run, starting on unless the system asks for reduced motion and the effect moves (the visitor's own press then moves it, as in the brochure). */
  | { kind: 'run'; on: boolean };

export interface StartFacts {
  /** `window.fx` exists already. */
  existing: boolean;
  has: Has;
  /** The system's reduced-motion setting at load. */
  reduced: boolean;
  /** The effect has no motion of its own, so it starts on even under reduced motion. */
  still: boolean;
}

export function decideStart({ existing, has, reduced, still }: StartFacts): Start {
  if (existing) return { kind: 'guard' };
  const result = support(has);
  if (!result.ok) return { kind: 'unsupported', reason: result.reason };
  return { kind: 'run', on: startsOn(reduced, still) };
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
      warnings.push(`fx-${id}.js has no setting called ${name}; it is ignored.`);
      continue;
    }
    const text = value.trim();
    const number = text === '' ? Number.NaN : Number(text);
    if (!Number.isFinite(number)) {
      warnings.push(`${name}="${value}" is not a number; it is ignored.`);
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

/** The console's line for effects that cannot run: the reason's own words, in lower case and without its full stop. */
export function effectsOffLine(reason: string): string {
  const text = reason.trim().replace(/\.$/, '');
  return `${TAG} Effects are off: ${text.charAt(0).toLowerCase()}${text.slice(1)}.`;
}

/** The console's line for a second drop-in script on a page. */
export function alreadyRunningLine(id: EffectId): string {
  return `${TAG} An effect is already running on this page; fx-${id}.js does nothing.`;
}

/** The console's line for a `data-fx-root` or `data-fx-control` selector that matches nothing or cannot be parsed. */
export function rootLine(attribute: string, selector: string, problem: 'matches' | 'invalid'): string {
  const what = problem === 'matches' ? 'matches nothing' : 'is not a valid selector';
  const then = attribute === ROOT_ATTRIBUTE ? 'the effect does not start' : 'it is ignored';
  return `${TAG} ${attribute}="${selector}" ${what}; ${then}.`;
}

/** What entry.ts reads of one `<img>`: where it was loaded from (`currentSrc`), and whether it has a `crossorigin` attribute. */
export interface ImageFacts {
  currentSrc: string;
  crossorigin: boolean;
}

/**
 * How many of the images are certainly left out of the canvas: loaded over http or https from another origin than the
 * page's, with no `crossorigin` attribute (the browser will not draw such an image into a canvas that can be read). An
 * image with the attribute is not counted: it is drawn, or its server refused and it failed to load at all.
 */
export function foreignImages(images: readonly ImageFacts[], pageOrigin: string): number {
  return images.filter((image) => {
    if (image.crossorigin) return false;
    try {
      const url = new URL(image.currentSrc);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== pageOrigin;
    } catch {
      return false;
    }
  }).length;
}

/** The console's line for the images that are not drawn while the effect is on. */
export function foreignImagesLine(count: number): string {
  const these = count === 1 ? '1 image comes' : `${count} images come`;
  return `${TAG} ${these} from another site and ${count === 1 ? 'is' : 'are'} not drawn while the effect is on (the browser leaves ${count === 1 ? 'it' : 'them'} out of the canvas).`;
}
