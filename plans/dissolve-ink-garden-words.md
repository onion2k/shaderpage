# Dissolve, Ink bleed and Garden: the words

Draft by Claude, 2026-11-29, for Chris to edit. These are the sentences the three new effects make untrue, on the page
and in the drop-in files' readme, each with what it says now and what it would say, and the words the menu shows. Change
anything; the page and the readme are changed from this file as it stands when you hand it back. Nothing here is a claim
about the world beyond this site, so no source is needed. The one figure kept ("600 ms") is _measured here_, as before.

## The lede (hero)

Now:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire or water. Underneath, it is still a web page.

Draft:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire, water, ink, dust or a garden. Underneath, it is still a web page.

## Questions: "Does the effect move what I can click?"

Now:

> No. Clicks land where the page was laid out. As a shockwave passes, it pushes what you see aside by up to 22 pixels
> for a moment, and it is gone in about two seconds. Rain on the glass bends what is under a drop by up to 6 pixels. The
> other effects draw around the page's content and leave it where it is.

Draft:

> No. Clicks land where the page was laid out. As a shockwave passes, it pushes what you see aside by up to 22 pixels
> for a moment, and it is gone in about two seconds. Rain on the glass bends what is under a drop by up to 6 pixels.
> Dissolve goes furthest: a quick swipe blows the words apart into dust that drifts away, and two seconds later it all
> flies home. A button you can only see as dust still works where it was. The other effects draw around the page's
> content and leave it where it is.

## Questions: "Is the page redrawn all the time?"

Now:

> With Ripples, no. The page is handed to the graphics card only when it changes, and frames are drawn only while
> something is moving. At rest it draws nothing. **Measured here:** no frames and no uploads over 600 ms at rest. The
> other effects are always moving, so they draw every frame while they are chosen, but the page itself is still handed
> over only when it changes.

Draft:

> With Ripples, Dissolve and Ink bleed, no. The page is handed to the graphics card only when it changes, and frames are
> drawn only while something is moving: a ripple, dust, or ink that is still wet or fading. At rest they draw nothing.
> **Measured here:** no frames and no uploads over 600 ms at rest. The other effects are always moving, so they draw
> every frame while they are chosen, but the page itself is still handed over only when it changes.

## The menu

The three new entries, after Rain on the glass: **Dissolve**, **Ink bleed**, **Garden**.

Their settings, as the panel shows them (label, then the note under it where there is one):

| Effect    | Setting          | Range                   | Usual | Note                           |
| --------- | ---------------- | ----------------------- | ----- | ------------------------------ |
| Dissolve  | Brush            | 16 to 96 px             | 40    |                                |
| Dissolve  | Breaks at        | 600 to 3,000 px/s       | 1,400 | How fast the pointer must move |
| Dissolve  | Gravity          | ×0 to ×2                | ×0    | At ×0 the grains only drift    |
| Dissolve  | Comes back after | 0.5 to 6 s              | 2 s   |                                |
| Ink bleed | Brush            | 16 to 96 px             | 48    |                                |
| Ink bleed | Spread           | ×0.25 to ×2             | ×1    |                                |
| Ink bleed | Dries in         | 2 to 20 s               | 6 s   |                                |
| Ink bleed | Fades after      | 5 to 120 s              | 40 s  |                                |
| Garden    | Flowers after    | 5 to 60 s               | 20 s  | Of the pointer held still      |
| Garden    | Reading counts   | 0% to 100%              | 50%   |                                |
| Garden    | Sway             | ×0 to ×2                | ×1    |                                |

## The readme (`fx/README.md`)

### The list of files

Now:

> The files are `fx-ripples.js`, `fx-godrays.js`, `fx-cobwebs.js`, `fx-snow.js`, `fx-smoke.js`, `fx-water.js`,
> `fx-neon.js`, `fx-caustics.js` and `fx-rain.js`. Each is 18 to 26 kB gzipped, and needs no other file.

Draft (the sizes measured 2026-11-29: 18.4 to 26.2 kB):

> The files are `fx-ripples.js`, `fx-godrays.js`, `fx-cobwebs.js`, `fx-snow.js`, `fx-smoke.js`, `fx-water.js`,
> `fx-neon.js`, `fx-caustics.js`, `fx-rain.js`, `fx-dissolve.js`, `fx-ink.js` and `fx-garden.js`. Each is 18 to 27 kB
> gzipped, and needs no other file.

### Settings: three new rows

> | `fx-dissolve.js` | `data-brush` 16–96 px (40), `data-speed` 600–3,000 px a second (1,400), `data-gravity` 0–2 (0), `data-reform` 0.5–6 seconds (2) |
> | `fx-ink.js` | `data-brush` 16–96 px (48), `data-spread` 0.25–2 (1), `data-dries` 2–20 seconds (6), `data-fades` 5–120 seconds (40) |
> | `fx-garden.js` | `data-grows` 5–60 seconds (20), `data-reading` 0–1 (0.5), `data-sway` 0–2 (1) |

### Light pages and dark pages

Now (first paragraph):

> The script reads your page's background colour. On a dark page the lights (Godrays, Caustics, Neon, Smoke and fire,
> Water) brighten it. On a light page they shade it instead, and the effects use darker colours that show against it.

Draft:

> The script reads your page's background colour. On a dark page the lights (Godrays, Caustics, Neon, Smoke and fire,
> Water) brighten it. On a light page they shade it instead, and the effects use darker colours that show against it.
> Ink bleed uses the colours of your own page: the ink is the colour of the text or box it runs out of.

Now (the colour names):

> The names are `--fx-light`, `--fx-web`, `--fx-neon-warm`, `--fx-neon-cool`, `--fx-caustic`, `--fx-snow`,
> `--fx-snow-glint`, `--fx-flame`, `--fx-smoke`, `--fx-water` and `--fx-text`.

Draft:

> The names are `--fx-light`, `--fx-web`, `--fx-neon-warm`, `--fx-neon-cool`, `--fx-caustic`, `--fx-snow`,
> `--fx-snow-glint`, `--fx-flame`, `--fx-smoke`, `--fx-water`, `--fx-moss`, `--fx-petal` and `--fx-text`.

### Text stays readable

Now (second paragraph):

> Cobweb threads and snowflakes are not held back beside text. Rain bends the page under its drops by up to 6 pixels.

Draft:

> Cobweb threads and snowflakes are not held back beside text. Rain bends the page under its drops by up to 6 pixels.
> Dissolve breaks the text itself apart for a moment when a visitor swipes quickly across it; left alone for two
> seconds, the page is exactly as it was. Ink and the garden are held back beside text, as the lights are.

### A new paragraph, under "What changes on your page while the effect is on"

> - **Garden** remembers where your visitor lingered for as long as the page is open, across turning the effect off and
>   on. It saves nothing: a reload starts bare.
