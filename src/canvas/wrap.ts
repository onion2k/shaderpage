// Moves the real page into a full-screen drawable canvas and back. Nothing is copied: the same nodes move, so the
// listeners on them, the form's text and the focus they hold go with them. What the move must carry across is the
// scroll offset (the document's on the way in, the container's on the way out) and keyboard focus; without that,
// turning effects on would throw a reader back to the top, and off would drop the control they were on.

import type { Colour } from '../effects/colour';
import { BODY_BOX, FX_ATTR, WRAP_CSS } from './wrap-style';

/** The nodes taken out of `body` to make the default root, and where each goes back: before the running `<script>` it
 * stood in front of, or last. */
interface Taken {
  nodes: Node[];
  anchors: (Node | null)[];
}

export interface Wrapped {
  canvas: HTMLCanvasElement;
  /** The one drawable child of the canvas, and the scrolling element while wrapped. */
  container: HTMLDivElement;
  /** What is in the container: the element given, or the new one that `body`'s children were moved into. */
  site: HTMLElement;
  /** The constructed stylesheet the wrap added to the document's adopted sheets, which unwrapping takes out. */
  sheet: CSSStyleSheet;
  /** Set where `site` was made from `body`'s children, which unwrapping puts back. */
  taken?: Taken;
  /** The elements marked as the page's ground (`data-htmlgpu-fx="ground"`), which unwrapping unmarks. */
  carriers: Set<HTMLElement>;
}

export interface WrapOptions {
  /** On the first wrap of a page load, an address's `#section` is put at the top, as the browser would have. */
  toAddress?: boolean;
  /** The page's ground, which the container carries (the canvas is drawn from it alone) unless an effect is masked. */
  ground: Colour;
  /** The effect to be drawn paints its own ground. */
  masked: boolean;
  /** The elements below the root that paint the ground the page shows (src/fx/ground.ts): marked while wrapped. */
  carriers?: readonly HTMLElement[];
}

/** The wrap's stylesheet, made once: it is adopted by the document while a page is in the canvas and let go after. A
 * constructed sheet is not an inline `<style>`, so a host page's `style-src` does not block it. */
let sheet: CSSStyleSheet | undefined;
function wrapSheet(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(WRAP_CSS);
  }
  return sheet;
}

/** The colour as CSS says it, with the channels as whole numbers, so that it is the colour that was read. */
function css({ r, g, b }: Colour): string {
  const n = (v: number) => Math.round(v * 255);
  return `rgb(${n(r)} ${n(g)} ${n(b)})`;
}

/**
 * Marks exactly `found` as the elements that paint the page's ground, and unmarks any that were and are not: the mark is
 * what the sheet's rule clears under a masked effect. Says whether anything changed.
 */
export function setCarriers(wrapped: Pick<Wrapped, 'carriers'>, found: readonly HTMLElement[]): boolean {
  let changed = false;
  for (const el of wrapped.carriers) {
    if (!found.includes(el)) {
      el.removeAttribute(FX_ATTR);
      wrapped.carriers.delete(el);
      changed = true;
    }
  }
  for (const el of found) {
    if (!wrapped.carriers.has(el)) {
      el.setAttribute(FX_ATTR, 'ground');
      wrapped.carriers.add(el);
      changed = true;
    }
  }
  return changed;
}

/** Says whether the effect drawn paints its own ground, while the page is in the canvas. */
export function setMasked(masked: boolean): void {
  const root = document.documentElement;
  if (root.hasAttribute(FX_ATTR)) root.setAttribute(FX_ATTR, masked ? 'masked' : 'on');
}

/**
 * Makes the default root: a new element that `body`'s children are moved into, because `body` cannot itself be put
 * inside a canvas that is in `body`. A running `<script>` stays where it is, so that nothing it holds is run again.
 */
function takeBody(): { site: HTMLElement; taken: Taken } {
  const body = document.body;
  const nodes = Array.from(body.childNodes).filter((n) => !(n instanceof HTMLScriptElement));
  const anchors = nodes.map((n) => {
    let next = n.nextSibling;
    while (next && !(next instanceof HTMLScriptElement)) next = next.nextSibling;
    return next;
  });
  const site = document.createElement('div');
  site.setAttribute(FX_ATTR, 'root');
  carryBodyBox(site);
  body.insertBefore(site, nodes[0] ?? null);
  for (const n of nodes) move(site, n, null);
  return { site, taken: { nodes, anchors } };
}

/**
 * Gives the default root `body`'s margin, padding, border and the rest of its box (`BODY_BOX`), so that the content sits
 * where the plain page puts it. `body` itself keeps them, but its content is no longer in its flow. Called when the root is
 * made and on resize, since a media query can change them; only what differs is written, so that a steady page is not
 * touched (the root's style is watched).
 */
export function carryBodyBox(site: HTMLElement): void {
  const body = getComputedStyle(document.body);
  for (const name of BODY_BOX) {
    const value = body.getPropertyValue(name);
    if (site.style.getPropertyValue(name) !== value) site.style.setProperty(name, value);
  }
}

/** Moves a node under a new parent keeping its focus and state where the browser can, and plainly where it cannot. */
function move(parent: Element, node: Node, before: Node | null): void {
  if (typeof parent.moveBefore === 'function') {
    try {
      parent.moveBefore(node, before);
      return;
    } catch {
      // A move that the browser refuses is made as an insert, and the caller puts focus back.
    }
  }
  parent.insertBefore(node, before);
}

/** The element that has focus, if it is something a person put there and not the page itself. */
function focused(): HTMLElement | undefined {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body && active !== document.documentElement
    ? active
    : undefined;
}

function refocus(element: HTMLElement | undefined): void {
  if (element && document.activeElement !== element) element.focus({ preventScroll: true });
}

function addressTarget(): HTMLElement | null {
  if (location.hash.length < 2) return null;
  let id = location.hash.slice(1);
  try {
    id = decodeURIComponent(id);
  } catch {
    // An address that is not valid text names no section; the raw text is tried as it stands.
  }
  return document.getElementById(id);
}

/** Moves the page, or the given element, into a full-screen drawable canvas. Where `target` is `body` (the default root),
 * `body`'s own children are moved into a new element instead, and that is what is `site`. */
export function wrap(target: HTMLElement, options: WrapOptions): Wrapped {
  const scroll = window.scrollY;
  const focus = focused();

  const added = wrapSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, added];

  let site = target;
  let taken: Taken | undefined;
  const carriers = new Set<HTMLElement>();
  const canvas = document.createElement('canvas');
  const container = document.createElement('div');
  try {
    if (target === document.body) ({ site, taken } = takeBody());
    const parent = site.parentElement;
    if (!parent) throw new Error('the page to wrap is not in the document');

    canvas.setAttribute(FX_ATTR, 'canvas');
    canvas.setAttribute('content', 'drawable');
    container.setAttribute(FX_ATTR, 'page');
    container.setAttribute('drawable', '');
    container.style.backgroundColor = css(options.ground);
    canvas.append(container);

    // The canvas takes the page's own place in the document, so that unwrapping puts the page back in the same one.
    document.documentElement.setAttribute(FX_ATTR, options.masked ? 'masked' : 'on');
    parent.insertBefore(canvas, site);
    move(container, site, null);
    setCarriers({ carriers }, options.carriers ?? []);
  } catch (error) {
    // Nothing is left half done: what was moved is put back, and the stylesheet and the attributes go.
    undo({ canvas, container, site, sheet: added, taken, carriers });
    throw error;
  }

  const place = options.toAddress ? addressTarget() : null;
  container.scrollTop = place
    ? place.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
    : scroll;
  refocus(focus);
  return { canvas, container, site, sheet: added, taken, carriers };
}

/** Puts the nodes back where they were and takes the wrap's own parts out of the document. */
function undo({ canvas, site, sheet: added, taken, carriers }: Wrapped): void {
  // A carrier the page has removed since is unmarked all the same: taking an attribute off a detached node is harmless.
  setCarriers({ carriers }, []);
  if (taken) {
    // Each node goes back before the script it stood in front of, in the order it had; the new root is left empty.
    const body = document.body;
    taken.nodes.forEach((node, i) => {
      const anchor = taken.anchors[i];
      move(body, node, anchor && anchor.parentNode === body ? anchor : null);
    });
    site.remove();
  } else if (canvas.parentElement) {
    move(canvas.parentElement, site, canvas);
  }
  canvas.remove();
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== added);
  document.documentElement.removeAttribute(FX_ATTR);
}

export function unwrap(wrapped: Wrapped): void {
  const scroll = wrapped.container.scrollTop;
  const focus = focused();
  undo(wrapped);
  // Layout is made now, before the offset is put back. Moving a focused page's nodes leaves the browser a scroll to
  // do at its next layout (seen: main, focused by a click, took the document from 0 to 74 px); if that layout came
  // after the scrollTo below, the scrollTo found the document already at 0, did nothing, and the browser's own scroll
  // then won. Made first, the browser's scroll happens first and the scrollTo overrides it.
  void document.documentElement.scrollHeight;
  window.scrollTo(0, scroll);
  refocus(focus);
}
