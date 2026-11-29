# Shader effects for any page

Each effect is one script file. Add it to a page and the page is drawn through a WebGPU shader, with the effect laid
over it. The page stays a working web page: its text can be selected, its links followed and its forms filled in.

```html
<script src="fx-snow.js" defer></script>
```

That is all a page needs. The effect starts when the page has loaded.

The files are `fx-ripples.js`, `fx-godrays.js`, `fx-cobwebs.js`, `fx-snow.js`, `fx-smoke.js`, `fx-water.js`,
`fx-neon.js`, `fx-caustics.js`, `fx-rain.js`, `fx-dissolve.js`, `fx-ink.js` and `fx-garden.js`. Each is 18 to 27 kB
gzipped, and needs no other file.

## Where it runs

Only in a browser that has HTML-in-Canvas and WebGPU: Chrome 157 or later. Anywhere else the script does nothing. The
page is left exactly as it was, and one line in the console says why.

If the visitor has asked their system for reduced motion, the effect does not start. It starts if they turn it on
with your control.

## Give your visitors a way to turn it off

The script adds no button of its own: the page's design is yours. An effect that moves for more than five seconds
needs a way to stop it (WCAG 2.2.2), so add a button and name it on the script tag:

```html
<button id="fx-toggle" hidden>Snow</button>
<script src="fx-snow.js" data-fx-control="#fx-toggle" defer></script>
```

The script shows the button only once the effect can run. It sets `aria-pressed` to say whether the effect is on, and
pressing it turns the effect on and off. The words on the button are yours.

From your own script, `window.fx` has `on()`, `off()`, `toggle()` and `state()`. Each change fires an `fx:state`
event on `document`, with the state as its `detail`.

## Only part of the page

```html
<script src="fx-rain.js" data-fx-root="main" defer></script>
```

`data-fx-root` takes a CSS selector, and only that element is drawn through the shader. If it matches nothing, the
effect does not start.

The effect still covers the whole window. Anything outside that element that a visitor needs to click must be inside
it, or positioned (fixed, absolute or sticky) so that it is drawn above the effect. A plain button outside it can be
reached by the keyboard but not by the mouse.

## Settings

Each setting is an attribute on the script tag. A value outside the range is held to its end. One the script does not
know is ignored, with a warning in the console.

```html
<script src="fx-snow.js" data-flakes="3000" data-wind="1.5" defer></script>
```

| File             | Settings (range, usual value)                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `fx-ripples.js`  | `data-strength` 0–2 (1), `data-speed` 0.5–2 (1), `data-life` 1–4 seconds (2.2), `data-bend` 0–2 (1)                             |
| `fx-godrays.js`  | `data-brightness` 0.25–1.5 (1), `data-shadow` 0–1 (0.32), `data-reach` 320–1280 px (640)                                        |
| `fx-cobwebs.js`  | `data-threads` 0.2–1 (0.6), `data-spacing` 8–24 px (13), `data-regrow` 5–60 seconds (20)                                        |
| `fx-snow.js`     | `data-flakes` 300–6,000 (1,500), `data-size` 0.5–2 (1), `data-wind` 0–2 (1), `data-glints` 0–2 (1)                              |
| `fx-smoke.js`    | `data-fire` 0–1.3 (0.85), `data-smoke` 0–2 (1), `data-rise` 0.5–2 (1)                                                           |
| `fx-water.js`    | `data-amount` 1,500–64,000 (16,000), `data-flow` 0.5–1.5 (1), `data-thickness` 0–0.2 (0.06)                                     |
| `fx-neon.js`     | `data-brightness` 0.25–1 (1), `data-width` 50–200 px (110), `data-flicker` 0–2 (1)                                              |
| `fx-caustics.js` | `data-brightness` 0–1.5 (1), `data-scale` 200–900 px (460), `data-speed` 0–2 (1)                                                |
| `fx-rain.js`     | `data-drops` 0.2–1 (0.6), `data-size` 0.5–1 (1), `data-bend` 0–6 px (6)                                                         |
| `fx-dissolve.js` | `data-brush` 16–96 px (40), `data-speed` 600–3,000 px a second (1,400), `data-gravity` 0–2 (0), `data-reform` 0.5–6 seconds (2) |
| `fx-ink.js`      | `data-brush` 16–96 px (48), `data-spread` 0.25–2 (1), `data-dries` 2–20 seconds (6), `data-fades` 5–120 seconds (40)            |
| `fx-garden.js`   | `data-grows` 5–60 seconds (20), `data-reading` 0–1 (0.5), `data-sway` 0–2 (1)                                                   |

Snow's flakes and water's amount are for a 1280 by 800 window, and scale with the window's area.

## Light pages and dark pages

The script reads your page's background colour. On a dark page the lights (Godrays, Caustics, Neon, Smoke and fire,
Water) brighten it. On a light page they shade it instead, and the effects use darker colours that show against it.
Ink bleed uses the colours of your own page: the ink is the colour of the text or box it runs out of.

The background must be a plain colour. Over a gradient or an image, only Ripples and Rain run; the others do not start,
and the console says why.

To use your own colours, set any of these on the element that is drawn (`body`, or your `data-fx-root`):

```css
body {
  --fx-snow: #9ab;
  --fx-flame: #e60;
}
```

The names are `--fx-light`, `--fx-web`, `--fx-neon-warm`, `--fx-neon-cool`, `--fx-caustic`, `--fx-snow`,
`--fx-snow-glint`, `--fx-flame`, `--fx-smoke`, `--fx-water`, `--fx-moss`, `--fx-petal` and `--fx-text`. Rain's drops are drawn in your text's
colour unless `--fx-text` says otherwise.

## Text stays readable

Beside text, the lights are held back, so black text on white keeps 7:1 contrast and a dark border on white keeps 3:1.
This is measured for black and near-black text on white, and for this site's own dark page. With paler text or a
paler border, the light or shade can bring it below your own contrast: check your page with the effect running.

Cobweb threads and snowflakes are not held back beside text. Rain bends the page under its drops by up to 6 pixels.
Dissolve breaks the text itself apart for a moment when a visitor swipes quickly across it; left alone for two seconds,
the page is exactly as it was. Ink and the garden are held back beside text, as the lights are.

## What changes on your page while the effect is on

The page is moved into a canvas, and it scrolls inside the canvas, not the window. That changes some things, and turning
the effect off puts them all back:

- **Scrolling.** The window does not scroll, so `window.scrollY` stays 0, `window.scrollTo` does nothing and a scroll
  listener on `window` does not fire. `#section` links still work.
- **`body > …` selectors** stop matching, because the page's content is moved into a wrapper inside `body`. `body`'s
  own margin, padding and border are carried over to the wrapper. Its `display` (flex or grid), `width` and position
  are not.
- **Fixed elements** stay where they are on the screen. Each is given a `translate` to stay put, and a `translate`
  your own script changes later is overridden while the effect is on.
- **Sticky elements** and **modal dialogs** work as usual.
- **Content security policy.** The script adds its styles as a constructed stylesheet, so a policy that forbids inline
  styles does not stop it.
- **Garden** remembers where your visitor lingered for as long as the page is open, across turning the effect off and
  on. It saves nothing: a reload starts bare.

Only one effect runs on a page. A second effect's script does nothing and says so in the console.
