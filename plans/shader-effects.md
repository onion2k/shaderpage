# Effect menu and eight new shader effects

State: landed on main at b4fa73f, 2026-11-28.

Agreed with Chris 2026-11-27; building from 2026-11-28 on the parent commit 3842c7c.

## Context

The page draws through one shader: ripples, plus a distortion while it scrolls. Chris wants a menu at the top to
choose an effect, with new ones to choose from: godrays from a light behind the page, which text and boxes block;
cobwebs between elements that can be swept away; snow that settles on text and boxes; smoke and fire; water from
Aquaclysm running down the page's elements; neon lighting with shadows; and a few more.

The brochure plan's part 9 landed first (3842c7c), as agreed, so this feature has its own parent to measure against. Under the house
model rule the spec is written here, on Opus in plan mode, and the build is done on Sonnet by the `builder` agent.

## Where it stands now (read from the code, not measured)

- `renderer.ts` makes one pipeline from `page.wgsl`, with a uniform buffer of 40 floats (`uniforms.ts`) and one
  page texture. There is no second pass, no compute and no state texture.
- `#fx-page` paints the ground (`--ground`), so the texture is opaque. Nothing tells the shader which pixels are
  page content and which are background.
- `frame.ts` stops drawing when nothing moves, which criterion 10 relies on. Most new effects need frames all the
  time they are on.
- Contrast: `--muted` (#b9d8d6) on `--ground` (#0c2f3a) passes 7:1, but only if the ground's luminance stays under
  about twice what it is. A light behind the text that brightens the ground near it fails 7:1 quickly.
- Aquaclysm's liquid (`~/projects/water/src/liquid.js`, 1,082 lines) is particles on WebGPU compute, in four
  passes: particles are counted into a grid of 2 px cells, the counts are blurred into a density, each particle is
  pushed off high density, pulled down and stopped by a mask, and the density is drawn as a body with a light edge.
  Most of the file is game-only (tags, three liquids, sources and their budgets, ice, drains, sensors, the lens),
  and none of that is needed here.
- Quick check: green, 158 tests. Smoke was not run, because the other session is using it.

## What

- **A menu.** A button `Effect: Ripples` next to the on/off control opens a small panel of radio buttons, one per
  effect, all native `<input type="radio">` in a `<fieldset>`. Arrow keys move the choice, Escape and a click
  outside close the panel, and focus goes back to the button. Like the control, it stays `hidden` until the script
  has decided, and it is never shown where effects are unavailable. Picking an effect while effects are off turns
  them on, and counts as the visitor's own choice under the reduced-motion rule. On load the effect is Ripples.
  Nothing is saved.
- **Switching effect** swaps the shader with the page still in the canvas: no unwrap, and scroll and focus stay
  where they are. The new effect's pipelines are built the first time it is chosen, and the old effect keeps
  drawing until the new one is ready.
- **Content mask.** For every effect except Ripples and Rain, `#fx-page` gets no ground of its own (class
  `fx-masked`). The texture's alpha then says where the page has content, and the shader paints the ground (the
  token, read from the CSS at wrap time). A pixel is *solid* where its alpha is high and its colour is far enough
  from the ground's, so the hero's faint chart lines do not count.
- **Content is drawn as the page draws it** in every effect but Ripples and Rain. Each effect changes only the
  ground, and what sits on it.
- **Readability halo.** Every effect that brightens the ground (Godrays, Caustics, Smoke and fire, Neon) keeps the
  ground within 6 CSS px of solid pixels no brighter than the contrast cap. Text then reads at 7:1 against what is
  drawn round it, however bright the light is in open ground. The halo comes from a blurred copy of the mask,
  made once each upload. Up close it reads as a faint dark outline round the type.
- **Boxes.** One pure module, `boxes.ts`, takes the rectangles of the page's blocks (cards, headings, the hero
  button, `<details>`, the form, section rules) in page coordinates. Cobwebs, fire and neon place themselves from
  it. `main.ts` measures the blocks on wrap, on resize and when a `<details>` opens or closes.
- **The effects:**
  1. **Ripples.** As now: ripples and the scroll distortion. It stays the only effect that draws nothing at rest.
  2. **Godrays.** A warm light sits behind the page at the mouse; with no pointer it rests near the top of the view
     and drifts slowly from side to side. Rays fan out from it across the ground, and every solid pixel casts a shadow
     in them: the gaps between words and between cards let light through. Done by marching from each pixel towards
     the light (48 samples) over the page texture itself, so a letter's shadow is its own shape.
     Changed 2026-11-28 at Chris's word, after landing: the light follows the mouse (it drifted on its own), the march
     reads the page's pixels (it read the blurred outline), and the ground beside text is no longer held dim, since
     the visitor sets how bright it is by moving the mouse. Criterion 6 holds Godrays to the slab edges only.
  3. **Cobwebs.** Webs sit in the corners between neighbouring boxes and where boxes meet the edges of sections,
     each with radial threads and a spiral, drawn behind the content and anchored to the page. Moving the pointer
     quickly through a web tears it: it sags and fades over 0.6 s. It grows back 20 s later.
  4. **Snow.** Soft particle flakes, about 1,500 at 1280 by 800 (in proportion to the view's area, as water's pool is),
     each a soft-edged disc of its own radius, 2 to 4 CSS px, in the `--snow` token, falling at 40 to 100 CSS px a
     second with a gentle sway and a small hashed wander. They are drawn as instanced quads into a layer that the
     fragment shader lays over the ground, behind the content, so no flake is ever drawn over a content pixel. A flake
     whose bottom edge has a solid pixel (the letters of text on the ground, cards, the hero button, a form's field
     and button, rules) within 3 px under it has an even chance each step of landing there. It rests 6 to 12 s, fades
     over 1 s and starts again at the top at a random x; one whose surface goes (scrolled away or changed) falls
     again. Nothing piles. Scrolling moves resting flakes with the page, falling ones are left. The pointer knocks
     resting flakes within 24 CSS px loose and they fall again. A few larger, softer flakes far behind add depth and
     never land.
     *Changed 2026-11-28: Chris asked for this in place of the falling-sand grid (cells of 2 CSS px, a Margolus step
     on two state textures, heaps that slid off slopes and melted after 25 s), because the pixel snow did not look
     like snow. He pointed to his earlier site, https://snowfall.ooer.com/, as the look. The grid, the one-cell-deep
     rule for body text and the melt are gone.*
     *Changed again 2026-11-28 at Chris's asking, "higher quality": glisten and wind. Each flake is shaded (brighter
     toward the upper left, a soft rim), and two facets to a flake twinkle as small sharp glints (a bright core with a
     short four-point star, in the `--snow-glint` token, the shader's second tint), each at its own hashed rate and
     phase, so that a few percent of resting flakes glint at a moment, and a quarter of falling ones glint at all. A
     wind field `windAt(x, y, t)` (src/effects/snow.ts, again in snow-step.wgsl): a slow breeze, a gust every 6 to 15 s
     lasting 1.5 to 4 s (hashed from its index, none before 5 s) and a divergence-free swirl of three waves, so that
     flakes eddy and gather. Falling flakes take it with a lag by size (the small ones blown more) and are drawn
     stretched along their velocity when fast; in a gust over 95 CSS px a second a resting flake on an exposed edge, the
     windward end first, may be lifted and blown off as a flurry, and lands again in calm; the pointer adds a wind
     along its velocity that fades over 80 CSS px. The brush stays.*
  5. **Smoke and fire.** Flames lick up from the tops of the headings, and smoke rises from them, curling and
     thinning. The smoke is a small fluid on a grid a quarter the size of the view: moved along its velocity, lifted
     by heat, kept curling, and blocked by solid cells, so it rolls round the cards and under overhangs. The pointer
     stirs it, and a press blows a gust. Fire and smoke are on the ground only. Content is not burnt or hidden.
  6. **Water** (ported from Aquaclysm). Two streams pour from the top of the view, and from the pointer while it is
     held down. The water runs over the tops of the boxes, pools on cards, falls off their edges in sheets, and
     drains out at the bottom of the view, to be poured again. It is Aquaclysm's liquid cut down to what the page
     needs: the count, blur, update and body passes, with the mask taken from the page's solid pixels, one liquid,
     no tags, no sensors, a pool that never changes once made (16,000 particles for a 1280 by 800 view, in
     proportion to the view's area, never fewer than 1,500 nor more than 64,000, so that a narrow view is not flooded),
     and the body drawn see-through in the sea-green palette, so the ground shows through. Water is light on the ground
     like the others, so it is under the same near-content cap and distance-field ramp. Scrolling moves the water with the page.
  7. **Neon.** Neon tubes run along the section rules, the cards' accent edges and the hero button's outline. They
     flicker on one by one when chosen, then hum, now and then stuttering. Their light falls on the ground with soft
     shadows cast by the content, marched towards the nearest point on each tube (at most six tubes in view). The
     content in between is drawn as the page draws it, under the halo.
  8. **Caustics** (in keeping with the Tidewater look). Moving light from water ripples across the ground, made
     from layered noise. It leaves content alone and moves no pixels.
  9. **Rain on the glass.** Drops gather on the screen in front of the page, bend the page beneath them, and now
     and then run down in trails, all hashed from time with no state. Like the ripple, this moves pixels, by up to
     6 CSS px. It is the only new effect that bends text.
- **Chance** in every effect comes from a hash of place and step number, as in Aquaclysm, not `Math.random`. A
  stepped test therefore gets the same picture every run.

## Acceptance criteria

1. With effects available, the menu shows. It lists the nine effects with Ripples checked, works by keyboard
   (open, arrows, Escape, focus back on the button), and each target is at least 44 px. With script off, or with
   effects unavailable, it is not shown.
2. Picking an effect changes `state().effect`. `wrapped` stays true and the canvas is the same node. The content at
   the top of the view stays within 1 CSS px, and focus stays in the menu.
3. Picking an effect while effects are off turns them on with that effect. Turning effects off leaves the choice
   for next time.
4. For each new effect: after 2 stepped seconds the picture differs from Ripples at rest, and after a further
   2 stepped seconds it differs again. Rain is the exception: it is still once its drops have dried, after 3 s with
   no new drop.
5. **Content is left alone.** For every new effect but Rain, every pixel inside each card, inset by 4 CSS px, is
   identical to the plain page's, at 1280 by 800, ratio 2.
6. **Contrast as drawn.** For each effect that brightens the ground (Smoke and fire, Water, Neon, Caustics; Godrays is
   held only at slab edges, see its entry above),
   after a stepped run with its light at its brightest point (the test API holds it there), every pixel in the view that the plain page
   draws as ground, within 5 CSS px of content, is drawn with a luminance under the cap that keeps the dimmest text at 7:1.
   The check is over the whole view, not the boxes of text: flames and water lie outside every such box.
   The same test in `tokens.test.ts` reads each effect's brightest-light constant from its `.wgsl` file, as it
   reads `SHINE` now.
7. **Godrays are blocked.** With the light held at a set point, a sample on the ground behind a card, seen from the
   light, is darker by at least 20 levels than a sample the same distance from the light with nothing in between.
   Neon gets the same test against a tube.
8. **Snow settles.** After 30 stepped seconds at least 20 flakes rest on the first card's top edge (read back with
   `site.snow()`, the page scrolled so that the card is the first surface in the view), some rest on the hero
   heading's letters, and criterion 5 still holds inside the card. A pointer sweep along the card's top edge leaves
   under 3 resting there. Scrolling by 200 px moves the resting flakes 200 px, within 1 px, and leaves falling ones.
   No resting flake overlaps a glyph or slab pixel of the plain page, and drawn flakes are round and soft-edged.
   Wind and glint (added 2026-11-28 at Chris's asking): with a gust held by `site.wind(g)` the falling flakes' mean
   horizontal velocity follows its sign, the small flakes more; a held strong gust lifts resting flakes off the first
   card's top within 2 s, and calm lets them settle; over 3 s a resting flake is drawn brighter than `--snow` (a
   glint) and never every flake at once. `windAt` is bounded, smooth, deterministic, has no gust before the first, and
   its gusts keep to the stated ranges (`test/snow.test.ts`).
9. **Water runs down the page.** After 10 stepped seconds the water read-back (`site.water()`) reports particles resting on the first
   card's top edge (within 4 CSS px above it) and particles in the gap beside it below that edge. None is ever
   inside a solid cell: a GPU count of particles in solid cells reads 0 at every stepped second for 20 s. The pool
   (live and waiting) stays at what the view's area gives: 16,000 at 1280 by 800, `poolFor(w, h)` in proportion to the
   area otherwise.
10. **Smoke goes round things.** With a gust held below a card, the smoke density read back over the card's area
    stays 0 (it is solid), and the density above the card's top edge rises within 3 s.
11. **Cobwebs tear and come back.** `state().webs` reports at least four webs at 1280 wide. A quick pointer sweep
    through one marks it torn, after 0.6 s its pixels match the ground, and 20 s after it tore it is whole again.
12. **Ambient frames, and none when off.** While an ambient effect is chosen, each stepped frame draws. Ripples
    keeps criterion 10 of the brochure plan, drawing nothing at rest. With effects off, no frames run at all.
13. **Uniforms and compiling.** The new uniform layout equals what WGSL works out for the shared struct, held by
    the existing layout test for each effect file, and each compute pass's struct is held the same way. Every
    effect compiles in Chrome, which smoke proves by picking each one with no `reason` set.
14. **Effects can still be turned off.** The on/off control turns any effect off, and reduced motion still loads
    the page plain (criteria 8 and 9 of the brochure plan, re-run with a non-default effect chosen).

## Edge cases

- No script: no menu, plain page (held by `plain.spec.ts`). No API, no WebGPU, no adapter: no menu, the control
  says unavailable. Device lost: unwrap as now, and the menu hides. A pipeline that fails to build, or a GPU without
  what a compute pass needs: that effect's radio is disabled, with its reason in the menu, and the effect before it
  stays.
- Reduced motion at load: plain, and the menu is shown, but nothing moves until the visitor picks. Reduced motion
  changed while open: follows the existing rule.
- Resize, zoom, ratio change: the state of snow, smoke and water is made again at the new grid size, so it is lost
  (said plainly). Boxes are measured again. A grid past the largest texture is clamped as now, and every
  simulation grid is clamped with it.
- Page changes inside the canvas: the `paint` event uploads as now, and the mask and halo come with the upload.
  Opening a `<details>` measures the boxes again. Water and snow already on what moved stay where they were and
  fall or flow from there.
- More than 16 webs, or six tubes, or fuel along more than eight headings: the ones nearest the top of the view are
  kept. More than 8 ripples: as now.
- Focus, scroll and selection across switching effect: no move, so all three are kept. Across off and on: as now.
- Touch: a tap or drag tears webs, brushes snow, stirs smoke and pours water.
- Hidden tab: the browser pauses animation frames, so ambient effects stop and cost nothing.
- Widths 320 and 390: the menu panel fits without sideways scroll. At 200% zoom the panel scrolls within the view.
- Printing: not reachable, as now.

## Decisions (yours: my recommendation is what the parts assume)

1. **Menu beside the toggle, not in its place.** A single menu with a "None" entry would be tidier, but it would
   rewrite the control that criteria 8 and 9, and the other session's `control.spec.ts`, are built on. Cost of
   the single menu: about a third of `control.spec.ts` rewritten.
2. **The readability halo, so the 7:1 contrast holds as drawn.** The alternatives: keep lights so dim the ground
   never more than doubles (fire and neon would barely show), or let lit effects off AAA contrast and say so in
   what is not held.
3. **Effects: the six you named, plus Caustics and Rain.** I dropped my Lantern idea, since Neon covers lights with
   shadows. Others on offer: heat haze, embers, ink bleed. CRT is left out, because its curve moves every click
   target for good.
4. **Ambient effects draw every frame.** This makes four sentences on the page untrue for them. I will draft new
   words for you to edit: the lede ("…the page ripples"), card 3 ("bends them along rings"), the FAQ items "Does
   the effect move what I can click?" and "Is the page redrawn all the time?", and a line on the menu.
5. **Tuning numbers** (godray strength, web regrow 20 s, snow rest 6 to 12 s, brush 24 px, rain 6 px, water's pool
   16,000, how hard fire burns) are first settings. Each effect is shown to you in your Chrome before its pictures
   are written, as parts 1 and 2 of the brochure plan were.
6. **New colours as tokens**: `--light`, `--snow`, `--web`, `--flame`, `--smoke`, `--water`, `--neon-warm`,
   `--neon-cool`, read from the CSS and handed to the shaders, so colour still comes from the tokens alone.
7. **Aquaclysm's liquid is copied in and cut down, not shared.** It is plain JS in another project, written around
   a game. A shared module would tie the two together. What was copied is said at the top of the new file, with
   the commit it came from, so that a later fix there can be carried across by hand.

## Performance risk

- **Godrays and Neon**: about 48 mask samples per pixel at 2560 by 1600, near 200 M samples a frame. The rung down
  is to march on a quarter-size copy of the mask.
- **Water**: 16,000 particles (more, in proportion, for a bigger view) and four passes over a 1280 by 800 cell grid. Aquaclysm runs far more than that in
  a game frame. The risk is the clear of the counting grid each step.
- **Smoke**: an advection and pressure step (about 20 iterations) on a 640 by 400 grid. The rung down is fewer
  iterations, or an eighth-size grid.
- **Snow**: a compute step over about 1,500 flakes and one instanced draw of them, a few times a frame, and the solid grid at 1 CSS px a cell, made again each upload. Small; measured by the frame gate.
- **Halo**: one blur of the mask per upload. Scrolling uploads every frame, so this joins the 2.5 ms upload. To be
  measured.
- **Measured** in `smoke/live.spec.ts` with real time: the frame gap over 120 frames, each effect at 2560 by 1600,
  still and while scrolling. Budget: a median of at most 17.5 ms and a 95th percentile of at most 25 ms. Over
  budget, an effect gets its rung or is made cheaper. Set-up: from picking an effect to its first frame, under
  300 ms.
- **Download**: the shader files and the script, recorded against the build's size now. Effects are loaded with
  the page, not split out, unless the total passes 60 kB gzipped.

## Test plan

- **Unit (Vitest, Node):** `catalog.ts` (ids, labels, which effects are ambient and masked, every `.wgsl` uses the
  shared struct); `boxes.ts` (blocks to corners, gaps, tube lines and fuel lines, the caps); `webs.ts` (a sweep tears
  only the webs it crosses, regrowth on the clock); `snow.ts`, `water.ts`, `smoke.ts` (the CPU side of each: step
  counts from the clock, the scroll moved in CSS pixels with the remainder carried, the brush, the pour and the
  gust in cells); `light.ts` (the godray light's drift, the neon flicker's timeline); `frame.ts` (an ambient effect
  keeps `more` true, off keeps it false); `uniforms.ts` against the shared struct; `tokens.test.ts` extended for
  criterion 6; `motion.test.ts` covers the menu's CSS.
- **Smoke (`smoke/effects.spec.ts`, through `?test`):** criteria 1 to 14, the menu worked by keyboard and pointer.
  The test API gains `effect(id)`, `light(x, y)` (holds a light at its brightest point), `state().effect`,
  `state().webs`, and `state().water` and `state().smoke`, which read the GPU back on request (resting and in-gap
  counts, particles in solid cells, density in a box). Pictures are read through the page's own screenshot and the
  existing `diff` helper.
- **Look:** each effect at 1280 wide after a fixed stepped time, the menu open at 320 wide, and snow and water at
  390 wide. Every one looked at.
- **Perf:** each effect in `live.spec.ts`, numbers in the report.
- **Mutation, by hand:** occlusion off (godrays and neon cast no shadow), the solid test inverted (snow and water
  pass through cards), the halo removed (criterion 6 fails), the sweep check removed, the scroll move removed from
  snow and water, smoke's wall test removed, the masked class left off. Each new test is seen to fail.

## Parts

- [x] 0. **Wait, then probe.** Start once the other session has finished. Probe: with `#fx-page` given no ground,
  does `drawElementImageToTexture` give alpha 0 on the background? Check: a probe test reads the texture's alpha.
  If not, the mask is keyed on the ground's colour instead, and the spec says so.
  Done 2026-11-28: in Chrome 158 an unpainted pixel of a drawable element comes into an `rgba8unorm` texture as
  (0, 0, 0, 0) and a painted one with alpha 255 (probe run from the scratchpad, not kept). The mask is read from alpha.
- [x] 1. **Catalog, uniforms, shared WGSL.** `src/effects/catalog.ts`, `common.wgsl` plus one file per effect,
  `page.wgsl` becomes `ripples.wgsl`, and the uniform layout grows (pointer, ground, tint, page offset, an array of
  boxes). Check: uniforms and layout tests, catalog tests.
- [x] 2. **Renderer per effect.** Pipelines and compute passes built on demand, the masked class, ground from the
  tokens, the mask's halo pass, and frames for ambient effects in `frame.ts`. `boxes.ts` and its measuring in
  `main.ts`. Check: frame and boxes tests, criterion 13.
- [x] 3. **Menu.** `index.html`, `site.css`, `main.ts`, test API. Check: criteria 1 to 3 and 14.
- [x] 4. **Godrays, Neon, Caustics.** With `light.ts`. Shown to you. Check: criteria 5, 6, 7 and 12.
- [x] 5. **Rain and Cobwebs**, with `webs.ts`. Shown to you. Check: criteria 4 and 11.
- [x] 6. **Snow**: `snow.ts` and `src/canvas/snow-gpu.ts`. Shown to you. Check: criterion 8.
  Done 2026-11-28: held by `smoke/effects.spec.ts` (criterion 8) and `test/snow.test.ts`; pictures taken, to be shown.
- [x] 7. **Smoke and fire**: `smoke.ts` and `src/canvas/smoke-gpu.ts`. Shown to you. Check: criteria 6 and 10.
  Done 2026-11-28: criterion 6 for the fire is checked over the whole view, since the flames burn outside every heading's box.
- [x] 8. **Water**: `water.ts` and `src/canvas/water-gpu.ts`, from Aquaclysm's `liquid.js`. Shown to you. Check:
  criterion 9.
  Done 2026-11-28: copied from Aquaclysm commit e17899e (see the top of `water-step.wgsl`).
- [x] 9. **Words.** Drafted for you to edit. Check: you return them, or say they stand.
  Done 2026-11-28: Chris said the draft in `plans/shader-effects-words.md` stands, the optional water question
  included; put into `index.html` as drafted.
- [x] 10. **The pass.** `npm run check` green, pictures written and looked at, perf for each effect, mutation
  checks, and `CLAUDE.md` updated (layout, test API, edge cases, gates). Nothing committed until you ask.

## Not verified by this plan

- Any browser, GPU or machine but this Mac's Chrome. GPU-heavy effects will vary most.
- Comfort: ambient motion is opt-in only under reduced motion. Whether Snow, Water, Smoke or Rain are too busy to
  read beside is your call when each is shown.
- A screen reader's reading of the menu inside the canvas.
- Aquaclysm's later changes: the copy is from one commit and is not kept in step.
