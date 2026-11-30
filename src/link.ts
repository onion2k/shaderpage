// The address as a link to an effect: `?effect=snow&wind=1.5` opens the brochure on Snow with its Wind at ×1.5, and the
// address is written again as the visitor chooses, so that it is always a link to what is on screen. Flat names: a
// setting is its own word. Pure: no DOM, no `window`; main.ts reads `location` and calls `history.replaceState`.
import { DEFAULT_EFFECT, isEffectId, type EffectId } from './effects/catalog';
import { SETTINGS, findSetting, roundToStep, type SettingValues } from './effects/settings';

/** What every line written to the console begins with (the drop-in's own tag). */
const TAG = '[fx]';
/** Names of the address that are the test's, and are neither read nor written here. */
const OTHERS = new Set(['test', 'break']);
const EFFECT = 'effect';
/** Every name that is a setting of some effect: what a rewrite takes out before it puts back the effect's own. */
const SETTING_NAMES = new Set(Object.values(SETTINGS).flatMap((list) => list.map((s) => s.name)));

export interface Link {
  /** The effect to start on, where the address names one the brochure has. */
  effect: EffectId | undefined;
  /** Its settings, each held to its range and rounded to its step. */
  values: SettingValues;
  /** One line for each name or value that was ignored. */
  lines: string[];
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return text;
  }
}

/** The `name=value` pairs of a query, in order, each name and value decoded; a name with no `=` has the value ''. */
function pairs(search: string): [string, string][] {
  const query = search.startsWith('?') ? search.slice(1) : search;
  return query === ''
    ? []
    : query
        .split('&')
        .filter((part) => part !== '')
        .map((part) => {
          const at = part.indexOf('=');
          return at < 0 ? [decode(part), ''] : [decode(part.slice(0, at)), decode(part.slice(at + 1))];
        });
}

/** What the address asks for. A name that is repeated is read as its last. */
export function readLink(search: string): Link {
  const last = new Map<string, string>();
  for (const [name, value] of pairs(search)) last.set(name, value);
  const lines: string[] = [];
  const values: SettingValues = {};

  let effect: EffectId | undefined;
  const named = last.get(EFFECT);
  if (named !== undefined) {
    if (isEffectId(named)) effect = named;
    else lines.push(`${TAG} ?effect=${named} is not an effect; it is ignored.`);
  }

  for (const [name, value] of last) {
    if (name === EFFECT || OTHERS.has(name)) continue;
    // A setting with no `effect=` belongs to no effect, and is not worth a line; one beside an effect that was
    // refused is said, since it was asked for.
    if (effect === undefined) {
      if (named !== undefined && SETTING_NAMES.has(name))
        lines.push(`${TAG} ?${name}= belongs to no effect here; it is ignored.`);
      continue;
    }
    const setting = findSetting(effect, name);
    if (!setting) {
      lines.push(`${TAG} ${effect} has no setting called ${name}; it is ignored.`);
      continue;
    }
    const number = value.trim() === '' ? Number.NaN : Number(value);
    if (!Number.isFinite(number)) {
      lines.push(`${TAG} ?${name}=${value} is not a number; it is ignored.`);
      continue;
    }
    values[name] = roundToStep(number, setting.min, setting.max, setting.step);
  }
  return { effect, values, lines };
}

/**
 * The address for an effect and its settings: the query and the hash, to follow the path. The other names are kept as
 * they were written and the old effect and its settings are taken out; only a setting that is not its default is put
 * in, and nothing at all for Ripples at its defaults, so that a plain address stays plain.
 */
export function writeLink(search: string, hash: string, effect: EffectId, values: SettingValues): string {
  const query = (search.startsWith('?') ? search.slice(1) : search).split('&').filter((part) => {
    if (part === '') return false;
    const at = part.indexOf('=');
    const name = decode(at < 0 ? part : part.slice(0, at));
    return name !== EFFECT && !SETTING_NAMES.has(name);
  });
  const changed = SETTINGS[effect].filter((s) => s.name in values && values[s.name] !== s.default);
  if (effect !== DEFAULT_EFFECT || changed.length > 0) {
    query.push(`${EFFECT}=${effect}`);
    for (const s of changed) query.push(`${s.name}=${values[s.name]}`);
  }
  return (query.length > 0 ? `?${query.join('&')}` : '') + hash;
}
