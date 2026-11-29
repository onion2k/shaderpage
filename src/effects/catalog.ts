// The effects the page can draw, said once: their ids, what the menu calls them, and the three facts about each that
// the rest of the page needs. Without one list the menu, the renderer, the frame decision and the tests would each
// keep their own, and an effect added to one would be missing from another. Pure.

export type EffectId =
  | 'ripples'
  | 'godrays'
  | 'cobwebs'
  | 'snow'
  | 'smoke'
  | 'water'
  | 'neon'
  | 'caustics'
  | 'rain'
  | 'dissolve'
  | 'ink'
  | 'garden';

export interface EffectInfo {
  id: EffectId;
  /** What the menu shows. */
  label: string;
  /** Draws every frame while chosen, and not only while something moves. Ripples, Dissolve and Ink bleed are not. */
  ambient: boolean;
  /** `#fx-page` has no ground of its own, so the texture's alpha says where the page has content. */
  masked: boolean;
  /** Lights the ground, so the readability halo is held round content (plans/shader-effects.md, "Readability halo"). */
  brightens: boolean;
}

export const EFFECTS: readonly EffectInfo[] = [
  { id: 'ripples', label: 'Ripples', ambient: false, masked: false, brightens: false },
  { id: 'godrays', label: 'Godrays', ambient: true, masked: true, brightens: true },
  { id: 'cobwebs', label: 'Cobwebs', ambient: true, masked: true, brightens: false },
  { id: 'snow', label: 'Snow', ambient: true, masked: true, brightens: false },
  { id: 'smoke', label: 'Smoke and fire', ambient: true, masked: true, brightens: true },
  { id: 'water', label: 'Water', ambient: true, masked: true, brightens: true },
  { id: 'neon', label: 'Neon', ambient: true, masked: true, brightens: true },
  { id: 'caustics', label: 'Caustics', ambient: true, masked: true, brightens: true },
  { id: 'rain', label: 'Rain on the glass', ambient: true, masked: false, brightens: false },
  { id: 'dissolve', label: 'Dissolve', ambient: false, masked: true, brightens: false },
  { id: 'ink', label: 'Ink bleed', ambient: false, masked: true, brightens: true },
  { id: 'garden', label: 'Garden', ambient: true, masked: true, brightens: true },
];

export const DEFAULT_EFFECT: EffectId = 'ripples';

export function isEffectId(text: string): text is EffectId {
  return EFFECTS.some((e) => e.id === text);
}

export function effectInfo(id: EffectId): EffectInfo {
  const found = EFFECTS.find((e) => e.id === id);
  if (!found) throw new Error(`no effect named ${String(id)}`);
  return found;
}
