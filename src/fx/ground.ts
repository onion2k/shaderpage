// The ground of a host page, as the shaders need it: one flat colour. It is the computed background of the root, laid
// over those of its ancestors up to `html`, over white (a page with none shows the browser's white), and then of what
// covers the page below the root: the one child at each level that is half the root's area or more (a white `main` on a
// teal `body`). The elements below the root that painted are the ground carriers, which the wrap clears while a masked
// effect paints the ground itself. The reader asks the browser and decides nothing; `decideGround` is pure over what it was told. A background image or a gradient cannot be
// drawn as one flat colour, so then the effects that paint their own ground must not start, and the reading says why.
import { FX_ATTR } from '../canvas/wrap-style';
import { parseColour, type Colour } from '../effects/colour';

/** What the browser says of one element's background. */
export interface LayerFacts {
  /** The computed `background-color`. */
  backgroundColor: string;
  /** The computed `background-image`: `none`, or an image or gradient. */
  backgroundImage: string;
  /**
   * Set only on a level below the root, where the walk looks for what covers the page: whether the element's box is half
   * the root's area or more. The walk stops at the first level where it is not. A level with none is the root or an
   * ancestor of it, which is always read.
   */
  coversHalf?: boolean;
  /** The element is `position: fixed`, so it is not the page's ground: it gives no colour and is no carrier. */
  fixed?: boolean;
}

/** What `decideGround` says, from the chain alone. */
export interface GroundDecision {
  colour: Colour;
  /** Why the effects that paint their own ground cannot run on this page, or null. */
  blocked: string | null;
  /** The indices (into the chain) of the levels below the root that painted a colour: the ground carriers. */
  carriers: number[];
}

export interface GroundReading {
  colour: Colour;
  /** Why the effects that paint their own ground cannot run on this page, or null. */
  blocked: string | null;
  /** The elements that painted the ground below the root, found by the walk. A page's own reader (the brochure's) has none. */
  carriers?: readonly HTMLElement[];
  /** The computed `background-color` of each carrier when read: what a new element must carry to be one too. */
  carrierColours?: readonly string[];
}

/** Why the effects that paint their own ground are refused over a gradient or an image (the menu shows it). */
export const GROUND_BLOCKED =
  'The page has a background image or gradient, which cannot be drawn as one flat ground, so the effects that paint their own ground did not start. Ripples and Rain still run.';

/** How much of the root's area an element must cover to be what the page sits on. */
export const COVERS = 0.5;

/** The levels the walk down from the root goes into at most. */
const DEPTH = 32;

/**
 * `layers` is the chain from `html` down: the ancestors to the root, then each level of the walk below it (the one child
 * covering half the root's area, and the one inside that, and so on).
 */
export function decideGround(layers: readonly LayerFacts[]): GroundDecision {
  if (layers.length === 0) throw new Error('there is no element to read a ground from');
  // The outermost first, each laid over what is behind it, so that a translucent layer is seen over the one beneath.
  let colour: Colour = { r: 1, g: 1, b: 1, a: 1 };
  let imaged = false;
  const carriers: number[] = [];
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (l.coversHalf === false) break;
    if (l.fixed) continue;
    const text = l.backgroundColor.trim();
    const layer = text === 'transparent' || text === '' ? { r: 0, g: 0, b: 0, a: 0 } : parseColour(text);
    if (!layer) throw new Error(`the page's background colour, "${text}", is not a colour the shaders can read`);
    const a = layer.a;
    colour = {
      r: layer.r * a + colour.r * (1 - a),
      g: layer.g * a + colour.g * (1 - a),
      b: layer.b * a + colour.b * (1 - a),
      a: 1,
    };
    if (a > 0 && l.coversHalf === true) carriers.push(i);
    if (l.backgroundImage.trim() !== '' && l.backgroundImage.trim() !== 'none') imaged = true;
  }
  return { colour, blocked: imaged ? GROUND_BLOCKED : null, carriers };
}

/** The console's line for a masked effect refused over a gradient or an image. */
export function plainGroundLine(label: string): string {
  return `[fx] ${label} needs a plain background colour; this page has a gradient or image behind it.`;
}

function facts(el: HTMLElement): LayerFacts {
  const style = getComputedStyle(el);
  return { backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage };
}

/**
 * Walks down from `root` through the one child at each level that covers at least half of the root's area (the largest,
 * where two do), passing over `position: fixed` children, and says what each painted. Stops where no child does.
 */
function walkDown(root: HTMLElement): { el: HTMLElement; facts: LayerFacts }[] {
  const out: { el: HTMLElement; facts: LayerFacts }[] = [];
  const box = root.getBoundingClientRect();
  const floor = box.width * box.height * COVERS;
  if (!(floor > 0)) return out;
  let parent = root;
  for (let depth = 0; depth < DEPTH; depth++) {
    let best: HTMLElement | null = null;
    let bestArea = 0;
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement) || getComputedStyle(child).position === 'fixed') continue;
      const r = child.getBoundingClientRect();
      const area = r.width * r.height;
      if (area >= floor && area > bestArea) {
        best = child;
        bestArea = area;
      }
    }
    if (!best) break;
    out.push({ el: best, facts: { ...facts(best), coversHalf: true } });
    parent = best;
  }
  return out;
}

/**
 * Asks the browser for the background of each ancestor of the root, of the root, and of what covers the page below it:
 * the ground is what the deepest of them paints, and the elements below the root that painted are the carriers.
 */
export function readGround(root: HTMLElement): GroundReading {
  const layers: LayerFacts[] = [];
  for (let el: HTMLElement | null = root; el; el = el.parentElement) layers.unshift(facts(el));
  const below = walkDown(root);
  const base = layers.length;
  for (const step of below) layers.push(step.facts);
  const decision = decideGround(layers);
  const carriers = decision.carriers.map((i) => below[i - base].el);
  return {
    colour: decision.colour,
    blocked: decision.blocked,
    carriers,
    carrierColours: decision.carriers.map((i) => below[i - base].facts.backgroundColor),
  };
}

/** Marked as a carrier already, so its computed background is the sheet's own clearing and says nothing of its colour. */
function isMarked(el: HTMLElement): boolean {
  return el.getAttribute(FX_ATTR) === 'ground';
}

/**
 * The carriers again, on a page that has changed (a single-page app replacing `main`, a resize): the elements the walk
 * finds below `root` that are marked already, or that paint one of the colours the carriers were read with. The colour of
 * the ground itself is not read again.
 */
export function findCarriers(root: HTMLElement, colours: readonly string[]): HTMLElement[] {
  return walkDown(root)
    .filter(({ el, facts: f }) => isMarked(el) || colours.includes(f.backgroundColor))
    .map(({ el }) => el);
}
