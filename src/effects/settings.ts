// The settings of each effect, said once: what each is called, its range and step, its default, how its value is
// shown in words, whether changing it starts the simulation again, and where it goes (a slot of the shaders' `params`,
// or the simulation's own struct, or a script rule). The defaults are the numbers the constants they replace held, so
// that with nothing touched every picture is as it was; a test holds them to those constants. Also here: turning a
// set of values into the floats a draw shader is handed. Pure: no DOM, no GPU.
import type { EffectId } from './catalog';
import { RIPPLE_LIFE } from './ripples';
import { FIRE_POWER } from './smoke';
import { FLAKES } from './snow';
import { POOL, VISCOSITY } from './water';
import { REGROW_AFTER } from './webs';

/** Floats of `params` in the shared uniform struct (two vec4f). */
export const PARAM_FLOATS = 8;

export interface Setting {
  /** Its key in a set of values. */
  name: string;
  /** What the panel calls it. */
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  /** The slot of `params` a draw shader reads it from, where it is one. */
  slot?: number;
  /** Changing it makes the simulation again, so it is applied when the slider is let go. */
  rebuild?: boolean;
  /** Said under the slider. */
  note?: string;
  /** The value in words. */
  show: (value: number) => string;
}

export type SettingValues = Record<string, number>;

/** A number as short as it can be written: no trailing zeros, thousands in groups of three. */
function plain(value: number): string {
  const text = String(Number(value.toFixed(3)));
  const [whole, fraction] = text.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}
const times = (v: number) => `×${plain(v)}`;
const px = (v: number) => `${plain(v)} px`;
const seconds = (v: number) => `${plain(v)} s`;
const percent = (v: number) => `${Math.round(v * 100)}%`;
const level = (v: number) => plain(v);
const degrees = (v: number) => `${plain(v)}°`;

function make(
  name: string,
  label: string,
  [min, max, step, def]: [number, number, number, number],
  show: (value: number) => string,
  extra: Partial<Pick<Setting, 'slot' | 'rebuild' | 'note'>> = {},
): Setting {
  return { name, label, min, max, step, default: def, show, ...extra };
}

export const SETTINGS: Record<EffectId, readonly Setting[]> = {
  ripples: [
    make('strength', 'Strength', [0, 2, 0.05, 1], times, { slot: 0 }),
    make('speed', 'Speed', [0.5, 2, 0.05, 1], times, { slot: 1 }),
    make('life', 'Lasts', [1, 4, 0.1, RIPPLE_LIFE], seconds, { slot: 2 }),
  ],
  godrays: [
    make('brightness', 'Brightness', [0.25, 1.5, 0.05, 1], times, { slot: 0 }),
    make('shadow', 'Shadow', [0, 1, 0.02, 0.32], percent, { slot: 1 }),
    make('reach', 'Reach', [320, 1280, 40, 640], px, { slot: 2 }),
  ],
  cobwebs: [
    make('threads', 'Threads', [0.2, 1, 0.05, 0.6], percent, { slot: 0 }),
    make('spacing', 'Spacing', [8, 24, 1, 13], px, { slot: 1 }),
    make('regrow', 'Grows back after', [5, 60, 5, REGROW_AFTER], seconds),
  ],
  snow: [
    make('flakes', 'Flakes', [300, 6000, 100, FLAKES], (v) => `${plain(v)} flakes`, {
      rebuild: true,
      note: 'Starts the snow again',
    }),
    make('size', 'Size', [0.5, 2, 0.05, 1], times),
    make('wind', 'Wind', [0, 2, 0.05, 1], times),
    make('glints', 'Glints', [0, 2, 0.05, 1], times),
  ],
  smoke: [
    make('fire', 'Fire', [0, 1.3, 0.05, FIRE_POWER], level),
    make('smoke', 'Smoke', [0, 2, 0.05, 1], times, { slot: 0 }),
    make('rise', 'Rise', [0.5, 2, 0.05, 1], times),
  ],
  water: [
    make('amount', 'Amount', [1500, 64000, 500, POOL], (v) => `${plain(v)} particles`, {
      rebuild: true,
      note: 'Starts the water again',
    }),
    make('flow', 'Flow', [0.5, 1.5, 0.05, 1], times),
    make('thickness', 'Thickness', [0, 0.2, 0.01, VISCOSITY], level),
  ],
  neon: [
    make('brightness', 'Brightness', [0.25, 1, 0.05, 1], times, { slot: 0 }),
    make('width', 'Glow width', [50, 200, 10, 110], px, { slot: 1 }),
    make('flicker', 'Flicker', [0, 2, 0.05, 1], times),
  ],
  caustics: [
    make('brightness', 'Brightness', [0, 1.5, 0.05, 1], times, { slot: 0 }),
    make('scale', 'Scale', [200, 900, 20, 460], px, { slot: 1 }),
    make('speed', 'Speed', [0, 2, 0.05, 1], times, { slot: 2 }),
  ],
  rain: [
    make('drops', 'Drops', [0.2, 1, 0.05, 0.6], percent, { slot: 0 }),
    make('size', 'Drop size', [0.5, 1, 0.05, 1], times, { slot: 1 }),
    make('bend', 'Bend', [0, 6, 0.5, 6], px, { slot: 2 }),
  ],
  dissolve: [
    make('brush', 'Brush', [16, 96, 2, 40], px),
    make('speed', 'Breaks at', [600, 3000, 100, 1400], (v) => `${plain(v)} px/s`, {
      note: 'How fast the pointer must move',
    }),
    make('gravity', 'Gravity', [0, 2, 0.05, 0], times, { note: 'At ×0 the grains only drift' }),
    make('reform', 'Comes back after', [0.5, 6, 0.5, 2], seconds),
  ],
  ink: [
    make('brush', 'Brush', [16, 96, 2, 48], px),
    make('spread', 'Spread', [0.25, 2, 0.05, 1], times),
    make('dries', 'Dries in', [2, 20, 0.5, 6], seconds),
    make('fades', 'Fades after', [5, 120, 5, 40], seconds, { slot: 0 }),
  ],
  garden: [
    make('grows', 'Flowers after', [5, 60, 1, 20], seconds, { note: 'Of the pointer held still' }),
    make('reading', 'Reading counts', [0, 1, 0.05, 0.5], percent),
    make('sway', 'Sway', [0, 2, 0.05, 1], times, { slot: 0 }),
  ],
  shadows: [
    make('depth', 'Depth', [1, 16, 1, 4], px, { slot: 0 }),
    make('softness', 'Softness', [2, 24, 1, 10], px, { slot: 1 }),
    make('strength', 'Strength', [0, 2, 0.05, 1], times, { slot: 2 }),
    make('angle', 'Light from', [-45, 45, 5, 0], degrees, { slot: 3, note: '0° is straight above' }),
  ],
  paper: [
    make('grain', 'Grain', [0, 2, 0.05, 1], times, { slot: 0 }),
    make('fibres', 'Fibres', [0, 2, 0.05, 1], times, { slot: 1 }),
    make('size', 'Grain size', [1, 4, 0.25, 1.5], px, { slot: 2 }),
  ],
  dapple: [
    make('strength', 'Strength', [0, 2, 0.05, 1], times, { slot: 0 }),
    make('leaf', 'Leaf size', [40, 200, 5, 90], px, { slot: 1 }),
    make('breeze', 'Breeze', [0, 2, 0.05, 1], times, { slot: 2 }),
  ],
  stretch: [
    make('stretch', 'Stretch', [0, 2, 0.05, 1], times, { slot: 0 }),
    make('split', 'Colour split', [0, 2, 0.05, 1], times, { slot: 1 }),
  ],
};

export function findSetting(id: EffectId, name: string): Setting | undefined {
  return SETTINGS[id].find((s) => s.name === name);
}

/** A value held to its setting's range; one that is not a number is the default. */
export function clampSetting(id: EffectId, name: string, value: number): number {
  const s = findSetting(id, name);
  if (!s) throw new Error(`${id} has no setting named ${name}`);
  if (!Number.isFinite(value)) return s.default;
  return Math.min(s.max, Math.max(s.min, value));
}

/** A new set of values at the defaults, for one effect. */
export function defaultsFor(id: EffectId): SettingValues {
  return Object.fromEntries(SETTINGS[id].map((s) => [s.name, s.default]));
}

/** A setting's value in words. */
export function showSetting(id: EffectId, name: string, value: number): string {
  const s = findSetting(id, name);
  if (!s) throw new Error(`${id} has no setting named ${name}`);
  return s.show(value);
}

/** The floats a draw shader reads from `params`, each in its setting's slot and the rest 0. Fills `into` where given. */
export function paramsFor(
  id: EffectId,
  values: SettingValues,
  into: Float32Array = new Float32Array(PARAM_FLOATS),
): Float32Array {
  into.fill(0);
  for (const s of SETTINGS[id]) {
    if (s.slot === undefined) continue;
    into[s.slot] = clampSetting(id, s.name, values[s.name] ?? s.default);
  }
  return into;
}

/** A value held to `min` and `max` and rounded to the nearest `step` from `min`, with the float noise taken off. */
export function roundToStep(value: number, min: number, max: number, step: number): number {
  const held = Math.min(max, Math.max(min, value));
  const decimals = (String(step).split('.')[1] ?? '').length;
  const rounded = Number((min + Math.round((held - min) / step) * step).toFixed(decimals));
  return Math.min(max, Math.max(min, rounded));
}
