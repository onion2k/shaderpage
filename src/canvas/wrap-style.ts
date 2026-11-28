// The style a wrapped page needs, carried by the wrap itself (wrap.ts adopts it as a constructed stylesheet while the page is in
// the canvas, and takes it out again; not an inline <style>, which a strict CSP would block), so that a host page needs no stylesheet of ours. Every name is one attribute,
// `data-htmlgpu-fx`, which no other page is likely to use: on `html` it says the page is in the canvas (and, as
// "masked", that the effect drawn paints its own ground), on the canvas it is "canvas" and on the one drawable child, the
// scrolling container, it is "page". The container's ground is not written here: it is set from the colour that was
// read from the page, as an inline style, so this text holds no colour. Pure.

/** The attribute every part of the wrap is named by. */
export const FX_ATTR = 'data-htmlgpu-fx';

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
`;
