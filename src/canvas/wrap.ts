// Moves the real page into a full-screen drawable canvas and back. Nothing is copied: the same nodes move, so the
// listeners on them, the form's text and the focus they hold go with them. What the move must carry across is the
// scroll offset (the document's on the way in, the container's on the way out) and keyboard focus; without that,
// turning effects on would throw a reader back to the top, and off would drop the control they were on.

export interface Wrapped {
  canvas: HTMLCanvasElement;
  /** The one drawable child of the canvas, and the scrolling element while wrapped. */
  container: HTMLDivElement;
  site: HTMLElement;
}

export interface WrapOptions {
  /** On the first wrap of a page load, an address's `#section` is put at the top, as the browser would have. */
  toAddress?: boolean;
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

export function wrap(site: HTMLElement, options: WrapOptions = {}): Wrapped {
  const parent = site.parentElement;
  if (!parent) throw new Error('the page to wrap is not in the document');
  const scroll = window.scrollY;
  const focus = focused();

  const canvas = document.createElement('canvas');
  canvas.id = 'fx';
  canvas.setAttribute('content', 'drawable');
  const container = document.createElement('div');
  container.id = 'fx-page';
  container.setAttribute('drawable', '');
  canvas.append(container);

  // The canvas takes the page's own place in the document, so that unwrapping puts the page back in the same one.
  document.documentElement.classList.add('in-canvas');
  parent.insertBefore(canvas, site);
  move(container, site, null);

  const target = options.toAddress ? addressTarget() : null;
  container.scrollTop = target
    ? target.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
    : scroll;
  refocus(focus);
  return { canvas, container, site };
}

export function unwrap({ canvas, container, site }: Wrapped): void {
  const scroll = container.scrollTop;
  const focus = focused();
  const parent = canvas.parentElement;
  if (parent) move(parent, site, canvas);
  canvas.remove();
  document.documentElement.classList.remove('in-canvas');
  // Layout is made now, before the offset is put back. Moving a focused page's nodes leaves the browser a scroll to
  // do at its next layout (seen: main, focused by a click, took the document from 0 to 74 px); if that layout came
  // after the scrollTo below, the scrollTo found the document already at 0, did nothing, and the browser's own scroll
  // then won. Made first, the browser's scroll happens first and the scrollTo overrides it.
  void document.documentElement.scrollHeight;
  window.scrollTo(0, scroll);
  refocus(focus);
}
