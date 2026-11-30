# Shadows, Paper and Dappled shade: the words

Draft by Claude, 2026-11-30; Chris said they stand the same day, and they are applied. These are the sentences the three quiet effects make untrue, on the
page and in the drop-in files' readme, each with what it says now and what it would say, and the words the menu shows.
Change anything; the page and the readme are changed from this file as it stands when you hand it back. Nothing here is
a claim about the world beyond this site, so no source is needed. The one figure kept ("600 ms") is _measured here_, as
before.

## The lede (hero)

Now:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire, water, ink, dust or a garden. Underneath, it is still a web page.

Draft:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire, water, ink, dust or a garden, or for something quieter: shadows, paper, or the shade of leaves.
> Underneath, it is still a web page.

## Questions: "Is the page redrawn all the time?"

Now:

> With Ripples, Dissolve and Ink bleed, no. The page is handed to the graphics card only when it changes, and frames are
> drawn only while something is moving: a ripple, dust, or ink that is still wet or fading. At rest they draw nothing.
> **Measured here:** no frames and no uploads over 600 ms at rest. The other effects are always moving, so they draw
> every frame while they are chosen, but the page itself is still handed over only when it changes.

Draft:

> With Ripples, Dissolve, Ink bleed, Shadows and Paper, no. The page is handed to the graphics card only when it
> changes, and frames are drawn only while something is moving: a ripple, dust, ink that is still wet or fading, or the
> page as you scroll it. At rest they draw nothing. **Measured here:** no frames and no uploads over 600 ms at rest. The
> other effects are always moving, so they draw every frame while they are chosen, but the page itself is still handed
> over only when it changes.

## Questions: "What if I would rather it kept still?"

Now:

> Use the effects control at the top. Where your system asks for reduced motion, effects start off. The Effect menu
> beside it chooses which effect runs, and choosing one turns effects on.

Draft:

> Use the effects control at the top. Where your system asks for reduced motion, effects start off. The Effect menu
> beside it chooses which effect runs, and choosing one turns effects on. Shadows and Paper do not move at all, so they
> stay on whatever your system asks.

The plan asked for a note on the control itself when reduced motion is set and the effect chosen is still. My
recommendation is to leave the control's words as they are ("Effects: on"): in the brochure a still effect is on only
because the visitor chose it, and the answer above says why it stays on. Say if you want a note there as well.

## The menu

The three new entries, after Garden: **Shadows**, **Paper**, **Dappled shade**. At a desk's width the radios now stand
in two columns, read down the first and then the second, so that all fifteen show without scrolling the panel.

Their settings, as the panel shows them (label, then the note under it where there is one):

| Effect        | Setting    | Range         | Usual  | Note                  |
| ------------- | ---------- | ------------- | ------ | --------------------- |
| Shadows       | Depth      | 1 to 16 px    | 4 px   |                       |
| Shadows       | Softness   | 2 to 24 px    | 10 px  |                       |
| Shadows       | Strength   | ×0 to ×2      | ×1     |                       |
| Shadows       | Light from | −45° to 45°   | 0°     | 0° is straight above  |
| Paper         | Grain      | ×0 to ×2      | ×1     |                       |
| Paper         | Fibres     | ×0 to ×2      | ×1     |                       |
| Paper         | Grain size | 1 to 4 px     | 1.5 px |                       |
| Dappled shade | Strength   | ×0 to ×2      | ×1     |                       |
| Dappled shade | Leaf size  | 40 to 200 px  | 90 px  |                       |
| Dappled shade | Breeze     | ×0 to ×2      | ×1     |                       |

## The readme (`fx/README.md`)

### The list of files

Now:

> The files are `fx-ripples.js`, `fx-godrays.js`, `fx-cobwebs.js`, `fx-snow.js`, `fx-smoke.js`, `fx-water.js`,
> `fx-neon.js`, `fx-caustics.js`, `fx-rain.js`, `fx-dissolve.js`, `fx-ink.js` and `fx-garden.js`. Each is 18 to 27 kB
> gzipped, and needs no other file.

Draft (the sizes measured 2026-11-30: 18.6 to 26.5 kB):

> The files are `fx-ripples.js`, `fx-godrays.js`, `fx-cobwebs.js`, `fx-snow.js`, `fx-smoke.js`, `fx-water.js`,
> `fx-neon.js`, `fx-caustics.js`, `fx-rain.js`, `fx-dissolve.js`, `fx-ink.js`, `fx-garden.js`, `fx-shadows.js`,
> `fx-paper.js` and `fx-dapple.js`. Each is 18 to 27 kB gzipped, and needs no other file.

### Where it runs

Now:

> If the visitor has asked their system for reduced motion, the effect does not start. It starts if they turn it on
> with your control.

Draft:

> If the visitor has asked their system for reduced motion, the effect does not start. It starts if they turn it on
> with your control. Shadows and Paper are the exception: nothing in them moves, so they start either way.

### Settings: three new rows

> | `fx-shadows.js` | `data-depth` 1–16 px (4), `data-softness` 2–24 px (10), `data-strength` 0–2 (1), `data-angle` −45–45 degrees from straight above (0) |
> | `fx-paper.js` | `data-grain` 0–2 (1), `data-fibres` 0–2 (1), `data-size` 1–4 px (1.5) |
> | `fx-dapple.js` | `data-strength` 0–2 (1), `data-leaf` 40–200 px (90), `data-breeze` 0–2 (1) |

### The colour names

Now:

> The names are `--fx-light`, `--fx-web`, `--fx-neon-warm`, `--fx-neon-cool`, `--fx-caustic`, `--fx-snow`,
> `--fx-snow-glint`, `--fx-flame`, `--fx-smoke`, `--fx-water`, `--fx-moss`, `--fx-petal` and `--fx-text`.

Draft:

> The names are `--fx-light`, `--fx-web`, `--fx-neon-warm`, `--fx-neon-cool`, `--fx-caustic`, `--fx-snow`,
> `--fx-snow-glint`, `--fx-flame`, `--fx-smoke`, `--fx-water`, `--fx-moss`, `--fx-petal`, `--fx-sun`, `--fx-leaf` and
> `--fx-text`. Dappled shade uses `--fx-sun` for its flecks of light on a dark page, and `--fx-leaf` for its shade on a
> light one.

### Text stays readable

Now (second paragraph):

> Cobweb threads and snowflakes are not held back beside text. Rain bends the page under its drops by up to 6 pixels.
> Dissolve breaks the text itself apart for a moment when a visitor swipes quickly across it; left alone for two
> seconds, the page is exactly as it was. Ink and the garden are held back beside text, as the lights are.

Draft:

> Cobweb threads and snowflakes are not held back beside text. Rain bends the page under its drops by up to 6 pixels.
> Dissolve breaks the text itself apart for a moment when a visitor swipes quickly across it; left alone for two
> seconds, the page is exactly as it was. Ink and the garden are held back beside text, as the lights are. Shadows casts
> no shadow from text and none onto the ground beside it. Paper changes the ground by a level or two beside text. On a
> light page, Dappled shade's shade reaches right up to the text, since it only darkens the paper under dark type.

### A new paragraph, under "What changes on your page while the effect is on"

> - **Shadows** casts from anything your page paints a background on: cards, buttons, fields, and a coloured band such
>   as a header. An element with a `box-shadow` of its own gets a second shadow; leave Shadows off on such a page, or
>   take the page's own shadows away.
