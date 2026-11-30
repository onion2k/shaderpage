// The style a wrapped page needs, carried by the wrap itself (wrap.ts adopts it as a constructed stylesheet while the page is in
// the canvas, and takes it out again; not an inline <style>, which a strict CSP would block), so that a host page needs no stylesheet of ours. Every name is one attribute,
// `data-htmlgpu-fx`, which no other page is likely to use: on `html` it says the page is in the canvas (and, as
// "masked", that the effect drawn paints its own ground), on the canvas it is "canvas" and on the one drawable child, the
// scrolling container, it is "page", and on each element of the host page that paints the ground it shows, it is "ground". The container's ground is not written here: it is set from the colour that was
// read from the page, as an inline style, so this text holds no colour. Pure.

/** The attribute every part of the wrap is named by. */
export const FX_ATTR = 'data-htmlgpu-fx';

/** Set on an element that is held in place against the scroll (see pins.ts); its value says which rule holds it. */
export const PIN_ATTR = 'data-htmlgpu-fx-pin';

/** The properties of `body` that decide where its content sits. The default root is a new element in place of `body`, so
 * it is given these (as the page's own computed values, read again on resize), and `body` keeps its own. */
export const BODY_BOX = [
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'box-sizing',
  'min-height',
] as const;

/**
 * The `translate` that cancels a scroll of (`x`, `y`) CSS px for an element, composed with the one the page gave it
 * (`own`, a computed `translate`: `none`, or one to three lengths or percentages). `translate`, not `transform`, so that the
 * page's own transform is left alone.
 */
export function pinTranslate(own: string, x: number, y: number): string {
  const parts: (string | undefined)[] = own.trim() === '' || own.trim() === 'none' ? [] : own.trim().split(/\s+/);
  const ox = parts[0] ?? '0px';
  const oy = parts[1] ?? '0px';
  const oz = parts[2];
  const px = (n: number) => `${Math.round(n * 100) / 100}px`;
  const at = (own: string, n: number) => (n === 0 ? own : own === '0px' ? px(n) : `calc(${own} + ${px(n)})`);
  return `${at(ox, x)} ${at(oy, y)}${oz === undefined ? '' : ` ${oz}`}`;
}

export const WRAP_CSS = `
/*
 * The canvas lays its child out shrink-to-fit, so the child, the one drawable scroll container, is given the whole view;
 * the page then scrolls inside it and the document does not. The container is positioned so that a skip link, which is
 * placed against the nearest positioned ancestor, still scrolls away with the page.
 */
html[${FX_ATTR}] body {
  overflow: hidden;
}

canvas[${FX_ATTR}="canvas"] {
  position: fixed;
  inset: 0;
  display: block;
  width: 100vw;
  height: 100dvh;
}

[${FX_ATTR}="page"] {
  position: relative;
  width: 100vw;
  height: 100dvh;
  overflow: auto;
}

/* A masked effect paints the ground itself, from what the texture's alpha says is content, so the container has none,
   whatever its inline style says (src/effects/catalog.ts says which effects are masked). */
html[${FX_ATTR}="masked"] [${FX_ATTR}="page"] {
  background: none !important;
}

/* The elements that paint the ground the page shows (a \`main\` over a \`body\` of another colour) are marked "ground" while the
   page is in the canvas (src/fx/ground.ts finds them), and a masked effect, which paints that ground itself, has them clear. */
html[${FX_ATTR}="masked"] [${FX_ATTR}="ground"] {
  background-color: transparent !important;
}
`;
