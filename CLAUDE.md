# htmlgpu

A demo site: an ordinary brochure page drawn through a WebGPU shader, using the browser's HTML-in-Canvas
feature, so that effects can be laid over a page that stays a working web page. The plan is
`plans/shader-brochure.md`; it says what will be built and why.

Updated on 2026-11-27 after part 9 (the pass: perf gate, look pictures, mutation checks). Nothing is committed yet. Where a thing does
not exist, this file says so: read it as "not yet", not as "not wanted". The guardrails kit is not installed; the
rules in `~/projects/guardrails/GUARDRAILS.md` are the standard the work is held to, and
`~/.claude/rules/websites.md` is read when the site's files are (WCAG 2.2 AAA less 3.1.3 to 3.1.6).

## Commands

- `npm run dev`: Vite on port 5182 (strict, so a clash fails rather than moving).
- `npm run check:quick`: Prettier check, `tsc` for `src/` and for the tooling, ESLint (type-aware), then Vitest.
  It is the pre-commit hook (`.githooks/pre-commit`, wired by `npm install` through `prepare`).
- `npm run check`: the quick check, then `build`, then `smoke` (which includes the perf and look specs). About 3.7 s
  for the quick check and 59 s for the whole (173 unit and 80 smoke tests), on this Mac.
- Each on its own: `format` / `format:check`, `typecheck`, `lint`, `test` (Vitest, `test/**/*.test.ts`), `build`
  (typecheck, then Vite), `preview`.
- `npm run smoke`: every Playwright spec in `smoke/`, against the Vite dev server on 5182. `look` runs the look spec;
  `look:update` writes its pictures; `perf` builds, then runs the perf spec; `perf:update` builds and writes
  `smoke/perf-baseline.json` (`PERF_UPDATE=1`). Only run an update when the change is meant to move the pictures or
  the baseline, and look at each picture written. The perf spec reads `dist/`, so it is run after a build.
- Playwright drives the installed Google Chrome (`channel: 'chrome'`, headless), not its bundled Chromium, which
  is version 153 and too old for HTML-in-Canvas.

## Layout

- `index.html`: the whole page as plain HTML, whole with no script. Header (skip link, site name, section nav,
  the effects control `#effects` and its note `#effects-note`, both `hidden` until the script has decided), `main` (hero, `#how`, `#still`, `#questions`, `#hello`),
  footer (docs link, Sources), all inside `<div id="site">`, the node that moves into the canvas. The words are `plans/shader-brochure-words.md`; `[n]` links go to `#source-n`.
- `src/styles/tokens.css`: every colour, the font stack, the sizes, said once. `src/styles/site.css`: layout and
  look; it holds no colour literal. Both are linked from `index.html`, so they apply with script off.
- `src/hello.ts`: `reply(name)`, the form's words (pure). `src/main.ts`: the one place that touches the DOM and wires
  everything: reveals the form, decides support, wraps and unwraps, owns the listeners, the counts and the control's
  three states (on and off as one toggle with `aria-pressed`, and unavailable, disabled with a note). The control's
  click, the system's reduced-motion setting and `site.effects()` all go through one `request(on)`, which keeps what is
  wanted, and one loop carries it out a step at a time, so a press during a wrap never starts a second wrap.
- `src/effects/`: `ripples.ts` (ripple list), `scroll.ts` (scroll amount), `preference.ts` (what the effects state should be from the
  reduced-motion setting and whether the visitor has used the control; pure), `frame.ts` (per frame: expire, ease, say
  whether to draw and whether to ask for more), `uniforms.ts` (the uniform layout, packed), `page.wgsl` (the shader).
  Time is handed in; no DOM, no GPU.
- `src/canvas/`: `support.ts` (what the browser has), `sizing.ts` (grid size), `wrap.ts` (page into the drawable
  canvas and back, carrying scroll and focus; `html.in-canvas`, canvas `#fx`, scroll container `#fx-page`),
  `renderer.ts` (adapter, device, pipeline, texture, upload, draw; counts nothing), `drawable.d.ts` (types the
  browser has and `lib.dom` lacks). `src/clock.ts`: real or stepped time. `src/test-api.ts`: `window.site`.
  `src/env.d.ts`: WebGPU and Vite client types.
- `src/timings.ts`: the bounded record (last 600) of script ms in the `paint` handler and the loop's tick, and
  `perFrame` which sorts it into animation frames. `smoke/perf.spec.ts` (+ `test/perf-judging.ts`, the centiles and
  `judge`, with unit tests), `smoke/look-scenes.ts` (the look scenes, said once), `smoke/rest.spec.ts` (`expectRest`).
- `test/`: Vitest, in Node, no browser. `smoke/`: Playwright (`site.ts` holds the helpers: open with `?test` or `?test=live`, `settle`, `step`, pixel `diff` sorted into bands, and
  `expectRest`, which holds the rest tolerance, said once there). `smoke/screens/`: the look pictures.
- `examples/`: two pages (`html_in_canvas_sphere_demo.html`, `webgpu2.html`) kept byte for byte as first written.
  Prettier, ESLint and `tsc` do not touch them. Do not edit them.
- `plans/`: one file a plan, each with a `State:` line. Prettier does not touch them.
- Nothing is persisted: there is no save, no storage and no random number in the plan.

## Model features

- Things the user sees: the plain page (`index.html` with `src/styles/`), and `src/hello.ts` with `src/main.ts`
  for the shape of "pure words in a module, the DOM touched in one place".
- Tools that measure: `test/contrast.ts` (WCAG contrast worked out from the standard, with its own tests) and
  `test/wgsl-layout.ts`. Table-driven tests with in-test fixtures: `test/plans.test.ts`, `test/tokens.test.ts`.

## Test API

`src/test-api.ts`, loaded only with `?test` in the address: the clock is held from the start and no animation-frame
loop runs. `window.site`: `step(seconds)` moves the clock (as frames of at most 0.1 s, the longest the scroll sum
eases in one step, so `step(1)` settles a scroll) and draws once if any frame said to, returning whether it did;
`state()` is `{ wrapped, reason, uploads, frames, ripples, scroll, grid, sizedBy }`; `effects(on)` is the same
`request(on)` the control's press calls (it does not count as the visitor's choice, so the system's setting still
moves it); `loseDevice()` destroys the GPU device; `timings()` is the last 600 `{ kind: 'paint' | 'tick', at, ms }` of script work. With `?test=live` the same `window.site` has the real clock and the
real animation-frame loop, and `step` throws: `smoke/live.spec.ts` uses it, waiting on conditions, never on a fixed
time. Without `?test` none of it exists and time is real. `smoke/plain.spec.ts` runs with script off
(`javaScriptEnabled: false`) and with it on; `smoke/canvas.spec.ts` drives the canvas page as a user does;
`smoke/control.spec.ts` works the real control by mouse and keyboard.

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
- Widths 1280, 390 and 320 (held for overflow and by pictures at 320 and 1280), and 200% zoom (held for overflow
  at 640 by 400 only).

## Gates

- **Quick check** holds formatting, types, lint and the unit tests, including: criterion 12 (`test/tokens.test.ts`:
  every text pairing 7:1, every edge and focus ring 3:1, at rest and with the ripple's brightest highlight added,
  `SHINE` read from `page.wgsl` times press plus move strength; and no colour literal in `site.css` or `index.html`),
  criterion 13 (`test/motion.test.ts`: no animation, transition, keyframes or smooth scrolling outside a
  `prefers-reduced-motion: no-preference` block, in `src/styles/*.css` and any `<style>`), criterion 14 and the
  effect sums.
- **Smoke** (`smoke/plain.spec.ts`): criterion 1, the plain page with script off; and the form with script on.
  (`smoke/canvas.spec.ts`): criteria 2 to 7, 10 and 11 and the canvas edge cases, in Chrome on this GPU; criterion 4
  is exactly zero at the top and within the rest tolerance elsewhere (no `test.fail` is left). (`smoke/control.spec.ts`):
  criteria 8 and 9 and the control. (`smoke/live.spec.ts`): the real-time loop.
- **Look** (`smoke/look.spec.ts`, scenes in `smoke/look-scenes.ts`, pictures in `smoke/screens/`): the two plain
  pictures (script off, 320 and 1280, `maxDiffPixels: 0`, Playwright's default `threshold` 0.2, so a 1-level change
  to the ground does not move them) and 14 canvas pictures at ratio 2, time stepped: rest, a shockwave 0.35 s after a
  press, mid-scroll (criterion 6's recipe) and a keyboard focus ring, each at 1280 and 390; the effects control on,
  off and unavailable, header only, at 1280 and 320. `maxDiffPixels: 0` and `threshold: 0`: ten fresh loads of each
  scene moved 0 pixels (measurement in the spec's header). This Mac's Chrome, GPU and fonts only. A change meant to
  move them: `npm run look:update`, then look at each.
- **Perf** (`smoke/perf.spec.ts`, baseline `smoke/perf-baseline.json`, judging `test/perf-judging.ts`): three scenes
  at 1280x800, ratio 2, `?test=live`, warmed up, 120 animation frames: wheel scrolling, eight shockwaves, both.
  Held two ways. Budget, absolute: median script work per frame under 4 ms (measured 0.1 to 0.3). Baseline, both ways:
  median and 95th centile within 40% or one timer step of 0.1 ms; uploads and draws per frame within 15%. The
  tolerance and the 12-run wobble that chose it are written in the spec's header. The time figures are coarse
  (`performance.now()` reads in 0.1 ms steps): the gate sees a doubling, not a 10% slip. Download of a first visit
  (HTML, CSS, JS of `dist/`, raw 29,892 and gzip 11,544 bytes): not over the baseline plus 10%, written in the
  baseline file. Idle is criterion 10, not repeated here.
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
- **Perf is this Mac's Chrome and GPU, on script time only.** GPU time, and what a phone or a slower machine does,
  is not measured. The scenes' pace is set by Playwright's wheel calls, so a scroll is one wheel step a frame.
- **Edge cases with no test:** `requestAdapter()` returning null, a pixel-ratio change or rotation while open,
  touch, a text selection being dropped across on and off, and printing.

## How a change lands

These are the kit's recommended defaults. Chris has not yet confirmed them.

- Merge commit.
- An agent does nothing, on a branch or on the remote, without asking.
- A branch or plan is stale after 30 days.

Nothing is committed and there is no remote. The first commit is Chris's to ask for.
