// The ground of a host page, as the shaders need it: one flat colour. It is the computed background of the root, laid
// over those of its ancestors up to `html`, over white (a page with none shows the browser's white). The reader asks the
// browser and decides nothing; `decideGround` is pure over what it was told. A background image or a gradient cannot be
// drawn as one flat colour, so then the effects that paint their own ground must not start, and the reading says why.
import { parseColour, type Colour } from '../effects/colour';

/** What the browser says of one element's background. */
export interface LayerFacts {
  /** The computed `background-color`. */
  backgroundColor: string;
  /** The computed `background-image`: `none`, or an image or gradient. */
  backgroundImage: string;
}

export interface GroundReading {
  colour: Colour;
  /** Why the effects that paint their own ground cannot run on this page, or null. */
  blocked: string | null;
}

/** Why the effects that paint their own ground are refused over a gradient or an image (the menu shows it). */
export const GROUND_BLOCKED =
  'The page has a background image or gradient, which cannot be drawn as one flat ground, so the effects that paint their own ground did not start. Ripples and Rain still run.';

/** `layers` is the root first and `html` last. */
export function decideGround(layers: readonly LayerFacts[]): GroundReading {
  if (layers.length === 0) throw new Error('there is no element to read a ground from');
  // The outermost first, each laid over what is behind it, so that a translucent layer is seen over the one beneath.
  let colour: Colour = { r: 1, g: 1, b: 1, a: 1 };
  for (let i = layers.length - 1; i >= 0; i--) {
    const text = layers[i].backgroundColor.trim();
    const layer = text === 'transparent' || text === '' ? { r: 0, g: 0, b: 0, a: 0 } : parseColour(text);
    if (!layer) throw new Error(`the page's background colour, "${text}", is not a colour the shaders can read`);
    const a = layer.a;
    colour = {
      r: layer.r * a + colour.r * (1 - a),
      g: layer.g * a + colour.g * (1 - a),
      b: layer.b * a + colour.b * (1 - a),
      a: 1,
    };
  }
  const imaged = layers.some((l) => l.backgroundImage.trim() !== '' && l.backgroundImage.trim() !== 'none');
  return {
    colour,
    blocked: imaged ? GROUND_BLOCKED : null,
  };
}

/** The console's line for a masked effect refused over a gradient or an image. */
export function plainGroundLine(label: string): string {
  return `[fx] ${label} needs a plain background colour; this page has a gradient or image behind it.`;
}

/** Asks the browser for the root's background and each ancestor's. */
export function readGround(root: HTMLElement): GroundReading {
  const layers: LayerFacts[] = [];
  for (let el: HTMLElement | null = root; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    layers.push({ backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage });
  }
  return decideGround(layers);
}
