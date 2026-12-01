# htmlgpu

A demo site: an ordinary brochure page drawn through a WebGPU shader, using the browser's HTML-in-Canvas
feature, so that effects can be laid over a page that stays a working web page. The plans are
`plans/shader-brochure.md` (the page, the canvas, the ripple) and `plans/shader-effects.md` (the effect menu and eight
more effects) and `plans/effect-settings.md` (each effect's settings in the menu) and `plans/drop-in.md` (one script file per effect) and `plans/dissolve-ink-garden.md` (three more effects: Dissolve, Ink bleed, Garden) and `plans/quiet-effects.md` (three quiet ones: Shadows, Paper, Dappled shade) and `plans/deep-link.md` (the effect and its settings in the address) and `plans/scroll-stretch.md` (the scroll's bend out of Ripples into Scroll stretch) and `plans/covering-ground.md` (a host page's ground read from what covers it) and `plans/ground-map.md` (a ground colour for each band of the page, not one for the whole page); they say what was built and why.

Updated on 2026-12-01 after the pass of `plans/ground-map.md` (bands of colour as ground, each in its own colour, read by every shader at its pixel) and the longer brochure (`plans/longer-brochure-words.md`). Where a thing does not exist, this file says so: read it as "not yet", not as
"not wanted". The guardrails kit is not installed; the
rules in `~/projects/guardrails/GUARDRAILS.md` are the standard the work is held to, and
`~/.claude/rules/websites.md` is read when the site's files are (WCAG 2.2 AAA less 3.1.3 to 3.1.6).

## Commands

- `npm run dev`: Vite on port 5182 (strict, so a clash fails rather than moving).
- `npm run check:quick`: Prettier check, `tsc` for `src/` and for the tooling, ESLint (type-aware), then Vitest.
  It is the pre-commit hook (`.githooks/pre-commit`, wired by `npm install` through `prepare`).
- `npm run check`: the quick check, then `build`, then `smoke` (which includes the perf, look and drop-in specs). About
  6 s for the quick check and 9 min for the whole (838 unit and 529 smoke tests), on this Mac.
- Each on its own: `format` / `format:check`, `typecheck`, `lint`, `test` (Vitest, `test/**/*.test.ts`), `build`
  (typecheck, Vite, then `build:drop`), `preview`.
- `npm run build:drop`: the sixteen drop-in files, `dist/fx/fx-<id>.js`, and `fx/README.md` copied to `dist/fx/README.md`
  (`tools/build-drop.ts`). `npm run drop`: builds, then runs the drop-in specs (`drop-files`, `drop`, `host`, `light`).
  `drop:update` builds and writes the `drop` key of `smoke/perf-baseline.json` (`DROP_UPDATE=1`, `drop-files.spec.ts`);
  `perf:update` keeps that key as it was.
- `npm run smoke`: every Playwright spec in `smoke/`, against the Vite dev server on 5182. `look` runs the look spec;
  `look:update` writes its pictures; `perf` builds, then runs the perf spec; `perf:update` builds and writes
  `smoke/perf-baseline.json` (`PERF_UPDATE=1`). Only run an update when the change is meant to move the pictures or
  the baseline, and look at each picture written. The perf spec reads `dist/`, so it is run after a build.
- Playwright drives the installed Google Chrome (`channel: 'chrome'`, headless), not its bundled Chromium, which
  is version 153 and too old for HTML-in-Canvas.

## Layout

- `index.html`: the whole page as plain HTML, whole with no script. Header (skip link, site name, section nav,
  the effects control `#effects` and its note `#effects-note`, both `hidden` until the script has decided), `main` (hero, `#how`, `#gallery` (sixteen cards, one an effect), `#still`, `#own` (the drop-in), `#questions`, `#hello`; the nav names four of them),
  footer (docs link, Sources), all inside `<div id="site">`, the node that moves into the canvas. The words are `plans/shader-brochure-words.md` and, for `#gallery` and `#own`, `plans/longer-brochure-words.md` (Claude's draft, 2026-12-01, for Chris to edit); `[n]` links go to `#source-n`.
- `src/styles/tokens.css`: every colour, the font stack, the sizes, said once. `src/styles/site.css`: layout and
  look; it holds no colour literal. Both are linked from `index.html`, so they apply with script off.
- `src/link.ts`: `readLink(search)` and `writeLink(search, hash, effect, values)`, pure: `?effect=<id>&<setting>=<value>`
  (flat names, held to range and step by `roundToStep`, now in `settings.ts`), each name not read giving one `[fx] …` line
  (`console.warn`). `main.ts` passes the link's effect to `mount` as `first`, sets its values before `start()`, and
  rewrites the address with `history.replaceState` on a menu choice, a slider let go (`change`, the menu's `commit`
  hook) and Reset; never on load, never from the test API, never where effects are unavailable. Only non-default
  settings are written, and nothing for Ripples at its defaults; `test`, `break` and the `#hash` are kept.
- `src/hello.ts`: `reply(name)`, the form's words (pure). `src/main.ts`: the brochure and nothing more: reveals the form,
  owns the effects control (three states: on and off as one toggle with `aria-pressed`, and unavailable, disabled with
  a note) and its note, the menu and the settings panel, the `?test` / `?test=live` wiring of `window.site` and
  `?test&break=`. It builds the registry of the sixteen modules and calls `mount` (`src/fx/`, below), handing it the
  brochure's `measure.ts`, its token reading (`--ground` and `TINTS`) and `onState`, which it turns into the control's
  words and the menu's choice. Two more files touch the DOM beside `main.ts`, each in one job only: `src/menu.ts` (the
  effect menu's button, panel and radios, made from the catalog, and the chosen effect's settings under them, made from
  `settings.ts`: a range and its value in words for each, and Reset; beside the radios from 48rem wide, and the radios in two columns read down from 64rem (`grid-template-rows: repeat(8, auto)`, so a sixteenth effect needs that number moved); arrows, Escape
  and outside click; what a choice or a setting does is the core's, through `choose` and one `setSetting`, which keeps
  each effect's values for the visit and saves nothing) and `src/measure.ts` (reads the page's blocks as rectangles in page coordinates; it only reads).
- `src/fx/`: the generic effect core, which knows no page and no effect by name. `mount.ts`: `mount({ root, modules,
measure, ground, tints, clock, stepped, onState, first, sources })` returns the controller (`start`, `on`/`off`/`toggle`
  as the visitor's own press, `request(on)`, `choose(id)`, `setSetting`, `settings`, `state`, `hooks(id)`, `destroy`,
  and the reads the test API needs). It holds the support check, wrap and unwrap, the renderer, the loop and the frame
  decision, ripples, scroll, pointer, resize, device loss, reduced motion (`preference.ts`), each effect's settings, and
  the `request(on)` and `choose(id)` loops: the control's click, the system's reduced-motion setting and
  `site.effects()` all go through `request`, which keeps what is wanted, and one loop carries it out a step at a time,
  so a press during a wrap never starts a second wrap; `choose` builds the effect with the page still in the canvas and
  keeps the one before it drawing until it is ready. `module.ts`: `EffectModule` = `{ info, source(), kit?, setup(ctx) }`,
  where `setup` returns the optional hooks the core calls (`reset`, `remeasure`, `clear`, `uniforms`, `busy`, `simulate`, the
  four pointer hooks, and `hold`, `tubes`, `webs` for the test API). `effects/<id>.ts`: one module per effect, each
  importing only its own `.wgsl` (and, for snow, smoke, water, dissolve, ink and garden, its GPU kit), so that a bundle of one module carries
  one effect: held by `test/fx-isolation.test.ts`, which builds each module on its own and reads the output for the
  other fifteen's shader text. `busy(now)` lets an effect that is not ambient (Dissolve, Ink bleed) ask for frames while
  something of its own moves, worked out from its clock rules, never read from the GPU; `frame.ts` draws the tick it
  stops in. `feed.ts`: `feedPointer`, the stepped pointer `site.sweep` uses, outside the core so no drop-in file carries it. The core's `ground()` returns `{ colour, blocked }` and is read before the page is wrapped; a
  `blocked` reason (a background image or gradient) refuses every masked effect (`failed`, so the menu shows it, and one
  `console.info` line), and where the first effect is one, nothing starts. A `MutationObserver` on the wrapped root
  (subtree, `childList`, `class` and `style`) measures again at most once an animation frame, and asks for a paint only
  where the blocks moved; it is closed with the session, and cannot see the canvas, container, `html` or style, which are
  outside the root. The generic path: `ground.ts` (`readGround(root)`: computed `background-color` of the root's ancestors and the root, laid over white,
  then of what covers the page below it: the one child at each level whose box is half the root's area or more (`COVERS`),
  fixed ones passed over, so a white `main` on a teal `body` is the ground (`plans/covering-ground.md`); the elements
  below the root that painted are the carriers, marked `data-htmlgpu-fx="ground"` by `wrap.ts` and cleared by the
  sheet while a masked effect runs, found again on each measure by `findCarriers`; `decideGround` pure over the chain), `bands.ts` (`decideBand`, pure: a
  band is a plain colour of its own (no image, radius, `box-shadow` or side border) that fills its parent's content box,
  in the flow, 48 px or taller, and is a third of the view tall (`BAND_TALL`) or stacked against a sibling that fills the
  column; or covers half the root; `data-fx-ground` forces one, `data-fx-solid` forbids; `groundBeneath`: the innermost
  band holding an element, else the base ground; `plans/ground-map.md`), `tints.ts` (`DEFAULT_TINTS`, held equal to `tokens.css` by
  `test/fx-tints.test.ts`, and `LIGHT_TINTS`; both sets are handed to the shader, which picks by the ground under each
  pixel; `--fx-<name>` on the root sets both; rain is the root's `color`; `decideTints` pure),
  `measure-generic.ts` (`measureGeneric(ground, carriers)`: reads facts, finds bands in the same pass and judges each
  element against the ground beneath it, keeping a marked element's colour (it reads transparent while marked) and
  starting from the carriers' colours; returns `{ blocks, bands }`; `classify` pure; `h1`-`h6`, controls, `hr` and wide
  borders, and cards by background or border at 48 by 48 or more; `[data-fx-solid]` adds, `[data-fx-ignore]` leaves out
  the element and what is inside it; at most 5000 elements read) and `generic.ts` (`genericReaders(root)`: the three as
  `mount`'s options). `fixtures/minimal.html` imports `mount` and the readers directly, for `smoke/host.spec.ts`. The
  console's lines are said where they are made, each in the `[fx] …` shape of `plans/drop-in-words.md` ("In the
  console"): `plainGroundLine` (`ground.ts`, printed by `mount` once, for the first masked effect refused) and
  `badTintLine` (`tints.ts`); `GROUND_BLOCKED` is the same refusal's words for the menu and `state().reason`.
- `src/drop/`: the drop-in files. `entry.ts`: `start(module)` reads its own script tag, waits for the document, mounts
  the core with `genericReaders` and the one module, and makes `window.fx` (`on`, `off`, `toggle`, `state`) and the
  `fx:state` event; it drives the page's own toggle (`data-fx-control`: `hidden` off once effects can run, `aria-pressed`)
  and adds no button. `decide.ts`: what it decides, pure and unit-tested (`decideStart`, `parseAttributes`: `data-<setting>`
  held to the range and step of `SETTINGS`, an unknown or non-numeric one warned of and ignored; `controlView`; and the
  console lines `effectsOffLine`, `alreadyRunningLine`, `rootLine`). `<id>.ts` (sixteen): each calls `start` with its one
  `fx/effects/<id>` module, and is the entry of one built file. No test API, no dynamic import, no other request.
- `tools/build-drop.ts`: one Vite library build for each effect (`iife`, WGSL stripped as the app's is), written to
  `dist/fx/fx-<id>.js`, then `fx/README.md` copied beside them. `fx/README.md`: the readme for a page's author; its words
  are `plans/drop-in-words.md`, agreed by Chris, and every figure in it (settings, ranges, `--fx-*` names, sizes) was read
  from the code by hand, not by a test. `test/drop-checks.ts` (+ its test) reads a built file for what must not be in it.
- `fixtures/`: nine host pages, plain HTML with one script tag chosen by `?fx=<id>` (and `&fx2=` for a second):
  `light.html` (white, a fixed header, a sticky aside, cards, a form, long), `dark.html` (the same on the brochure's
  dark), `root.html` (`data-fx-root`, with a fixed element inside and one outside), `control.html` (`data-fx-control`),
  `gradient.html` (a gradient on `body`), `two.html` (two scripts), `sheet.html` (a white `main` on a teal `body`, as tombola.co.uk is built; `?swap` replaces
  `main` 1 s in, `?nested` puts a grey wrapper round it; two images from `[::1]`, another origin), `bands.html` (a white page with its content in a centred 1200 px column: a dark hero a third of the view tall, a grey
  section of bordered white cards, a white section, a teal footer band; `?gradient`, `?inset`, `?radius` keep the hero a
  card, `?swap` adds a green band 1 s in), and `minimal.html` (the core with no drop-in file).
- `src/effects/` (time is handed in; no DOM, no GPU; all pure): `catalog.ts` (the sixteen effects, their labels, and which
  are ambient, masked, brighten the ground (lighten a dark one or shade a light one) and still (no motion of their own: Shadows and Paper): said once), `ripples.ts` (ripple list), `scroll.ts` (scroll amount),
  `preference.ts` (what the effects state should be from the reduced-motion setting, whether the effect is still (a still one is on under reduced motion), and whether the visitor has used the
  control), `frame.ts` (per frame: expire, ease, say whether to draw and whether to ask for more; an ambient effect
  always asks), `uniforms.ts` (the one uniform layout, packed; 576 floats, with a light and a dark pair of tints, ending in `params`, the drawn effect's settings),
  `settings.ts` (each effect's settings, said once: label, range, step, default, words, whether it rebuilds a
  simulation, and its `params` slot; `paramsFor` packs them; the two counts, snow's flakes and water's amount, are
  carried out by `renderer.setAmount` at the next upload and restart that simulation), `boxes.ts` (the page's blocks to webs' corners, neon tube
  lines, fire's fuel lines and the shader's rectangles, each list capped), `colour.ts` (reads a token's colour text),
  `tints.ts` (which tokens each effect is handed), `light.ts` (the godray light: at the mouse, drifting with no pointer; the neon flicker), `webs.ts` (the
  cobwebs' tearing and regrowth), `sim.ts` (what the three simulations share: fixed steps from the clock, the page's move
  in whole cells, a pointer path as points), `snow.ts` (the flakes a view holds and how they start, the fixed steps, the page's move in CSS pixels, the brush, the pointer's velocity, and the wind: `windAt(x, y, t)`, `gustAt`, `gustLevel`, `breezeAt`, `pointerWind`), `smoke.ts`, `water.ts` (each simulation's script side), `dissolve.ts` (the grid and its cap, the ring of records by page
  row, `ringRow`; which pointer moves break grains, the reform, the busy window), `ink.ts` (wetting along a path, the
  busy window: wet, then the fade), `garden.ts` (the growth grid over the whole page, in page coordinates, kept for the
  visit: dwell, reading up to `READ_MAX`, seeds; never falls),
  `sources.ts` (the shared file joined in front of a shader, `withCommon`, and the halo's text: no effect's own shader, which its module imports). The shaders: `common.wgsl` (the shared struct, the
  mask, the hash, the cap helpers; `ground_at(p)` reads the ground texture at the pixel and `mode_at(g)` is
  `ground-mode.ts`'s luminance rule again, held equal by `test/fx-ground-mode.test.ts`; the mask, `lay`, `over_ground` and
  the tints go by the ground under each pixel; joined in front of each), `ground-map.wgsl` (the bands as instanced quads;
  `src/effects/ground-map.ts` culls and caps them, `BANDS_MAX` 256, pure), `ripples.wgsl` (the rings only), `stretch.wgsl` (Scroll stretch: while the page scrolls, the middle of the view lags its edges and red and blue part, `LAG` scaled by Stretch and `FRINGE` by Colour split; the bend Ripples had until `plans/scroll-stretch.md`), `godrays.wgsl`, `cobwebs.wgsl`, `snow.wgsl`,
  `smoke.wgsl`, `water.wgsl`, `neon.wgsl`, `caustics.wgsl`, `rain.wgsl`, `dissolve.wgsl` (the page with holes where grains are away, and
  the layer of loose grains over it), `ink.wgsl`, `garden.wgsl` (moss, sprouts and flowers from the growth texture, no
  compute), `shadows.wgsl` (a contact shadow from the texture's alpha, a 16-tap blur on a fixed spiral offset away from
  the light, none from text and none near it), `paper.wgsl` (grain and fibres from page coordinates), `dapple.wgsl`
  (two layers of hashed leaves and broad clumps of canopy, fixed to the view; sun on a dark ground, shade on a light
  one), `halo.wgsl` (the distance field of the
  content mask, by jump flooding, made on each upload for an effect that brightens the ground), `solid.wgsl` (a
  simulation's solid grid) `snow-flakes.wgsl` (snow's instanced flake quads, shaded and stretched along their velocity, and their glints, into an RGBA layer: coverage, coverage times shade, glint) `dissolve-grains.wgsl` (the loose grains as instanced squares, in index order), and the compute files `dissolve-step.wgsl`
  (recycle, breakup, the claim rule: clear, reserve, claim, `step_grains`; positions in page cells, so `floor` is the
  cell exactly; a slow swirl of air the grains drift on, Gravity adding a fall), `dissolve-source.wgsl` and
  `ink-source.wgsl` (each cell's content colour from the page, on upload; Dissolve's aligned to the page's own cells),
  `ink-step.wgsl` (wetting, drying, the fade, the bleed along hashed fibres), `snow-step.wgsl` (the flakes' rules, with `wind_at` written again from `windAt`, held equal by `test/snow.test.ts`; `--snow-glint` is snow's `tint2`), `smoke-step.wgsl`, `water-step.wgsl`. Comments stay in
  the source; the build strips them (see Vite, below).
- `src/canvas/`: `support.ts` (what the browser has), `sizing.ts` (grid size), `wrap.ts` (page into the drawable
  canvas and back, carrying scroll and focus; its styles are a constructed stylesheet in `document.adoptedStyleSheets`
  (`wrap-style.ts`: `WRAP_CSS`, no colour literal, and the attribute `FX_ATTR` = `data-htmlgpu-fx`, which is the only name
  a host page could meet), not an inline `<style>`, so a Content-Security-Policy that forbids inline styles does not stop
  it, and it is taken out on unwrap: `html[data-htmlgpu-fx]` is `on` or `masked`, the canvas is
  `canvas[data-htmlgpu-fx=canvas]` and the scroll container `[data-htmlgpu-fx=page]`, whose ground is an inline style from
  the colour `mount` was handed, taken away by the masked state; a given root is wrapped in place, and `document.body`
  (the default root) cannot be, so its children but for running `<script>` elements are moved into a new
  `[data-htmlgpu-fx=root]` element, and put back before the script each stood in front of, in order, on unwrap; for that
  wrapper `carryBodyBox` copies `body`'s margin, padding and border, and again on resize, writing only what differs),
  `pins.ts` (holds each `position: fixed` element in place while the page is in the canvas: found by computed position
  when wrapped and where the page changes; its scroll is cancelled by a CSS `translate` held in a rule of its own
  constructed stylesheet, changed on the container's scroll, and never written to the element's `style`; made only when
  the first is pinned; one inside an ancestor that makes its own containing block is left alone; `test/pins.test.ts` holds
  the pure parts),
  `renderer.ts` (adapter, device, a pipeline for each effect it is handed as modules, built the first time it is chosen,
  texture, halo, the ground map, upload, draw; counts nothing and imports no effect), `ground-map.ts` (the ground texture:
  `rgba8unorm`, the canvas's size, at group 0 binding 3, cleared to the base ground and each band in view drawn in its
  colour on every upload, before the halo; `readGround` reads it back for `host.spec.ts`), `field.ts` (the distance field's constants; pure), `sim-gpu.ts` (what the simulations'
  GPU modules share: their interface, the solid grid, which the first kit to build makes through `ensureSolid`), `snow-gpu.ts`, `smoke-gpu.ts`, `water-gpu.ts`, `dissolve-gpu.ts`, `ink-gpu.ts`, `garden-gpu.ts` (each one's
  textures, buffers and compute passes; the garden's has none, only its growth texture), `drawable.d.ts` (types the browser has and `lib.dom` lacks). `src/clock.ts`: real or stepped time. `src/test-api.ts`: `window.site`.
  `src/env.d.ts`: WebGPU and Vite client types.
- `src/timings.ts`: the bounded record (last 600) of script ms in the `paint` handler and the loop's tick, and
  `perFrame` which sorts it into animation frames. `smoke/perf.spec.ts` (+ `test/perf-judging.ts`, the centiles and
  `judge`, with unit tests), `smoke/look-scenes.ts` (the look scenes, said once), `smoke/rest.spec.ts` (`expectRest`), `smoke/frames.spec.ts` (the per-effect frame gate, for the brochure and for the drop-in
  files), `smoke/frame-gate.ts` (its method, shared: 120 frames, best of five windows), `smoke/drop-site.ts` (opens a
  fixture with one of the nine files, watches the `[fx]` lines of the console, reads set-up time from the page's own
  `DOMContentLoaded`), `smoke/drop.spec.ts`, `smoke/drop-files.spec.ts` and `smoke/light.spec.ts` (below).
- `vite.config.ts` and `tools/wgsl-minify.ts`: a Vite plugin serves each `.wgsl?raw` import with its comments and spare
  whitespace stripped, in the dev server and the build alike (so the smoke tests draw what ships). It keeps every token
  and every space that two tokens need; `test/wgsl-minify.test.ts` holds that by reading each shader's tokens before and
  after. The source files are not changed.
- `test/`: Vitest, in Node, no browser. `smoke/`: Playwright (`site.ts` holds the helpers: open with `?test` or `?test=live`, `settle`, `step`, pixel `diff` sorted into bands, and
  `expectRest`, which holds the rest tolerance, said once there). `smoke/screens/`: the look pictures.
- `examples/`: two pages (`html_in_canvas_sphere_demo.html`, `webgpu2.html`) kept byte for byte as first written.
  Prettier, ESLint and `tsc` do not touch them. Do not edit them.
- `plans/`: one file a plan, each with a `State:` line. Prettier does not touch them.
- Nothing is persisted: there is no save, no storage and no random number in the plan. The address carries the effect
  and its settings (`plans/deep-link.md`), so a reload of a written address keeps them; a plain address starts at the
  defaults.

## Model features

- Things the user sees: the plain page (`index.html` with `src/styles/`), and `src/hello.ts` with `src/main.ts`
  for the shape of "pure words in a module, the DOM touched in one place".
- Tools that measure: `test/contrast.ts` (WCAG contrast worked out from the standard, with its own tests) and
  `test/wgsl-layout.ts`. Table-driven tests with in-test fixtures: `test/plans.test.ts`, `test/tokens.test.ts`.

## Test API

`src/test-api.ts`, loaded only with `?test` in the address: the clock is held from the start and no animation-frame
loop runs. `window.site`: `step(seconds)` moves the clock (as frames of at most 0.1 s, the longest the scroll sum
eases in one step, so `step(1)` settles a scroll) and draws once if any frame said to, returning whether it did;
`state()` is `{ wrapped, reason, uploads, frames, ripples, scroll, grid, sizedBy, effect, failed, blocks, time, webs }`
(`effect` is the one drawn, `failed` the effects whose pipeline would not build and why, `blocks` how many were
measured, `time` the clock's seconds, `webs` each web and whether it is torn); `effect(id)` chooses an effect as the
menu does (turning effects on if they are off) and resolves once it is the one drawn or has failed; `blocks()` is the
blocks as measured; `light(x, y)` holds the godray light at a point and every neon tube at its brightest (no argument
lets go) and returns the tubes in view; `halo(points, which)` reads the distance field at points of the view;
`gust(x, y)` holds a gust of smoke at a point and `pour(x, y)` holds the water's pour (no argument lets go);
`wind(strength)` (holds a gust on the snow, CSS px a second, signed; no argument lets go), `snow(rects)`, `water(rects)` and `smoke(box)` read each simulation back from the GPU (every flake as x, y, radius, mode, timer, vx, vy, and the resting and falling counts in each rectangle; pool, particles
in solid cells and in each rectangle; density over a box). With `?test&break=<id>` that effect's shader text is made
invalid, so a failed build can be seen in the menu. `settings(effect, { name: value })` sets settings through the same
`setSetting` a slider calls and returns the values as clamped; `state().settings` is every effect's values. `effects(on)` is the same
`request(on)` the control's press calls (it does not count as the visitor's choice, so the system's setting still
moves it); `loseDevice()` destroys the GPU device; `sweep(points, seconds)` feeds the effects' own pointer hooks along a path at
stepped times (`down` per point for a press; the ripples and the shaders' pointer are not told) and `leave()` takes the
pointer away; `grains()` reads Dissolve's grains back (`content`, `home`, `loose`, `resting`, `returning`, `most` in one
cell, `inSolid`, `supported`, `away`) and `scatter(on)` holds them loose; `ink(box)` reads the ink over a box of the view
(`sum`, `max`, `mean`, `inSolid`, `wet`); `garden(rects)` reads the growth in page rectangles; `timings()` is the last 600 `{ kind: 'paint' | 'tick', at, ms }` of script work. With `?test=live` the same `window.site` has the real clock and the
real animation-frame loop, and `step` throws: `smoke/live.spec.ts` uses it, waiting on conditions, never on a fixed
time. Without `?test` none of it exists and time is real. `smoke/plain.spec.ts` runs with script off
(`javaScriptEnabled: false`) and with it on; `smoke/canvas.spec.ts` drives the canvas page as a user does;
`smoke/control.spec.ts` works the real control by mouse and keyboard; `smoke/effects.spec.ts` works the menu and holds
each new effect to the effects plan's criteria.

## Edge cases

Each path a new thing can reach, in this project's terms; the plan's own list is the fuller one.

- No script (held, `smoke/plain.spec.ts`); no HTML-in-Canvas, no `updateElementGeometry`, no WebGPU, no queue draw
  (each removed in turn, held); no adapter; device lost (held); set-up failing after the page has moved (held, with a
  context that gives none).
- Reduced motion on at load, and changed while open (both held, `smoke/control.spec.ts`; the control follows the
  setting until the visitor has pressed it, and the rule is `src/effects/preference.ts`). Ten quick presses (held).
- Resize, zoom, pixel-ratio change, rotation, and a grid past the GPU's largest texture.
- Page changes while inside the canvas (hover, typing, `<details>`, the form's reply).
- More than eight ripples; every ripple expiring.
- Focus, scroll position (held) and text selection across turning effects off and on; five turns leave one canvas
  and no listener behind (held); an address `#section` on load (held).
- Touch, and printing (printing is not reachable in the first version).
- The control is reachable by Tab alone and at least 44 by 44 in both states (held). Its width is fixed at 14rem
  for all three labels, so the nav does not move (held at 1280; at 390 and 320 the nav wraps and a wider control was not caught).
- The effect menu: keyboard, outside click, focus back on the button, 44 px targets, hidden with no script or where
  effects are unavailable, and at 200% zoom it scrolls within the view (all held, `smoke/effects.spec.ts`). An effect whose
  pipeline will not build is disabled with its reason and the one before stays (held, with `?test&break=`).
- Settings (`smoke/settings.spec.ts`): by keyboard, kept across switching effect and across off and on, default after
  reload, Reset, a setting changed while off draws nothing and leaves effects off, each setting at its ends moving the
  picture, contrast and each simulation's rules with every setting at its highest and lowest, and the panel at 320, 390
  and 200% zoom (all held). A count changed rebuilds once, on letting go (held).
- Switching effect inside the canvas keeps the canvas node, the scroll place and focus (held). Picking an effect while
  effects are off turns them on (held); reduced motion at load loads plain with the menu shown (held).
- More than 16 webs, six tubes or eight fuel headings: the nearest the top are kept (held in `test/boxes.test.ts`).
- Resize, zoom or ratio change makes snow, smoke and water again at the new grid size, so their state is lost; the
  blocks are measured again (held for blocks and for the pool's size; the loss is not tested).
- A press, a sweep or a drag on touch tears webs, brushes snow, stirs smoke and pours water: no touch test.
- A ground painted by a wrapper (`smoke/drop.spec.ts`, `smoke/light.spec.ts`, `sheet.html`): snow drawn over the white
  `main`, the lit effects at 8 levels and 7:1 and 3:1, the marks gone after off, Ripples leaving `main` alone, a swapped
  `main` marked within a frame, and the `[fx]` line counting images from another origin with no `crossorigin` (all held).
  A grey wrapper round a white sheet: both are bands, and its margin is drawn grey (held). `sheet.html`'s teal header and
  footer are bands and marked with `main` (held). Not held: a page whose base ground changes colour while open keeps the
  first reading, as a marked band keeps its colour; a page whose `body` colour shows through a header with no background
  of its own gets that header drawn in the sheet's colour.
- Bands of colour (`plans/ground-map.md`; `bands.html`, `test/fx-bands.test.ts`, `test/ground-map.test.ts`): the band
  rule at 1280 and 390 and in a centred column; the fixtures' cards stay cards; the ground texture read back holds each
  band's colour; snow over the hero and over a band added later; no flake resting on a band's edge; the lit effects
  lighten the dark hero and shade the white page by 8 levels or more with text at 7:1 and slab edges at 3:1 in each; no
  hole in Caustics; Shadows, Paper and Dappled shade per region; off puts every band back; Ripples, Rain and Scroll
  stretch clear none; a gradient, inset or rounded hero stays a card with no refusal (all held). Not held: overlapping
  positioned bands and `z-index` (drawn in document order), and a band's colour changed while marked.
- A host page (`smoke/host.spec.ts`, `fixtures/minimal.html`): `body` as the root wraps and unwraps to the same nodes in
  the same order with scroll and focus (held, with five turns); a gradient ground refuses the masked effects, and
  Ripples runs (held); a node added to the root is measured (held). Not tried: a root whose ground is a `color()` or
  `oklch()` value (it is refused, with the reason).
- The drop-in files on the fixtures (`smoke/drop.spec.ts`, held for each of the nine unless said): off and on again puts
  the page back; a browser missing a feature leaves the page untouched with one `[fx]` line; `data-fx-root` (a selector
  that matches nothing wraps nothing and says so); `data-fx-control` (shown only once effects can run, `aria-pressed`,
  events); settings by attribute (clamped; an unknown name or a value that is not a number is warned of and ignored); a
  light and a dark ground (the lit effects); a gradient ground; a second script does nothing and says so; the host page:
  a fixed header held at 0 in every frame of a wheel scroll, `body`'s box as the plain page puts it, a fixed element inside
  `data-fx-root`; a page that changes a style every frame (measured again every frame, and inside the frame gate); each
  ambient effect drawn frame after frame before the pointer has moved (counted as GPU submits: it stood on its first
  frame until the mouse moved, since only a pointer, a scroll or a switch of effect started the loop).
- A link (`smoke/link.spec.ts`): read with its settings held, menu and slider shown; written on a choice, a let-go and
  Reset with `history.length` unchanged; reload keeps it; reduced motion (a moving effect plain, a still one on); bad
  names ignored with a line each; `#section` kept; script off inert (all held). A linked effect that fails to build makes
  all of Effects unavailable, as a drop-in's does (held; Chris, 2026-11-30). Not tested: no WebGPU with a link, reduced
  motion changing while a linked effect is open, other browsers' limits on `replaceState`.
- Widths 1280, 390 and 320 (held for overflow and by pictures at 320 and 1280), and 200% zoom (held for overflow
  at 640 by 400 only).
- Dissolve, Ink bleed and Garden (`smoke/more-effects.spec.ts`, `plans/dissolve-ink-garden.md`): nothing drawn at rest
  (Dissolve, Ink); a slow swipe breaks nothing; one grain to a cell and none inside content at every read, drifting
  and with Gravity; exact at rest (0 pixels) after the reform; a scroll sends the grains home; a click and typing work on
  sand; ink only from content and only into wet paper, none in solid cells; dried ink stops drawing and fades to the
  unwetted view; the garden grows under a still pointer and in a still view, not while scrolling, and is kept across
  switching, off and on, and scrolling; each the same every run (all held). Touch is not tested.
- Shadows, Paper and Dappled shade (`smoke/quiet-effects.spec.ts`, `plans/quiet-effects.md`): reduced motion in the
  brochure (plain at load; a still effect chosen stays on through the setting changing); the drop-in under reduced
  motion (`drop.spec.ts`: `fx-shadows.js` and `fx-paper.js` start on, `fx-dapple.js` starts off); Shadows and Paper draw
  nothing at rest; a shadow under each card and the hero button and none above; none within 5 CSS px of text at every
  setting at its highest; the light's angle moves it; Paper fixed to the page and at most 8 levels; Dappled shade moving,
  still with Breeze at ×0, and fixed to the view under a scroll (all held). Card insides and text on the ground are held
  with the other effects' in `effects.spec.ts`, contrast as drawn there and in `light.spec.ts`.

## Gates

- **Quick check** holds formatting, types, lint and the unit tests, including: criterion 12 (`test/tokens.test.ts`:
  every text pairing 7:1, every edge and focus ring 3:1, at rest and with the ripple's brightest highlight added
  (the ripple's highlight as a token pairing; the ripple's strength is not read from `ripples.wgsl`); for each effect that brightens the ground, its near-content cap (all but Godrays) and
  its slab-edge cap read from its `.wgsl` file, and that each brightness setting is multiplied in before those caps; and no colour literal in `site.css` or `index.html`),
  criterion 13 (`test/motion.test.ts`: no animation, transition, keyframes or smooth scrolling outside a
  `prefers-reduced-motion: no-preference` block, in `src/styles/*.css` and any `<style>`), criterion 14 and the
  effect sums, and `test/wgsl-minify.test.ts` (the minified shaders read as the same tokens), `test/fx-isolation.test.ts` (a bundle of one effect module holds that effect's shaders and none of the other fifteen's). The effects plan's unit
  tests: `catalog`, `boxes`, `colour`, `light`, `webs`, `sim`, `snow`, `smoke`, `water`, `rain`, `field`, `dissolve`, `ink`, `garden`, and each
  shader's struct against the shared layout (`wgsl-layout.test.ts`).
- **Smoke** (`smoke/plain.spec.ts`): criterion 1, the plain page with script off; and the form with script on.
  (`smoke/canvas.spec.ts`): criteria 2 to 7, 10 and 11 and the canvas edge cases, in Chrome on this GPU; criterion 4
  is exactly zero at the top and within the rest tolerance elsewhere (no `test.fail` is left). (`smoke/control.spec.ts`):
  criteria 8 and 9 and the control. (`smoke/live.spec.ts`): the real-time loop. (`smoke/effects.spec.ts`): the effects
  plan's criteria 1 to 14: the menu and its keyboard, switching in place, ambient frames and none when off, every
  effect compiling, each new effect moving, content left alone, contrast as drawn over the whole view, godrays and neon
  blocked, cobwebs tearing and returning, snow settling as flakes, blown by a held gust, lifted off a card's edge by a strong one, and glinting (on a card's edge and a heading's letters, never over a glyph or slab pixel, round and soft, round on the first frame too, while every flake is still) and brushing and scrolling, text on the ground drawn as the plain page draws it (snow, water, smoke, and the lights and webs unchanged), water resting on a heading's letters, smoke going round cards, water
  running down the page and never inside a solid cell. (`smoke/more-effects.spec.ts`): the criteria of `plans/dissolve-ink-garden.md` (2, 4 to 18). (`smoke/settings.spec.ts`): the settings plan's criteria 1, 3 to
  7, 9 and 10. `test/settings.test.ts` holds criterion 2's defaults against the old constants and each slot to the
  thing its shader reads.
- **Frames** (`smoke/frames.spec.ts`): each of the nine effects at 2560 by 1600, ratio 1, `?test=live`, 120 animation
  frames still and 120 scrolling at 17 px a frame: median gap at most 17.5 ms, 95th percentile at most 25 ms; and
  set-up, from asking for the effect to the first frame after, under 300 ms, on a page where its pipelines were not
  built. On a quiet machine every effect passes its first window: median 16.5 to 16.7 ms, 95th percentile 17.3 to 18.6 ms,
  set-up 13 to 33 ms (27 runs). Held to the best of up to five windows, since this Mac is shared and a stall from other
  work moves a 95th percentile past 25 ms for any effect.
- **Look** (`smoke/look.spec.ts`, scenes in `smoke/look-scenes.ts`, pictures in `smoke/screens/`): the two plain
  pictures (script off, 320 and 1280, `maxDiffPixels: 0`, Playwright's default `threshold` 0.2, so a 1-level change
  to the ground does not move them) and 39 canvas pictures at ratio 2, time stepped: rest, a shockwave 0.35 s after a
  press, mid-scroll (criterion 6's recipe, drawn with Scroll stretch since `plans/scroll-stretch.md`) and a keyboard focus ring, each at 1280 and 390; the effects control on,
  off and unavailable, header only, at 1280 and 320; each of the eight new effects at 1280 after a fixed time (3 s for
  Godrays, Cobwebs, Neon, Caustics and Rain, 4 s for Smoke and fire, 10 s for Water, 30 s for Snow); the menu open at
  320; the menu open with Snow's settings at 320 and 1280; snow and water at 390; Dissolve, Ink bleed and Garden at 1280 and 390; Shadows (scrolled to 700), Paper and Dappled shade (3 s) at 1280 and 390. `maxDiffPixels: 0` and `threshold: 0`: ten fresh loads of each
  scene moved 0 pixels (measurement in the spec's header). This Mac's Chrome, GPU and fonts only. A change meant to
  move them: `npm run look:update`, then look at each.
- **Drop-in** (`npm run drop`; the plan's criteria 1 to 13): `smoke/drop-files.spec.ts` reads each built file as text (one
  classic script, no dynamic import, none of another effect's shaders, no test API, under 30,000 gzip bytes
  (`test/drop-checks.ts`), and within the baseline's `drop` key plus 10%, raw and gzip); `smoke/drop.spec.ts` drives the
  fixtures as above; `smoke/light.spec.ts` holds the lit effects on a white page (the ground changed by at least 8 levels,
  text at 7:1 and a slab's edge at 3:1 as drawn); `smoke/host.spec.ts` is the core with no drop-in file. The `test/` side
  holds the pure parts: `drop-decide`, `drop-checks`, `pins`, `fx-ground`, `fx-ground-mode`, `fx-tints`,
  `fx-wrap-style`, `fx-measure`, `fx-isolation`.
- **Drop-in frame gate** (`smoke/frames.spec.ts`, second half): each of the sixteen files on `fixtures/light.html` at 2560 by
  1600, held to the same gate as the brochure's (median gap at most 17.5 ms, 95th centile at most 25 ms, set-up under
  300 ms from `DOMContentLoaded`), best of up to five windows.
- **Perf** (`smoke/perf.spec.ts`, baseline `smoke/perf-baseline.json`, judging `test/perf-judging.ts`): three scenes
  at 1280x800, ratio 2, `?test=live`, warmed up, 120 animation frames: wheel scrolling, eight shockwaves, both.
  Held two ways. Budget, absolute: median script work per frame under 4 ms (measured 0.1 to 0.3). Baseline, both ways:
  median and 95th centile within 40% or one timer step of 0.1 ms; uploads and draws per frame within 15%. The
  tolerance and the 12-run wobble that chose it are written in the spec's header. The time figures are coarse
  (`performance.now()` reads in 0.1 ms steps): the gate sees a doubling, not a 10% slip. Download of a first visit
  (HTML, CSS, JS of `dist/`; raw 206,735 and gzip 67,044 bytes since the ground map and the longer brochure, budget 227,409 and 73,748 (Chris, 2026-12-01: rewrite it; about 4 kB raw is the two new sections, the rest the ground map's code and shaders); before that, raw 186,059 and gzip 60,595 bytes since Dissolve, Ink bleed and Garden, budget 204,665 and
  66,655 (Chris, 2026-11-29: raise it, past the 60 kB line); raw 130,710 and gzip 43,251 bytes since the settings, 123,071 and 40,705 before them;
  111,923 and 37,024 after the effects with the WGSL stripped; 29,892 and 11,544 before the effects, and 151,751 and 50,326 with the effects before the strip; 140,238 and 47,337 since the drop-in, which put `pins.ts` and the
  console lines in the brochure's bundle): not over the baseline plus 10%, written in the baseline file. The effects plan
  held the total under 60 kB gzipped before any is split out; it is at 60.6, and the line moved with the budget. The baseline's `drop` key holds each drop-in
  file on its own the same way (raw and gzip, plus 10%); written again on 2026-11-29 for the three new effects, in gzipped bytes: ripples 18,365, godrays 18,645, cobwebs 21,097, snow 26,168, smoke 24,567, water 24,376, neon 19,819, caustics 18,430, rain 18,975, dissolve 24,845, ink 23,276, garden 21,381 (raw 46,614 to 70,866); and on 2026-11-30 for the three quiet effects alone, by hand, so that the other twelve's budgets were not raised: shadows 18,743, paper 18,958, dapple 19,111. With the quiet effects' settings tables the other twelve measured 18,647 to 26,482, inside their budgets. Written again on 2026-12-01 for the ground map (Chris: rewrite it), which grew every file by about 7.3 kB raw and 2.3 kB gzip (the band rule, the ground pass, `ground_at` in each shader), in gzipped bytes before and after: ripples 18,365 to 21,879, godrays 18,645 to 22,307, cobwebs 21,097 to 24,683, snow 26,168 to 29,763, smoke 24,567 to 28,245, water 24,376 to 28,030, neon 19,819 to 23,505, caustics 18,430 to 22,079, rain 18,975 to 22,624, dissolve 24,845 to 28,478, ink 23,276 to 26,924, garden 21,381 to 24,950, shadows 18,743 to 22,114, paper 18,958 to 22,320, dapple 19,111 to 22,501, stretch 18,507 to 21,764 (raw 57,047 to 81,886). Snow is 237 bytes under the 30,000 gzip line of `test/drop-checks.ts`. Every file carries every effect's settings table, so a new effect grows them all. Idle is criterion 10, not repeated here. The three scenes are Ripples only: the other effects are held by
  the frame gate above, which times frames and not script.
- `npm run build` runs `tsc` then Vite; the build links the stylesheets and bundles `main.ts`.

## Done here

A change is done when `npm run check` is green (perf and look included), and the acceptance criteria in the plan it
belongs to each have a test seen failing first. Look at every picture written. A baseline or picture is written again
only for a change meant to move it, after the swing is shown to be real (run `perf` ten times first), and the commit
says the figure before and after.

## What is not held

- **The guardrails kit is not installed.** There is no `guardrails/` folder, so nothing here is held to the kit's
  scripts, and the kit's own gates are absent. The plan's third decision says installing it later replaces this file.
- **No fuzzer, determinism, mutation, bounded, persisted-shapes, headers or secrets gate.** The plan has no
  random input, no save and no server to hold them to, but that is also why nothing checks them. Mutation checks
  are done by hand.
- **At rest the canvas page is pixel-identical to the plain page only at the top.** At the top at ratio 2, and at
  1280, 390 and 320 wide, it is (0 pixels). Elsewhere it is held to the rest tolerance (`REST` in `smoke/site.ts`,
  agreed in the plan under criterion 4): none over 24 of 255 levels, at most 120 over 2 levels, at most 1,000 at 1 or 2. Measured: 82 to 86 pixels half-way down, up to 19 levels, on the list's round bullet markers (Chrome draws them
  differently inside the canvas); 371 to 795 pixels at 640 by 400, ratio 4, by up to 2 levels, where two loads of the
  same page already differ. A test shows the tolerance still catches a 0.35 s ripple and a page 1 CSS px out.
- **The double draw in real time is held only as a baseline.** While scrolling, a frame is drawn by the loop and again
  by the `paint` handler: about 1.98 draws and 0.99 uploads per animation frame. It is in the perf baseline (within
  15%), not budgeted, and it is not fixed.
- **`site.step` is several frames, not one.** A single tick cannot settle a scroll in 1 s (the scroll sum clamps one
  easing step to 0.1 s), so `step` runs frames of at most 0.1 s. A consequence: the frame that a ripple vanishes in is
  held by the unit test of `frame.ts`, not by a picture.
- **Tests answer for this Mac's Chrome 158 and its GPU only.** Other browsers, GPUs and machines are unchecked.
- **WCAG 2.2 AAA is only partly measured.** Measured: contrast of the tokens (not of the page as drawn), no
  motion outside its block, no sideways scroll, 44 px targets for nav, buttons, summaries and footer links, skip
  link, details by keyboard, the page with no script. Not measured: reading level, a screen reader's reading,
  link purpose and heading quality, 1.4.8 line spacing in headings (headings are 1.15), target size of inline
  links, focus appearance and focus-not-obscured beyond the one ring, zoom to 400%, text spacing overrides.
- **The type is whatever the device has** (`Avenir Next`, `Segoe UI`, `Roboto`, `Helvetica Neue`, `Arial`), so
  the look pictures answer for this Mac only, and the page differs by device by choice.
- **Reload while scrolled** will start the canvas page at the top (or at the address's section). Printing is not tried.
- The pre-commit hook is the quick check only; `npm run check` is run by hand.
- **Criterion 6 (contrast as drawn) holds text on the ground and the edges of slabs (cards, the hero button, a
  form's fields), not everything drawn.** Cobweb threads and snow are outside it: a thread or a flake can be brighter
  than the ground beside type, and no test holds a ratio for them. The lit effects (Smoke and fire, Water, Neon,
  Caustics) are held over the whole view, within 5 CSS px of content.
- **Godrays does not hold text on the ground to 7:1.** At Chris's word (2026-11-28) its light is at the mouse and is
  not dimmed beside text, and its shadows are cast by the page's own pixels, not the blurred outline: a visitor sets
  how bright the ground beside the text is by where they put the mouse. Only the slab edges (3:1) are still held, and
  the smoke test holds that the light does reach the ground beside text, so the exemption is seen.
- **On a host page the window does not scroll** (`smoke/drop.spec.ts`, criterion 12; the readme says so to the page's
  author). While an effect is on, the page scrolls inside the canvas: `window.scrollY` stays 0, `window.scrollTo` does
  nothing and a scroll listener on `window` does not fire. `body > x` selectors stop matching, since the content is in a
  wrapper. `body`'s margin, padding and border are carried to the wrapper; its `display` (flex, grid), `width` and
  position are not. A `translate` a page's own script sets on a pinned (fixed) element later is overridden until the
  effect is off. A plain button outside `data-fx-root` can be reached by keyboard and not clicked by mouse, since the
  canvas covers the window: it has to be inside the root or positioned. A fixed element inside an ancestor that has its own
  containing block (transform, filter, contain) is not pinned; a class change on an ancestor that makes a descendant fixed
  is not seen until the descendant itself changes.
- **Contrast as drawn is the host page's, and the light set is checked only on the fixtures.** The 7:1 and 3:1 holds are
  measured for black text on white (`light.html`), this site's own dark page (`dark.html`) and the brochure. A host with
  paler text or borders can be brought below its own contrast by a light or a shade; the readme says to check with the
  effect running. The light set of tints is held to 3:1 against white and nowhere else.
- **The drop-in heading check is 3% ink.** `smoke/drop.spec.ts` asks that more than 0.03 of the first heading's box is
  ink (it was higher; a wide block measures about 0.05 and a heading not drawn reads 0). It shows the heading is drawn,
  not that it is readable (that is `light.spec.ts`).
- **No drop-in look pictures.** The drop-in files run on the real clock and take no test API, so what they
  draw is not deterministic: they are held by what is measured and not by a picture. The brochure's pictures are unchanged by the drop-in work (0
  pixels).
- **The brochure loads all sixteen effects on a first visit**: 67,044 gzip bytes since the ground map and the longer brochure (the baseline's `download` key written on 2026-12-01). Loading each on demand was offered and
  not chosen (2026-11-29). It carries `pins.ts` and the console lines too, unused on the brochure.
- **Dissolve moves the content itself**, as Rain does, while grains are loose: it is held instead by being exact at rest
  (0 pixels) once every grain is home. Grains drift by default (Chris, 2026-11-29); a grain inside the cloud is boxed in by
  its neighbours (one to a cell), so the cloud thins from its edges. With Gravity set, sand drains off a letter's stroke a
  grain at a time and the moving air nudges a few on a heap for good (under 2% at 20 s). At 2560 by 1600 the cell is
  3 CSS px. Drifting grains meet the view's edge and collect under the header's rule there.
- **Ink and the garden are faint beside text**, by design: within the halo of text they are held to 5% so text keeps
  7:1, so a bleed or a flower right against a letter is all but unseen. Ink names `text` as its tint for the contrast
  tests (the brightest content that bleeds); on a host page it bleeds the page's own colours. Flowers stand only where
  content has open ground above it; between tight lines of text the next line covers their heads. The garden's grid
  stops at 16,000 CSS px of page, and after a reflow a plant may sit under content (hidden). Not tested.
- **The still effects stay on under reduced motion** (`plans/quiet-effects.md`, decision 1): Shadows and Paper have no
  motion of their own, so `fx-shadows.js` and `fx-paper.js` start on in a reduced-motion browser. Whether a visitor who
  asked for reduced motion is content with that is not tested. Dappled shade moves and is off, as every other effect.
- **The quiet effects on a host page.** Shadows casts from anything painted, so a page's own `box-shadow` is doubled and
  a fixed header casts on the page beneath it (said in the readme; not tried). On `light.html` the ground within 5 CSS
  px of text is shaded by at most 1 level (luminance 0.9911, measured): "none near text" (criterion 7) is held on the
  brochure only. On a light ground Dappled shade's shade is not held back beside text (`SHADE_NEAR_MAX` is its whole
  `SHADE_MAX`, as a white clearing round every line read as halos): it keeps near-black ink at 7:1 and paler type is the
  host's own. Dappled shade's contrast is measured at its highest settings at stepped times, with no hook holding the
  pattern over a heading (the plan's criterion 15 named one; the caps are per pixel, so the times stand in for it).
- **Rain moves pixels.** It bends the page beneath its drops by up to 6 CSS px, so text under a drop is displaced, and it
  is the one effect that criterion 5 (content left alone) does not hold.
- **Simulation state is lost on resize.** Snow, smoke and water are made again at the new grid size (and when their
  effect is chosen again, and when the Flakes or Amount setting is let go): the flakes, the smoke and the pool start
  over. Zoom and a pixel-ratio change do the same. Not tested for resize; tested for the settings.
- **Settings are tested at their ends, not in every mix.** Each setting at its lowest and highest with the others at
  their defaults, and all of an effect's at their highest or lowest together. Only the `params` slots and snow's Wind are
  held to the thing they name; Size, Glints, Fire, Rise, Flow and Thickness are shown to change the picture, not to
  change the right thing. Ripples Strength past about ×1.4 folds the page over itself, and changing Caustics Speed
  mid-run jumps the pattern: both left as they are.
- **The frame gate is gap-locked at 60 Hz, so it shows no headroom.** Chrome ties animation frames to the screen, so
  every effect that fits in a frame reads 16.6 to 16.7 ms; the gate catches an effect that stops fitting, and cannot say
  how much room it has. GPU time per frame is not measured. It is also noisy under other work on this Mac, hence best of five windows.
- **The two jump-flood passes per upload are unmeasured on their own.** The halo is made once each upload by jump
  flooding for an effect that brightens the ground, and while scrolling every frame uploads; its cost is only inside
  the frame gate's figures, not apart from them.
- **Snow, water and smoke meet the letters of text on the ground, not its box** (Chris, 2026-11-28; `solid.wgsl`).
  Only cards, the hero button, a form's field and button, and section rules are slabs. Snow is soft particle flakes
  (Chris, 2026-11-28, in place of falling sand): they rest one by one on the letters and slabs, and nothing piles.
  Wind and glints (Chris, 2026-11-28): the wind is on the snow's own clock from its start (none before 5 s), so the 30 s
  tests and the 30 s look picture see the gusts that fall inside them (deterministic); the roundness test leaves out flakes
  blown fast enough to be stretched. Cost of the glints: a second instanced draw of two facets a flake, off-view when unlit.
  Water pools on the full-width section rules, so in the first view it collects on the header's rule and little of it
  reaches the hero. Snow does the same: a full-width rule takes nearly every flake that reaches it, so the criterion 8
  tests scroll to 700 so that the first card is the first surface in the view. Both are what the rules do, not looked
  at as a fault. The `text` block kind (measured in `measure.ts`) is no longer read by any shader; left in place so as
  not to move the other effects' uniforms.
- **The look pictures of the effects answer for fixed times only** (3 s, 4 s, 10 s, 30 s; Dissolve 1.15 s after a held
  swipe, Ink 4 s after a sweep, Garden after rests of 24 s, all through `site.sweep`) and for the scroll place at the
  top; what an effect looks like later or lower down is not a picture. Rain, Cobwebs and the lights are hashed from
  time and place, so they are the same every run; the pointer is not moved in any of them.
- **The WGSL minifier is held by tokens, not by a compiler.** `test/wgsl-minify.test.ts` shows each shader reads as the
  same tokens; Chrome compiling each from the built bundle (`vite preview`) was checked by hand once, on 2026-11-28,
  and the smoke tests compile the minified text through the dev server.
- **Perf is this Mac's Chrome and GPU, on script time only.** GPU time, and what a phone or a slower machine does,
  is not measured. The scenes' pace is set by Playwright's wheel calls, so a scroll is one wheel step a frame.
- **Edge cases with no test:** `requestAdapter()` returning null, a pixel-ratio change or rotation while open,
  touch, a text selection being dropped across on and off, and printing.

## How a change lands

These are the kit's recommended defaults. Chris has not yet confirmed them.

- Merge commit.
- An agent does nothing, on a branch or on the remote, without asking.
- A branch or plan is stale after 30 days.

The remote is `origin`, `https://github.com/onion2k/shaderpage.git`, and `main` tracks it. Nothing is pushed without asking.
