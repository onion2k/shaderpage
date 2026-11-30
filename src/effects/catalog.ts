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
  | 'garden'
  | 'shadows'
  | 'paper'
  | 'dapple'
  | 'stretch';

export interface EffectInfo {
  id: EffectId;
  /** What the menu shows. */
  label: string;
  /** Draws every frame while chosen, and not only while something moves. Ripples, Dissolve, Ink bleed, Shadows, Paper and Scroll stretch are not. */
  ambient: boolean;
  /** `#fx-page` has no ground of its own, so the texture's alpha says where the page has content. */
  masked: boolean;
  /**
   * Changes the ground's brightness beside content (lights a dark ground, shades a light one), so the readability halo is
   * made and the caps hold round content (plans/shader-effects.md, "Readability halo").
   */
  brightens: boolean;
  /**
   * Has no motion of its own: nothing it draws changes unless the page does or scrolls. It stays on under reduced motion
   * (plans/quiet-effects.md, decision 1). Shadows and Paper.
   */
  still: boolean;
}

export const EFFECTS: readonly EffectInfo[] = [
  { id: 'ripples', label: 'Ripples', ambient: false, masked: false, brightens: false, still: false },
  { id: 'godrays', label: 'Godrays', ambient: true, masked: true, brightens: true, still: false },
  { id: 'cobwebs', label: 'Cobwebs', ambient: true, masked: true, brightens: false, still: false },
  { id: 'snow', label: 'Snow', ambient: true, masked: true, brightens: false, still: false },
  { id: 'smoke', label: 'Smoke and fire', ambient: true, masked: true, brightens: true, still: false },
  { id: 'water', label: 'Water', ambient: true, masked: true, brightens: true, still: false },
  { id: 'neon', label: 'Neon', ambient: true, masked: true, brightens: true, still: false },
  { id: 'caustics', label: 'Caustics', ambient: true, masked: true, brightens: true, still: false },
  { id: 'rain', label: 'Rain on the glass', ambient: true, masked: false, brightens: false, still: false },
  { id: 'dissolve', label: 'Dissolve', ambient: false, masked: true, brightens: false, still: false },
  { id: 'ink', label: 'Ink bleed', ambient: false, masked: true, brightens: true, still: false },
  { id: 'garden', label: 'Garden', ambient: true, masked: true, brightens: true, still: false },
  { id: 'shadows', label: 'Shadows', ambient: false, masked: true, brightens: true, still: true },
  { id: 'paper', label: 'Paper', ambient: false, masked: true, brightens: true, still: true },
  { id: 'dapple', label: 'Dappled shade', ambient: true, masked: true, brightens: true, still: false },
  { id: 'stretch', label: 'Scroll stretch', ambient: false, masked: false, brightens: false, still: false },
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
