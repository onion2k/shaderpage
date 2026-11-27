# Shader brochure: a web page drawn through a WebGPU shader

State: building, part 9 of 9.

## Context

`~/projects/htmlgpu` holds two example pages that map an HTML card onto a
sphere. The aim now is a demo site: an ordinary brochure page whose every
pixel passes through a WebGPU shader, so effects can be laid over it, while
the page stays a working web page.

Settled with you so far:

- **Approach: page inside canvas.** A script moves the real page into a
  full-screen `<canvas content="drawable">`. No clone.
- **Effects:** pointer ripple, and scroll distortion.
- **Subject:** the technique itself. I draft the words, you edit them.

## Where it stands now (measured, headless Chrome 158, this Mac, Metal)

- At rest the canvas page is pixel-identical to the plain page.
- Clicks, hover, typing, focus rings, selection, anchor links, wheel and
  keyboard scrolling all work through the shader.
- Handing a 2560x1600 page to the GPU: about 2.5 ms median, 21 ms worst,
  frame gap steady at 16.7 ms over 120 scrolled frames.
- With no ripple alive: 0 frames drawn and 0 uploads in 600 ms.
- Playwright's own Chromium on this machine is 153, too old. Tests drive
  the installed Chrome (158) by `channel: 'chrome'`.
- `devicePixelContentBoxSize` reports CSS pixels under an emulated pixel
  ratio, so sizing believes it only where it agrees with `devicePixelRatio`.

## What

One page, `index.html`: header with section links and an effects control,
hero, how it works, what still works, questions (`<details>`), a small
form, footer. Plain HTML and CSS that is whole with no script.

Where the browser has HTML-in-Canvas and WebGPU, and motion is allowed,
the script moves the page into the canvas and draws it through one shader:

- **Ripple:** pointer movement starts small rings, a press a larger one.
  Up to 8 alive, each fading over 2.2 s. Each is one sharp front, a
  shockwave: the page is squeezed along it and stretched either side,
  pushed by up to 22 CSS px for a press and about 10 for a move, with no
  change to its colours. Changed 2026-11-27 on the real site, at Chris's
  word, from the mock's ripple (a train of waves, 6.5 CSS px, with a
  bright crest), which read as moving gradients more than as movement.
- **Scroll distortion:** while the page scrolls it stretches along the
  scroll direction and splits into colour fringes, in proportion to scroll
  speed, and settles within about 0.8 s of stopping (measured 0.69 to
  0.79 s in the mock). Settings as chosen under part 1.
- **Effects control** in the header, a pressed-state button. Off puts the
  page back in the document as plain HTML. It starts off where the system
  asks for reduced motion, and can be turned on there by asking.

## Decisions (yours; my recommendation is what the parts below assume)

1. **Tooling: Vite + TypeScript + Vitest + Playwright + ESLint + Prettier**,
   as in `~/projects/artshape-game-template`, dev-only, with no runtime
   dependency. Cost: a build step and `node_modules`. The alternative is
   hand-written static files with no build, which loses type-aware lint and
   makes the shader's sums harder to test without the page.
2. **`git init` in the project**, on `main`, nothing committed until you
   ask. The plan and the look pictures need a tree to live in.
3. **Project file, not the kit.** You said not yet to the kit, so
   `CLAUDE.md` is written with the house headings by `/project-file`, and
   says what is not held. Installing the kit later replaces it.
4. **One theme.** A second (light and dark) doubles every picture and
   every contrast pairing; it is left out unless you want it.
5. **Off means unwrapped,** not "still in the canvas with a pass-through
   shader". It makes off cost nothing and gives an honest comparison. It
   needs focus and scroll position carried across the move, which is
   tested.

6. **Typefaces: those already on the device** (Chris, 2026-11-27, over
   hosting Archivo and Atkinson Hyperlegible or linking to Google Fonts).
   No font is downloaded and no request leaves the site. The stack is
   chosen and written in the tokens, and the house rule against a stock
   typeface is kept by this line: the look differs by device, by choice.

## Acceptance criteria

1. With script disabled the page shows all its content and every link,
   `<details>` and form control works.
2. In a browser without the API or WebGPU the page is the plain page, the
   effects control is disabled and says why. No error is thrown.
3. With support and motion allowed, the page is inside the canvas after
   load, and the control reads on.
4. With effects on and nothing moving, a screenshot matches the plain
   page's (control label apart): exactly, at the top of the page at pixel
   ratio 2; elsewhere within the rest tolerance below.

   **Rest tolerance** (agreed 2026-11-27, replacing "pixel-identical",
   which Chrome 158 does not give): no pixel differs by more than 24 of
   255 levels, at most 120 pixels by more than 2 levels, at most 1,000 by
   1 or 2 levels. Measured on this Mac at 2560x1600: 82 to 86 pixels, up
   to 19 levels, all on the list's round bullet markers, which Chrome
   draws differently inside the canvas; and at 640x400, ratio 4, 371 to
   795 pixels by up to 2 levels, where two loads of the same page already
   differ by up to 497 pixels by 1 level. What the check is there to
   catch is far larger: a 0.35 s ripple moves 80,000 to 120,000 pixels,
   and a page 74 px out of place moved 962,609.
5. A press starts a ripple: at a stepped 0.35 s the picture differs from
   rest, and after 2.2 s it is identical to rest again.
6. Scrolling at speed changes the picture, and 1 s of stepped time after
   the last scroll it is identical to rest.
7. While effects run, a pointer click reaches a button, typing reaches the
   field, Tab moves focus with a visible ring, a section link scrolls to
   its section, and the wheel scrolls.
8. Turning effects off or on keeps keyboard focus on the control and keeps
   the same content at the top of the view, to within 1 CSS px.
9. With `prefers-reduced-motion: reduce` the page loads plain with the
   control off; turning it on works.
10. At rest no frames are drawn and nothing is uploaded: both counts stay
    still over 60 stepped frames.
11. After a resize the canvas grid equals the canvas's device-pixel size,
    at 1280x800, 390x844 and 320x640, and at 200% zoom (a 640x400 window
    at pixel ratio 4 stands in for it), and the picture matches the plain
    page within the rest tolerance.
12. Every text and ground pairing in the tokens is at least 7:1, and every
    control edge and focus ring at least 3:1. (The shockwave no longer
    brightens anything, so there is no highlight to hold them under.)
13. No CSS animation or transition sits outside a
    `prefers-reduced-motion: no-preference` block: a test fails one that
    does.
14. The uniform layout the script writes equals the layout WGSL gives the
    shader's struct, held by a test. (The example pages have this wrong.)

## Edge cases

- **No script, no API, no WebGPU, no adapter, device lost:** plain page in
  each; device lost also unwraps and says so in the control.
- **Set-up fails after the page has moved:** it is moved back.
- **Reduced motion changed while open:** the control follows each change
  of the system's setting, until you have used the control yourself;
  after that it never moves by itself.
- **Resize, zoom, pixel ratio change, rotate:** grid follows; a grid past
  the GPU's largest texture is clamped (softer, not broken).
- **Page changes while in the canvas** (hover, typing, `<details>`, the
  form's reply): the browser's `paint` event re-uploads; nothing to do.
- **More than 8 ripples:** the oldest is dropped. All ripples expire.
- **Reload while scrolled:** the canvas page starts at the top, or at the
  address's section. The browser's own scroll restoring is lost. Said in
  the project file under what is not held.
- **Text selection** is dropped when effects are turned on or off.
- **Touch:** a tap ripples; scrolling by touch distorts as the wheel does.
- **Printing:** not reachable in this version; see not verified.
- **Persisted shapes, chance, routes:** not reachable. Nothing is saved,
  nothing is random, there is one page.

## Performance risk

- **Upload per page change** at full screen: 2.5 ms measured. Scrolling
  uploads every frame. Budget: script work per frame under 4 ms median at
  2560x1600, measured in `smoke/perf.spec.ts` against a baseline file.
- **Download:** no runtime dependency; the script and shader are a few
  kilobytes. Budget set from the first build's measured size, held by the
  perf spec.
- **Idle cost** is criterion 10, held exactly as a count.

## Layout (the thing apart from its picture)

- `index.html`, `src/styles/tokens.css`, `src/styles/site.css`: the page.
  Colour comes from the tokens alone.
- `src/effects/ripples.ts`: ripple list. Add, expire, cap at 8, the rule
  for when pointer movement starts one. Time is handed in. No DOM, no GPU.
- `src/effects/scroll.ts`: scroll speed to a distortion amount, and its
  settling. Time is handed in.
- `src/effects/uniforms.ts`: the uniform layout, said once, packed into a
  `Float32Array`.
- `src/effects/page.wgsl`: the one shader, both effects.
- `src/canvas/support.ts`: what the browser has, and the reason if not.
- `src/canvas/sizing.ts`: grid size from an observer entry, the pixel
  ratio and the GPU's limit.
- `src/canvas/wrap.ts`: move the page into the canvas and back, carrying
  focus and scroll.
- `src/canvas/renderer.ts`: device, texture, upload on `paint`, draw.
- `src/clock.ts`: real time, or held and stepped.
- `src/test-api.ts`: `window.site`, present with `?test`: starts with
  time held, `step(seconds)`, `state()` (wrapped, reason, uploads, frames,
  ripples, scroll amount, grid).
- `src/main.ts`: the one place that wires these together.
- `test/*.test.ts` (Vitest), `smoke/*.spec.ts` (Playwright, Chrome
  channel, port 5182), `smoke/screens/` for pictures.
- `examples/`: the two existing pages, moved here unchanged.
- `CLAUDE.md`, `plans/shader-brochure.md`.

## Test plan

- **Unit, headless:** ripples (cap, expiry, movement rule, a seeded run of
  random pointer input that always stays within 8 and always empties),
  scroll amount (range, sign, settles to exactly zero), sizing (the
  emulated-ratio case, the clamp), uniforms against the WGSL struct
  (criterion 14), contrast over the tokens (12), the motion rule over the
  CSS (13).
- **End to end, through `?test` with time stepped:** criteria 1 to 11,
  each control worked as a user does (mouse, keyboard, wheel).
- **Look:** rest, mid-ripple and mid-scroll at 1280 and 390 wide, plain
  page at 320 wide, focus ring on a control. Every picture looked at.
- **Perf:** frame work and download size against `smoke/perf-baseline.json`.
- **Mutation, by hand:** for each new test, the bug put back and the test
  seen to fail.

## Out of scope

- A second theme, more effects, more pages, hosting and deployment, and
  the `/ooer-design:preflight` run that goes before a site is public.
- Installing the guardrails kit. A fuzzer gate, determinism gate and
  mutation gate of their own: the project file says each is not held.
- Changing the two example pages.

## Not verified by this plan

- Any browser, GPU or machine but this Mac's Chrome 158. Chrome updates
  itself, so a look picture can move with a browser release.
- A screen reader's reading of the page inside the canvas. The
  accessibility tree was read by script and held the page's structure; a
  person with VoiceOver has to confirm it.
- Printing the page while it is in the canvas.
- A real touch screen.

## Parts

Built in this order. Parts 1 to 3 are shown to you and wait for your
choice; the rest are built on Sonnet by the `builder` agent or a session
switched to it, each to its own tests, with the full pass once at the end.

- [x] 1. **Scroll distortion shown.** Added to the scratchpad ripple mock
  and opened in your Chrome. Check: you choose its strength, or drop it.
  Chosen 2026-11-27, after two retunes: speed to amount is
  `tanh(px per second / 700)`, rising with a 0.05 s time constant and
  falling with 0.14 s; fringes 8 CSS px and stretch 4% of the view's
  height at full amount. The first settings were too weak at a mouse
  wheel's speed (12 to 18% of full), and a tall window left little to
  scroll.
- [x] 2. **Look shown.** Three directions (ground, type, accent, control
  shape) on one scratchpad sheet using the real section shapes. Check:
  you choose one; it is written down with its reason.
  Chosen 2026-11-27: A, Tidewater (deep sea-green ground, chart grid,
  buoy-orange accent, Archivo over Atkinson Hyperlegible). Chris picked it
  from the sheet and gave no reason.
- [x] 3. **Words drafted.** The page's copy as a text file for you to
  edit, each claim about the feature carrying its source from Chrome's
  docs. Check: you return it edited or say it stands.
  2026-11-27: build from the draft in `plans/shader-brochure-words.md`.
- [x] 4. **Project set up.** `git init`, `package.json`, the tool configs,
  `CLAUDE.md` by `/project-file`, examples moved, this plan copied in.
  Check: `npm run check:quick` green on an empty test.
- [x] 5. **Plain page.** `index.html`, tokens, styles, with the chosen
  look and words. Check: criteria 1, 12, 13 and the 320-wide picture.
  The accent moved from the sheet's `#ffb45c` to `#ffc67c`: under the
  ripple's brightest highlight the first was 6.64:1 on the ground, the
  second is 7.57:1. The form needs script to reply, so with script off a
  sentence stands in its place.
- [x] 6. **Effect sums.** `ripples.ts`, `scroll.ts`, `uniforms.ts`,
  `sizing.ts`, `clock.ts`, `support.ts`. Check: their unit tests,
  criterion 14.
- [x] 7. **Canvas and shader.** `wrap.ts`, `renderer.ts`, `page.wgsl`,
  `main.ts`, `test-api.ts`. Check: criteria 2 to 7, 10, 11.
  Built 2026-11-27; the rest tolerance went into its tests with part 8.
  Found on the way: `step(seconds)` runs slices of at most 0.1 s, because
  the scroll sum caps one easing step there; the first frame after a
  wheel move eases by a full 0.1 s, as the approved mock did; and after a
  click on an empty part of the page (focus on `main`), turning effects
  off scrolls the document from 0 to 74 px. That last was a bug, fixed in
  part 8: after the page is moved back the browser has a scroll of its
  own to apply at its next layout, so the layout is forced before the
  scroll offset is restored.
- [x] 8. **Effects control and reduced motion.** Check: criteria 8, 9.
  Also added: `?test=live`, the test API on the real clock and loop,
  since every other browser test holds the clock still.
- [ ] 9. **The pass.** Full check, look pictures written and looked at,
  perf baseline written, each new test mutation-checked, report point by
  point. Check: all 14 criteria green; nothing committed until you ask.
  Run 2026-11-27: full check green three times running (173 unit tests,
  80 browser tests, 59 s; quick check 3.7 s). Script work per frame:
  median 0.3 ms scrolling, 0.1 ms with eight shockwaves, against the 4 ms
  budget. First visit downloads 29,892 bytes, 11,544 gzipped. Sixteen
  look pictures, none moving between ten fresh loads. Found in the pass
  and fixed: a shockwave crossing the canvas's edge smeared the edge
  column into a stripe, so the texture is now mirrored past its edges.
  Left open until it is pushed: the remote's `main` is still at `fbfa43d`.
