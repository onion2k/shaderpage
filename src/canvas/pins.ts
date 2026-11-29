// Holds `position: fixed` elements in place while the page is in the canvas. Inside it, the scroll container is a fixed
// element's containing block, so a fixed header keeps `position: fixed` and still scrolls away with the page. Each one is
// left where it is in the DOM (still drawn by the effect, still matched by the page's selectors, still in the focus order)
// and the scroll is cancelled with the CSS `translate` property: `translate`, not `transform`, so the page's own
// transform is kept, and a `translate` the page gave it is composed with (read once, when it is pinned).
//
// The translate is held by one rule for each element in a constructed stylesheet, which is changed on the container's scroll
// event, in the same frame as the scroll. It is not written to the element's `style`, which the core watches for changes
// to the page (that would measure again every scroll). The sheet is made and adopted only when the first element is pinned,
// so a page with none pays nothing.
//
// Found by computed `position: fixed` when the page is wrapped and again when the page changes: on an element whose own
// style or class changed and on the nodes added. An element inside an ancestor that makes its own containing block
// (transform, filter, contain and the rest) is fixed to that ancestor already, and is left alone.

import { PIN_ATTR, pinTranslate } from './wrap-style';

export interface Pins {
  /** Looks again: all of the root, or only where the page's changes (the mutation records) say. Held pins are checked. */
  rescan(records?: readonly MutationRecord[]): void;
  /** Takes every pin off: attributes and sheet. */
  destroy(): void;
}

interface Pin {
  element: HTMLElement;
  /** The `translate` the page gave it, which the pin is added to. */
  own: string;
  rule: CSSStyleRule;
}

/** Says whether an element's style makes it the containing block of fixed descendants. */
function containsFixed(style: CSSStyleDeclaration): boolean {
  const none = (v: string) => v === '' || v === 'none';
  return (
    !none(style.transform) ||
    !none(style.translate) ||
    !none(style.rotate) ||
    !none(style.scale) ||
    !none(style.perspective) ||
    !none(style.filter) ||
    !none(style.backdropFilter) ||
    /layout|paint|strict|content/.test(style.contain) ||
    /transform|perspective|filter|translate|rotate|scale/.test(style.willChange) ||
    /size/.test(style.containerType)
  );
}

export function createPins(container: HTMLElement, site: HTMLElement): Pins {
  const pins = new Map<HTMLElement, Pin>();
  let sheet: CSSStyleSheet | undefined;
  let counter = 0;
  let at = { x: Number.NaN, y: Number.NaN };

  /** Fixed, and not already held by an ancestor that is a containing block (or is itself pinned). */
  function fixedToView(element: HTMLElement): boolean {
    if (getComputedStyle(element).position !== 'fixed') return false;
    for (let up = element.parentElement; up; up = up.parentElement) {
      if (up.hasAttribute(PIN_ATTR) || containsFixed(getComputedStyle(up))) return false;
      if (up === site) break;
    }
    return true;
  }

  function pin(element: HTMLElement): void {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }
    const own = getComputedStyle(element).translate;
    const id = String(++counter);
    const rule = sheet.cssRules[sheet.insertRule(`[${PIN_ATTR}="${id}"] {}`, sheet.cssRules.length)] as CSSStyleRule;
    pins.set(element, { element, own, rule });
    element.setAttribute(PIN_ATTR, id);
    at = { x: Number.NaN, y: Number.NaN };
  }

  function unpin({ element, rule }: Pin): void {
    pins.delete(element);
    element.removeAttribute(PIN_ATTR);
    if (sheet) {
      const i = Array.from(sheet.cssRules).indexOf(rule);
      if (i >= 0) sheet.deleteRule(i);
    }
  }

  /** Writes the cancelling translate of every pin for where the container is now. */
  function update(): void {
    const x = container.scrollLeft;
    const y = container.scrollTop;
    if (x === at.x && y === at.y) return;
    at = { x, y };
    for (const { own, rule } of pins.values()) rule.style.setProperty('translate', pinTranslate(own, x, y));
  }

  function consider(element: Element): void {
    if (element instanceof HTMLElement && !pins.has(element) && fixedToView(element)) pin(element);
  }

  function rescan(records?: readonly MutationRecord[]): void {
    // What was pinned may have stopped being fixed (or been taken out of the root).
    for (const held of [...pins.values()]) {
      if (!site.contains(held.element) || !fixedToView(held.element)) unpin(held);
    }
    if (records === undefined) {
      consider(site);
      site.querySelectorAll('*').forEach(consider);
    } else {
      for (const record of records) {
        if (record.type === 'attributes') consider(record.target as Element);
        for (const node of Array.from(record.addedNodes)) {
          if (!(node instanceof Element)) continue;
          consider(node);
          node.querySelectorAll('*').forEach(consider);
        }
      }
    }
    update();
  }

  container.addEventListener('scroll', update, { passive: true });
  rescan();

  return {
    rescan,
    destroy() {
      container.removeEventListener('scroll', update);
      for (const held of [...pins.values()]) unpin(held);
      if (sheet) {
        const gone = sheet;
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== gone);
        sheet = undefined;
      }
    },
  };
}
