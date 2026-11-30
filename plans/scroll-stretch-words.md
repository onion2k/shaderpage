# Scroll stretch: the words

Draft by Claude, 2026-11-30; Chris said they stand the same day. Moving the scroll's bend out of Ripples makes these sentences untrue.
For each, this file gives what it says now and what it would say, then the words the menu shows. Change anything: the
page and the readmes are changed from this file as it stands when you hand it back. Nothing here is a claim about the
world beyond this site, so no source is needed.

## The lede (hero)

Now:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire, water, ink, dust or a garden, or for something quieter: shadows, paper, or the shade of leaves.
> Underneath, it is still a web page.

Draft:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer or press anywhere, and the page ripples. Pick another effect at the top for light, weather,
> fire, water, ink, dust or a garden, for a page that stretches as you scroll it, or for something quieter: shadows,
> paper, or the shade of leaves. Underneath, it is still a web page.

## Questions: "Is the page redrawn all the time?"

Now, the first sentence:

> With Ripples, Dissolve, Ink bleed, Shadows and Paper, no.

Draft:

> With Ripples, Scroll stretch, Dissolve, Ink bleed, Shadows and Paper, no.

The rest of the answer stands, since it already says frames are drawn "as you scroll it".

## The menu

The new entry, last: **Scroll stretch**. Its settings, as the panel shows them:

| Setting      | Range    | Usual | Note |
| ------------ | -------- | ----- | ---- |
| Stretch      | ×0 to ×2 | ×1    |      |
| Colour split | ×0 to ×2 | ×1    |      |

Ripples loses **Scroll bend**. It keeps Strength, Speed and Lasts.

## The drop-in readme (`fx/README.md`)

- **The file list** adds `fx-stretch.js`: "… `fx-paper.js`, `fx-dapple.js` and `fx-stretch.js`."
- **Settings:**
  - The `fx-ripples.js` row loses `data-bend` 0–2 (1).
  - A new row: `fx-stretch.js`: `data-stretch` 0–2 (1), `data-split` 0–2 (1).
- **Light pages and dark pages**, now:

  > Over a gradient or an image, only Ripples and Rain run;

  Draft:

  > Over a gradient or an image, only Ripples, Rain and Scroll stretch run;
- **A new line under "What changes on your page while the effect is on":**

  > **Ripples** no longer bends the page as it scrolls; that is Scroll stretch, `fx-stretch.js`. A `data-bend` on
  > `fx-ripples.js` is now ignored, with a line in the console.

## The project readme (`README.md`)

- **Counts:** "fifteen" becomes "sixteen", in three places.
- **The standalone files' table** adds `fx-stretch.js`, Scroll stretch.
- **The fixtures line**, now:

  > a gradient background, which only Ripples and Rain run over

  Draft:

  > a gradient background, which only Ripples, Rain and Scroll stretch run over
- **The brochure links** add a row:

  | Effect | Link | What it changes |
  | --- | --- | --- |
  | Scroll stretch | `?effect=stretch&stretch=1.5&split=0.5` | more stretch, less colour split |

  It is checked on the live site once that is deployed.
