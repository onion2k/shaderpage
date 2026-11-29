# htmlgpu

An ordinary web page drawn through a WebGPU shader, using the browser's HTML-in-Canvas feature, so that effects can
be laid over a page that stays a working web page: its text can be selected, its links followed and its forms filled
in.

The project is two things built on one core (`src/fx/`):

- **The brochure** (`index.html`): a demo page with a menu of nine effects and each effect's settings.
- **The standalone files**: one script per effect, `fx-<id>.js`, that can be dropped into any page.

Both need Chrome 157 or later (HTML-in-Canvas and WebGPU). Anywhere else the page is left as it is.

## The standalone files

### Building them

```bash
npm install
```

```bash
npm run build
```

The build writes nine files to `dist/fx/`, each a single classic script with nothing else to load, and copies the page
author's readme beside them:

| File             | Effect         |
| ---------------- | -------------- |
| `fx-ripples.js`  | Ripples        |
| `fx-godrays.js`  | Godrays        |
| `fx-cobwebs.js`  | Cobwebs        |
| `fx-snow.js`     | Snow           |
| `fx-smoke.js`    | Smoke and fire |
| `fx-water.js`    | Water          |
| `fx-neon.js`     | Neon           |
| `fx-caustics.js` | Caustics       |
| `fx-rain.js`     | Rain           |

Each is 18 to 26 kB gzipped. To build only these, without the brochure, run `npm run build:drop`.

### Using one on a page

Copy one file next to your page and add it with a script tag:

```html
<script src="fx-snow.js" defer></script>
```

The effect starts once the page has loaded.

### Loading from a CDN

The built files are committed in `dist/fx/`, so a page can load one straight from this repository through jsDelivr:

```html
<script src="https://cdn.jsdelivr.net/gh/onion2k/shaderpage@main/dist/fx/fx-snow.js" defer></script>
```

Swap `fx-snow.js` for any of the nine. `@main` follows the branch and is cached by jsDelivr for up to about 12 hours;
put a commit hash or a tag in its place (`@ab67872`) for a file that does not change under you.

Do not use a `raw.githubusercontent.com` link. GitHub serves those as `text/plain` with `X-Content-Type-Options:
nosniff`, so the browser refuses to run the script. Only one effect runs on a page; a second script does nothing and says so
in the console.

Give visitors a way to turn it off (WCAG 2.2.2). The script adds no button of its own, but it drives one you name:

```html
<button id="fx-toggle" hidden>Snow</button>
<script src="fx-snow.js" data-fx-control="#fx-toggle" defer></script>
```

The button is shown only once the effect can run, and its `aria-pressed` says whether the effect is on. If the visitor
has asked for reduced motion, the effect starts off until they press it.

Other attributes on the script tag:

- `data-fx-root="main"`: draw only that element through the shader, not the whole `body`.
- `data-<setting>="<value>"`: each effect's settings, for example `data-flakes="3000" data-wind="1.5"` on snow.
  A value outside its range is held to its end; an unknown name is ignored with a warning.

From your own script, `window.fx` has `on()`, `off()`, `toggle()` and `state()`, and each change fires an `fx:state`
event on `document` with the state as its `detail`. Colours can be set with `--fx-*` custom properties on the element
that is drawn.

### The full guide

[`fx/README.md`](fx/README.md) is the readme for a page's author, and is copied to `dist/fx/README.md` by the build. It
has every effect's settings with their ranges and defaults, the `--fx-*` colour names, how light and dark pages are
treated, what contrast is held beside text, and what changes on a page while an effect is on (the page scrolls inside
the canvas, not the window, so `window.scrollY` stays 0; `body > …` selectors stop matching). Read it before putting an
effect on a real page.

### Trying them locally

```bash
npm run build
```

```bash
npm run dev
```

Then open a fixture page on the dev server with an effect chosen by `?fx=<id>`, for example
`http://localhost:5182/fixtures/light.html?fx=snow`. The fixtures load the built files from `dist/fx/`, so build first.
They are `light.html` (a white page), `dark.html`, `root.html` (`data-fx-root`), `control.html` (`data-fx-control`),
`gradient.html` (a gradient background, which only Ripples and Rain run over) and `two.html` (two scripts).

## Working on the project

- `npm run dev`: the brochure on the Vite dev server, port 5182.
- `npm run check:quick`: formatting, types, lint and the unit tests (the pre-commit hook).
- `npm run check`: the quick check, the build, then every Playwright spec in `smoke/`. It drives the installed Google
  Chrome headless, not Playwright's bundled Chromium, which is too old for HTML-in-Canvas.
- `npm run drop`: builds, then runs only the standalone files' specs.

`CLAUDE.md` holds the layout, the gates and what is not tested. The plans in `plans/` say what was built and why;
`plans/drop-in.md` is the standalone files' plan.
