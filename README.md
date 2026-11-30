# htmlgpu

An ordinary web page drawn through a WebGPU shader, using the browser's HTML-in-Canvas feature, so that effects can
be laid over a page that stays a working web page: its text can be selected, its links followed and its forms filled
in.

The project is two things built on one core (`src/fx/`):

- **The brochure** (`index.html`): a demo page with a menu of sixteen effects and each effect's settings.
- **The standalone files**: one script per effect, `fx-<id>.js`, that can be dropped into any page.

Both need Chrome 157 or later (HTML-in-Canvas and WebGPU). Anywhere else the page is left as it is.

## The brochure online

The brochure is at [shader.ooer.com](https://shader.ooer.com/). Its address can name an effect and its settings, so a link opens the page
with that effect running: `?effect=<id>`, then any of that effect's settings as `<name>=<value>`.

| Effect            | Link                                                                                                                     | What it changes                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Ripples           | [?effect=ripples&strength=1.4&life=3.5](https://shader.ooer.com/?effect=ripples&strength=1.4&life=3.5)                   | stronger, longer-lived ripples              |
| Godrays           | [?effect=godrays&brightness=1.4&reach=1080](https://shader.ooer.com/?effect=godrays&brightness=1.4&reach=1080)           | brighter light that reaches further         |
| Cobwebs           | [?effect=cobwebs&threads=1&spacing=10](https://shader.ooer.com/?effect=cobwebs&threads=1&spacing=10)                     | every thread, closer together               |
| Snow              | [?effect=snow&flakes=4000&wind=1.6](https://shader.ooer.com/?effect=snow&flakes=4000&wind=1.6)                           | more snow on a stronger wind                |
| Smoke and fire    | [?effect=smoke&fire=1.3&rise=1.5](https://shader.ooer.com/?effect=smoke&fire=1.3&rise=1.5)                               | the most fire, rising faster                |
| Water             | [?effect=water&amount=40000&flow=1.3](https://shader.ooer.com/?effect=water&amount=40000&flow=1.3)                       | more water, running faster                  |
| Neon              | [?effect=neon&width=200&flicker=2](https://shader.ooer.com/?effect=neon&width=200&flicker=2)                             | the widest glow, flickering most            |
| Caustics          | [?effect=caustics&scale=300&speed=0.5](https://shader.ooer.com/?effect=caustics&scale=300&speed=0.5)                     | a finer pattern, moving slowly              |
| Rain on the glass | [?effect=rain&drops=1&bend=3](https://shader.ooer.com/?effect=rain&drops=1&bend=3)                                       | the most drops, bending the page less       |
| Dissolve          | [?effect=dissolve&brush=64&gravity=1](https://shader.ooer.com/?effect=dissolve&brush=64&gravity=1)                       | a wider brush, and the grains fall          |
| Ink bleed         | [?effect=ink&spread=2&dries=12](https://shader.ooer.com/?effect=ink&spread=2&dries=12)                                   | ink that spreads furthest and dries slowly  |
| Garden            | [?effect=garden&grows=5](https://shader.ooer.com/?effect=garden&grows=5)                                                 | a garden that grows four times as fast      |
| Shadows           | [?effect=shadows&depth=12&softness=20&angle=-30](https://shader.ooer.com/?effect=shadows&depth=12&softness=20&angle=-30) | deep, soft shadows, lit from the upper left |
| Paper             | [?effect=paper&grain=2&fibres=2](https://shader.ooer.com/?effect=paper&grain=2&fibres=2)                                 | the most grain and fibre                    |
| Dappled shade     | [?effect=dapple&leaf=160&breeze=0.5](https://shader.ooer.com/?effect=dapple&leaf=160&breeze=0.5)                         | large leaves in a light breeze              |
| Scroll stretch    | [?effect=stretch&stretch=1.5&split=0.5](https://shader.ooer.com/?effect=stretch&stretch=1.5&split=0.5)                   | more stretch, less colour split             |

- An effect on its own opens at its usual settings: [https://shader.ooer.com/?effect=snow](https://shader.ooer.com/?effect=snow).
- A `#section` goes on the end as usual: [https://shader.ooer.com/?effect=paper&grain=2#questions](https://shader.ooer.com/?effect=paper&grain=2#questions).
- The setting names, ranges and usual values are the same as the standalone files' `data-*` attributes, listed in
  [`fx/README.md`](fx/README.md). A value outside its range is held to its end, and a name the effect does not have is
  ignored with a line in the console.
- The address follows the menu: choosing an effect or letting go of a slider rewrites it (with no new history entry), so
  the address bar is always a link to what is on screen.
- If the visitor has asked for reduced motion, a link to a moving effect opens with the effect chosen but off, until they
  turn it on. Shadows and Paper do not move, so they start on.

## The standalone files

### Building them

```bash
npm install
```

```bash
npm run build
```

The build writes sixteen files to `dist/fx/`, each a single classic script with nothing else to load, and copies the page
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
| `fx-dissolve.js` | Dissolve       |
| `fx-ink.js`      | Ink bleed      |
| `fx-garden.js`   | Garden         |
| `fx-shadows.js`  | Shadows        |
| `fx-paper.js`    | Paper          |
| `fx-dapple.js`   | Dappled shade  |
| `fx-stretch.js`  | Scroll stretch |

Each is 18 to 27 kB gzipped. To build only these, without the brochure, run `npm run build:drop`.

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

Swap `fx-snow.js` for any of the sixteen. `@main` follows the branch and is cached by jsDelivr for up to about 12 hours;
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
`gradient.html` (a gradient background, which only Ripples, Rain and Scroll stretch run over) and `two.html` (two scripts).

## Working on the project

- `npm run dev`: the brochure on the Vite dev server, port 5182.
- `npm run check:quick`: formatting, types, lint and the unit tests (the pre-commit hook).
- `npm run check`: the quick check, the build, then every Playwright spec in `smoke/`. It drives the installed Google
  Chrome headless, not Playwright's bundled Chromium, which is too old for HTML-in-Canvas.
- `npm run drop`: builds, then runs only the standalone files' specs.

`CLAUDE.md` holds the layout, the gates and what is not tested. The plans in `plans/` say what was built and why;
`plans/drop-in.md` is the standalone files' plan.
