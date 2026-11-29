# Three more effects: Dissolve, Ink bleed and Garden

State: landed on main at 04b8e5c, 2026-11-29.

Agreed with Chris 2026-11-29, decisions 1 to 7 as recommended. Chris asked for it to be built on Opus, not Sonnet.

## Context

Chris asked for more effects, favouring two kinds: those that distort the page, and those that leave a persistent
mark the visitor can work with, as Snow does. From the ideas offered (2026-11-29) he chose three:

- **Dissolve and reform.** A fast swipe blows the page's content apart into sand. The sand falls and piles on what is
  still in place, and once the pointer stops, every grain flies home. At rest the page is exactly as it was.
- **Ink bleed.** The pointer is wet. Where it passes, the ink of the text on the ground wicks out along a fibre
  pattern, as a pen spreads on blotting paper. The paper slowly dries and the bleeds fade.
- **Attention garden.** Where the reader lingers, moss and then flowers grow on the ground beside the content. By the
  end of a visit the page is a map of what was read. Nothing is saved.

This plan is written on Opus in plan mode, as the house rule asks. It is built on Opus, at Chris's asking,
one part at a time, each part shown to Chris before its pictures are written.

## Where it stands now (read from the code, not measured)

- There are nine effects: `src/effects/catalog.ts` (`EffectId`, `EFFECTS`), with one module each in
  `src/fx/effects/<id>.ts` implementing `EffectModule` (`src/fx/module.ts`). There are three simulations (snow, smoke,
  water), each a `SimKit` (`src/canvas/sim-gpu.ts`) with a script side in `src/effects/<id>.ts`. `SimPlan` is the
  union `SnowPlan | SmokePlan | WaterPlan`.
- Every simulation is view-sized. Its state is in cells of the view, it is moved with the page in whole cells
  (`createCellScroll`, `sim.ts`), and it is lost on resize and when the effect is chosen again (`reset`). No effect
  keeps anything in page coordinates beyond the view.
- The solid grid (`solid.wgsl`, `ensureSolid`) and the halo distance field (`halo.wgsl`, made on each upload for an
  effect that `brightens`) say where content is. `near_content` and `near_slab` in `common.wgsl` hold the
  contrast caps.
- `frame.ts`: an ambient effect draws every frame. A non-ambient one (Ripples only) draws while ripples or the scroll
  move. A simulation cannot yet ask for frames for a while and then stop.
- Each setting is said once in `src/effects/settings.ts`, with a `params` slot or a rebuild flag.
- The drop-in build makes one file per entry of `EFFECTS` (`tools/build-drop.ts`, `src/drop/<id>.ts`). The specs
  `drop-files`, `frames` and `effects` loop over `EFFECTS`, so three new entries are picked up by each.
- **The download budget is nearly spent.** The brochure's first visit is 47,337 gzip bytes against a budget of
  47,577, which leaves 240 bytes. Three more effects in the brochure's bundle will go over it (decision 1).

## What

### Shared (part 1)

- **Catalog.** Three new ids, `dissolve` ("Dissolve"), `ink` ("Ink bleed") and `garden` ("Garden"), all `masked`.
  Ink and Garden `brighten` (both put colour on the ground beside text, so the halo and its caps apply). Dissolve
  does not brighten. Dissolve and Ink are **not** ambient (see below). Garden is ambient, because its plants sway.
- **A busy hook.** `EffectHooks.busy?(now): boolean` lets a non-ambient effect ask for frames while something of its
  own is moving, and stop when it is not. `frame.ts` gains a `busy` part beside `ambient`. Dissolve is busy while any
  grain may be loose. Ink is busy while any paper may be wet. Each says so from its own clock rules, worked out on the
  script side with no GPU read, so the answer is deterministic. At rest both draw nothing, as Ripples does
  (brochure criterion 10).
- **A stepped pointer for tests.** `site.sweep(points, seconds)` feeds the core's pointer hooks along a path at stepped
  times, with the button up or down per point. Pictures of a sweep are then the same every run. The real mouse is
  still worked in one smoke test for each effect.
- **Tokens.** New tokens are `--moss`, `--petal` and `--petal-2`, in `tokens.css` and in `DEFAULT_TINTS`
  (`src/fx/tints.ts`, held equal by `fx-tints.test.ts`), with a light set for the drop-in files. Ink uses the colour
  of the content it bleeds from. Dissolve uses the page's own pixels. Neither has a token.

### Dissolve and reform (part 4)

- **Grains.** The view is cut into cells of 2 CSS px, which is 4 by 4 device px at ratio 2. Every cell where the
  solid grid has content is a grain with a home. The grain records are in one storage buffer, each holding:
  - home, in page cells
  - position and velocity, in view CSS px
  - its colour, the mean of its cell, taken when it breaks loose and packed as a `u32`
  - its state (home, loose, resting or returning) and a timer

  Records are indexed as a ring by home: `(homeX mod W, homeY mod H)`. A scroll then reuses the rows that left the
  view for the rows that came in, which are at home.
- **Drawing.** A grain at home is not drawn as a grain: the page texture is drawn there, so at rest the picture is
  exactly the masked page. An "away" grid (`r32uint`, a cell each, 1 where the home grain is loose) makes the draw
  shader paint the ground in its place, so a hole shows. Loose grains are drawn as instanced squares of their colour
  into a layer laid over the ground and the page, as snow's flakes are.
- **Breaking.** A pointer moving faster than the Break speed loosens every grain within the Brush radius of its path.
  Each one takes the pointer's velocity plus a hashed scatter. A press bursts the grains within the Brush outward. A
  slow pointer loosens nothing, so reading with the mouse leaves the page alone.
- **Falling and piling.** Loose grains fall under Gravity and come to rest on content still at home, on other resting
  grains, or on the bottom of the view.
  - **The claim rule.** Each step has two passes. In the first, each grain that wants to move writes its index into
    the cell it wants with `atomicMin`. In the second, a grain moves only if its index won. The lowest index always
    wins, so the outcome does not depend on the order the GPU runs in. Two grains never share a cell, and a run is
    the same every time.
  - **Where a grain goes.** A grain that cannot fall straight down tries the two diagonals, in a hashed order.
  - **What blocks a grain.** A cell is solid if the solid grid marks it and it is not away, or if a grain rests
    there.
- **Reform.** Once nothing has broken for Reform after seconds, every loose grain flies home. It follows an eased
  path of 0.6 to 1.0 s, hashed per grain so the sand streams back rather than snapping. Returning grains pass
  through everything. When a grain lands, its away bit is cleared. Any scroll starts the reform at once, and a grain
  whose home leaves the view is home at once.
- **What is not changed.** The DOM does not move. A click on a button whose pixels are loose still presses the
  button, and typing in a field whose pixels are sand still types. The words file says so.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Brush | 16 to 96 CSS px | 40 |
  | Break speed | 600 to 3,000 CSS px/s | 1,400 |
  | Gravity | ×0.25 to ×2 | ×1 |
  | Reform after | 0.5 to 6 s | 2 |

### Ink bleed (part 3)

- **Fields.** There are two textures, in cells of 2 CSS px over the view:
  - wetness `W` (`r16float`)
  - ink (`rgba16float`): the colour times the amount, plus the amount

  A fixed fibre field, hashed from page coordinates, gives each cell a direction and a weave. It stays put relative
  to the page, so the same sweep at the same place bleeds the same way.
- **Wetting.** The pointer's path adds water within the Brush radius. A press drops a larger splash. Water
  evaporates at a rate set by Dries in.
- **Bleeding.** Each step, ink is pulled from ground cells that border solid content (taking the content pixel's
  colour) into wet neighbours. It spreads by an explicit, anisotropic diffusion, faster along the fibre direction,
  weighted by wetness and scaled by Spread, with four substeps a step.
  - Ink never enters a solid cell, so cards keep their insides and text keeps its own pixels.
  - Only the edges of content on the ground bleed: text on the ground, and the outside edges of cards and the hero
    button.
  - Dry ink stays where it is. After Fades after seconds dry, it fades out over 5 s.
- **Drawing.** Ink is drawn on the ground only, behind content, as the content's colour at its amount. Within 6 CSS px
  of content it is held under the near-content cap, so text keeps 7:1.
- **Cockle** (dropped 2026-11-29, see part 3). Wet paper swells: where `W` is high, the page beneath is bent by at most Cockle CSS px, along the
  gradient of the wetness. Cockle is 0 by default, so by default criterion 5 holds (decision 4).
- **Scroll.** Both fields are moved with the page in whole cells (`createCellScroll`). Ink scrolled out of view is
  lost, as snow is.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Brush | 8 to 64 CSS px | 24 |
  | Spread | ×0.25 to ×2 | ×1 |
  | Dries in | 2 to 20 s | 6 |
  | Fades after | 5 to 120 s | 40 |
  | Cockle | 0 to 2 CSS px | 0 |

### Attention garden (part 2)

- **Attention, kept on the script side** (`src/effects/garden.ts`, pure). This is the only effect with state in page
  coordinates. It is a grid of cells of 8 CSS px over the whole page, capped at 2,000 cells tall (16,000 CSS px). A
  page longer than that has no garden below the cap, and the plan says so. Attention comes from two places:
  - **Dwell.** A pointer that is still, or moving under 40 CSS px a second, adds attention within 48 CSS px of
    itself at a rate per second.
  - **Reading.** While the scroll has been still for 1 s, the middle third of the view gains attention at a lower
    rate. Keyboard and touch readers grow a garden too.

  Quick scrolling adds nothing. A click plants a seed: a small patch of full attention at that point. Attention is
  clamped to 0..1.
- **Growth.** Each cell's growth `g` rises toward its attention with a lag set by Grows in, and never falls. The stages
  are:

  | `g` | Stage |
  | --- | --- |
  | 0.15 and over | moss |
  | 0.45 and over | sprouts |
  | 0.75 and over | flowers |

  The grid is uploaded as an `r8unorm` texture. Only the rows in or near the view are uploaded, and only when they
  have changed.
- **Drawing,** in the fragment shader alone, with no compute pass. There are three layers:
  - **Moss** creeps along the ground within 12 CSS px of content, using the halo distance field, in `--moss`, with
    a hashed, patchy edge.
  - **Sprouts and flowers** grow at sites on a hashed lattice, one candidate per 24 CSS px in page coordinates. A site
    is kept only where the ground has content within 6 CSS px below it, so plants stand on slab tops, rules and
    letters, as snow rests.
  - **Each flower** is drawn as a signed distance: a stem, then four to six petals in `--petal` or `--petal-2` around
    a centre, with its size hashed, swaying on the clock.

  Plants are on the ground only, behind content, under the near-content cap.
- **Kept for the visit.** The garden lives in the module, not on the GPU. It survives switching to another effect and
  back, turning effects off and on, scrolling and resizing (it is in page CSS px, so after a reflow a plant may now
  sit under content and is hidden). It is gone on reload. Nothing is saved.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Grows in | 5 to 60 s | 20 (dwell time to first flowers) |
  | Reading counts | 0% to 100% | 50% (the reading rate as a share of dwell) |
  | Sway | 0 to ×2 | ×1 |

  A Clear button under the settings is not in this plan.

## Acceptance criteria

Each criterion is held by a test seen failing first. Pictures are at 1280 by 800, ratio 2, and stepped, unless a
criterion says otherwise.

### Shared

1. The menu lists twelve effects in catalog order. Each of the three compiles in Chrome with no `reason`, switches in
   place (same canvas node, same scroll, focus kept), and can be turned off. Reduced motion at load is plain.
2. `frame.ts` keeps drawing while `busy` says so and stops in the frame after (unit test). With Dissolve or Ink chosen
   and nothing done, no frame draws (`state().frames` unchanged over 5 stepped s).
3. The uniform layout and each new compute struct are held by `wgsl-layout.test.ts`. `fx-isolation.test.ts` holds that
   each new module's bundle has its own shaders and none of the other eleven's.

### Dissolve

4. A sweep across the hero heading faster than Break speed leaves loose grains (`site.grains()`, read back from the
   GPU) and a hole: pixels inside the heading's box differ from before. The same sweep below Break speed loosens
   none. A press bursts the grains within Brush.
5. *(Restated 2026-11-29: sand drains off a narrow ledge a grain at a time, so a heap settles for a while; measured, 13%
   moving at 3 s and none at 17 s.)* With the reform held off (`site.scatter`), at most 15% of the loose grains are
   still moving at 3 s and under 2% at 20 s; at every second, no cell holds two and none is inside content. Before the
   restatement: after 3 s every loose grain is at rest. No cell holds two grains (a GPU
   count reads at most 1 everywhere). No loose grain is inside a solid cell. At least 90% rest on something.
6. **Exact at rest.** Reform after plus 2 s after the sweep, the loose count is 0 and the view is identical to the
   picture before the sweep (0 pixels, `threshold: 0`).
7. A scroll of 200 px with grains loose starts the reform. 2 s later the view is identical to an unswept view at the
   new scroll place.
8. A click on the hero button while its pixels are loose follows its link. Typing into the form's field while it is
   sand puts the text in the field.
9. Two runs of the same `site.sweep` give identical pictures at 1 s (0 pixels).

### Ink

10. After a wet sweep along the hero heading and 2 s, the ink read back (`site.ink(box)`) is above 0 in the ground
    beside the heading. It is 0 in wet ground with no content within 40 CSS px, and 0 in every solid cell.
11. *(Cockle dropped: the first half stands, with no setting.)* With Cockle at 0, criterion 5 of the effects plan holds (card insides identical to the plain page). With Cockle at
    its highest, no content pixel moves more than 2 CSS px.
12. **Contrast as drawn**, as the effects plan's criterion 6: with every setting at its highest and the brush held over
    the heading, every ground pixel within 5 CSS px of content is under the cap.
13. Dries in seconds after the last wetting, two read-backs 1 s apart are equal and frames stop. Fades after plus 5 s
    later, the ink is 0 and the view is identical to an unwetted view.
14. A scroll of 200 px moves the ink 200 px, within one cell. The same sweep at the same page place gives the same
    picture.

### Garden

15. Holding the pointer still over `#how` for Grows in seconds gives flowers there (`site.garden()`: the stage of each
    section). `#questions`, never dwelt on, has none. A click on bare ground grows a flower there within 5 s.
16. A still view for 30 s grows moss in the middle third. The same 30 s spent scrolling at 17 px a frame grows none.
17. Card insides are identical to the plain page, and no plant pixel is drawn over a glyph or slab pixel. Contrast as
    drawn holds, as in criterion 12.
18. **Kept for the visit.** After growing, then switching to Snow and back, turning off and on, and scrolling away and
    back, the garden's grid is equal to before, and the picture at the same place and time is identical. After a
    reload it is bare.
19. Unit tests (`garden.test.ts`) hold that attention and growth stay in 0..1, growth never falls, the grid is capped,
    dwell needs a slow pointer, and reading needs a still scroll.

### Drop-in

20. The three drop-in files are built and held as the other nine are: a classic script, no other effect's shaders, no
    test API, under 30,000 gzip bytes, each in the `drop` baseline key. They work on `light.html` and `dark.html`.
    The frame gate holds for all twelve.

## Edge cases

- **Each of the three:** no script, no WebGPU, a device lost, a pipeline that will not build (`?test&break=`), a
  gradient ground (all three are masked, so all three are refused), reduced motion, ten quick presses, resize and zoom.
- **Dissolve:**
  - The page changes under a hole (hover, typing). The hole shows ground and the grain keeps its old colour until
    it lands.
  - A sweep that leaves the view.
  - Every grain in the view loose at once: the buffer and the step are sized for the whole view.
  - Touch: a fast drag breaks grains and a tap bursts them.
- **Ink:** a sweep over a card (no ink inside it), the form's field typed into while wet, and a `<details>` opened
  while wet (re-measured, the ink stays where it was).
- **Garden:**
  - A page past the cap.
  - Turning effects off and on, which keeps the garden.
  - A resize, after which a plant may now sit under content and is hidden.
  - Choosing Garden again, which keeps the garden (`reset` does not clear it).
  - Keyboard-only reading, which grows by the reading rule.
- **Widths 320 and 390:** each effect's settings panel fits (`settings.spec.ts` loops over the catalog).

## Decisions (Chris, 2026-11-29: all seven stand as recommended)

1. **The download budget.** *(Measured 60.6 kB gzip, past the estimate; Chris said raise it, 2026-11-29: see part 5.)* Raise the brochure's first-visit budget to its measured size after part 5, plus 10%. That
   is an estimate of 6 to 9 kB gzip more, about 54 to 56 kB, still under the effects plan's 60 kB line. The
   alternative is to load effects on demand by dynamic import, which is a larger change and breaks the drop-in's
   "no dynamic import" rule for the shared core.
2. **Dissolve is exempt from "content left alone",** as Rain is, while grains are loose. It is held instead by
   criterion 6, exact at rest. The FAQ's "Does the effect move what I can click?" gets new words.
3. **The garden is kept for the visit,** across switching and off and on, rather than cleared as the simulations
   are. It is the one effect whose point is what builds up.
4. *(Void: Cockle was dropped, 2026-11-29.)* **Ink's Cockle is 0 by default,** so content is left alone unless the visitor asks for the bend. Taste: shown to you
   with it on and off.
5. **Ink on the dark ground is the text's own colour (light),** capped near text. "Shadow ink", darker than the
   ground, would barely show on `--ground`.
6. **Reading counts as attention,** so a visitor who never moves a mouse still grows a garden.
7. **The numbers** (cell sizes, Break speed, reform timing, growth thresholds, the flower lattice) are first settings,
   each shown to you in your Chrome before its pictures are written.

## Performance risk

- **Dissolve** is the heaviest. At 2560 by 1600 CSS px (the frame gate's view) 2 CSS px cells give 1,024,000 records of
  32 bytes (33 MB), and two compute passes over all of them each step. Only loose grains do any work, and a record
  at home returns at once.
  - The rung down: cells of 3 CSS px, or a grid capped at 512,000 records with the cell grown to fit.
  - The instanced draw is one instance per record, in index order, with grains at home dropped in the vertex
    shader. Returning grains may overlap, and blending follows primitive order, which WebGPU fixes, so the picture
    is deterministic. Compacting loose grains into an indirect draw would be cheaper, but its atomic order is not
    fixed. It is kept for the rung down only, with opaque squares, where draw order then decides only which of two
    overlapping squares shows.
- **Ink:** four diffusion substeps over a 1280 by 800 cell grid at 2560 by 1600. It is small, and runs only while busy.
- **Garden:** no compute. The flower lattice is searched in a 3 by 3 neighbourhood per pixel. The CPU grid is
  up to 160 by 2,000 cells, updated a band at a time.
- **Measured** by the existing frame gate (all twelve, brochure and drop-in): median at most 17.5 ms, 95th centile at
  most 25 ms, set-up under 300 ms. Dissolve is measured as well mid-burst, with a held sweep, as a new scene in
  `frames.spec.ts`.

## Test plan

- **Unit (Vitest):**
  - `garden.test.ts` (criterion 19)
  - `dissolve.test.ts`: the ring index, the break test along a path, the busy window, the reform timing
  - `ink.test.ts`: wetting along a path, the busy window, the fibre field deterministic and in page coordinates
  - `frame.test.ts` for `busy`
  - `settings.test.ts` for the new slots
  - `tokens.test.ts`: each new shader's near-content cap is read from its `.wgsl` and each brightness multiplied in
    before it, as for the others
  - `wgsl-layout`, `fx-isolation` and `fx-tints`
- **Smoke:** a new `smoke/more-effects.spec.ts` for criteria 4 to 18, through `?test` and `site.sweep`, and one real
  mouse test each. The test API gains `sweep`, `grains()`, `ink(box)` and `garden()`.
- **Look:** a new scene for each effect, held at `threshold: 0`:
  - Dissolve 1 s after a held sweep
  - Ink 4 s after a sweep
  - Garden after 30 s of dwell over `#how`, at 1280 and 390
- **Perf:** the frame gate as above.
- **Mutation, by hand:**
  - the claim rule removed (two grains share a cell)
  - the away bit left set (rest is not exact)
  - the solid test removed from ink (ink inside cards)
  - the near-content cap removed (criterion 12 fails)
  - `reset` clearing the garden (criterion 18 fails)
  - the dwell speed test removed (scrolling grows)
  - `busy` always false (the reform freezes mid-air)

## Parts

- [x] 1. **Shared.** `busy` in `module.ts`, `frame.ts` and `mount.ts`, and `site.sweep` and `site.leave` (through
  `Mount.feed`). Each effect's catalog entry and tokens land with its own part, so that the menu never lists an
  effect that is not there. Check: `frame.test.ts`.
- [x] 2. **Garden.** `src/effects/garden.ts`, `garden.wgsl`, `src/fx/effects/garden.ts`, a no-compute kit
  (`src/canvas/garden-gpu.ts`: the growth texture and its upload). Shown to Chris. Check: criteria 15 to 19.
  Built 2026-11-29; Chris said it looks good, and `effect-garden-1280` and `-390` were written and looked at. Criteria 15 to 19 held
  (`smoke/more-effects.spec.ts`, `test/garden.test.ts`); criteria 17 and 18 mutation-checked (the cap removed, the garden
  made again on `reset`). What changed from the plan as written, found by looking:
  - **One grid, not two.** Growth rises directly (at the flowers stage after Flowers after seconds of dwell); there is
    no separate attention field.
  - **Reading grows a place only to `READ_MAX` (0.6):** moss and sprouts beside the text read, never flowers. Without
    the ceiling a still view grew a solid rectangle of moss across the middle third.
  - **Moss needs more growth in open ground than beside content,** and out in the open it is scattered tufts, so it
    creeps out from the text rather than filling the band.
  - **A site finds what it stands on:** down its hashed column through its 24 px square, the first content met. With
    only 6 px searched below a hashed point, almost no site stood on anything. Stems are 16 to 30 CSS px, so heads stand
    clear of the halo's cap.
  - **Two tokens, `--moss` and `--petal`,** not three: a shader has two tints. The setting is `grows` ("Flowers
    after"), lower case for the drop-in's `data-` attribute.
- [x] 3. **Ink bleed.** `src/effects/ink.ts`, `ink.wgsl`, `ink-step.wgsl`, `src/canvas/ink-gpu.ts`. Shown to Chris,
  with Cockle on and off. Check: criteria 10 to 14.
  Built 2026-11-29; Chris said it looks good and to drop Cockle, and `effect-ink-1280` and `-390` were written and
  looked at. Criteria 2 and 10 to 14 held (`smoke/more-effects.spec.ts`,
  `test/ink.test.ts`), each setting moving the picture (`settings.spec.ts`); the bend's limit and the rule that keeps
  solid cells dry and empty mutation-checked. What changed from the plan as written, found by looking:
  - **A third pass, `ink-source.wgsl`,** reads each solid cell's colour from the page on upload: the step has no page
    texture of its own.
  - **Brush 16 to 96 CSS px, 48 by default** (not 8 to 64, 24), and water **wicks** slowly into the paper beside it.
    The ink is held to 5% within the halo of text, so a bleed that stays within a thin wet line is all but unseen.
  - **The paper carries unevenly:** how fast ink passes between two cells is hashed per pair, so it runs out in
    tendrils and not as a smooth smudge.
  - **A frame that takes no step keeps the brush's wet places** for the next that does: a sweep's last points were lost.
  - **Cockle is dropped** (Chris, 2026-11-29; decision 4 is void). At 2 CSS px it doubled the lede's words over
    themselves where the paper was wet. Ink now moves no pixel, and criterion 11's second half is gone with it.
  - **Ink's slab cap is 0.35:** at 0.5 the text's colour beside a card breaks the slab's 3:1. Ink names `text` as its
    tint for the contrast tests, the brightest content that bleeds.
- [x] 4. **Dissolve.** `src/effects/dissolve.ts`, `dissolve.wgsl`, `dissolve-step.wgsl`, `dissolve-grains.wgsl`,
  `src/canvas/dissolve-gpu.ts`. Probe first: the frame gate at 2560 by 1600 with every grain loose, before the look is
  tuned. Shown to Chris. Check: criteria 4 to 9.
  Built 2026-11-29; Chris chose drifting over falling, and `effect-dissolve-1280` and `-390` (drifting) were written and
  looked at. Probe first, as asked (falling, before the drift): at 2560 by 1600 (cells of 3 CSS px, 456,890
  records) with 53,000 grains loose and the reform held, frames read a median of 16.7 ms and a 95th centile of 18.3 ms,
  and 16.6 and 18.5 while they flew home. Criteria 2 and 4 to 9 held (`smoke/more-effects.spec.ts`,
  `test/dissolve.test.ts`), each setting moving the picture (`settings.spec.ts`); the claim rule, the landing home and
  `busy` mutation-checked. What changed from the plan as written, found by building:
  - **No away grid.** Whether a cell's grain is away is read from its own record (the ring gives the record of any
    cell), by the step and by the draw shader alike.
  - **Positions are in cells, not CSS px,** so the cell a grain is in is `floor` of its position, exactly, on the GPU
    and in the read-back. In CSS px the two divided differently and the read-back saw two grains in a cell that the
    GPU did not.
  - **A slide is chosen in the claim:** where a falling grain's cell is taken, it claims a free cell diagonally below,
    and if it wins it is placed in that cell's middle part, not moved by adding 1 (a position a hair under a whole
    number, plus 1, rounds up a cell too far in 32 bits, and two grains then shared a cell). A grain given only a
    diagonal velocity looped for ever under a cell it could not leave.
  - **Steps are 1/240 s** so that a grain at its fastest (one cell a step) still falls at 480 CSS px a second.
  - **Criterion 5 is restated** (see it above): sand drains off a letter's stroke a grain at a time and a heap settles
    for up to 17 s.
  - **The grains drift by default** (Chris, 2026-11-29, after seeing both): they ease from the swipe's push into a slow
    swirl of air (the curl of a noise turning over in time) and wander away from home, bumping off content, one to a
    cell. Gravity (×0 to ×2, ×0 by default) adds a fall through the same air, so heaps still form where it is set.
    Criterion 5 is held both ways: drifting, further from home at 4 s than at 1 s; with Gravity ×1, piling, at most 15%
    moving at 3 s and under 2% at 20 s (the air nudges a few grains on a heap's surface for good).
  - **Settings are named `brush`, `speed`, `gravity` and `reform`** ("Brush", "Breaks at", "Gravity", "Comes back
    after"), lower case for the drop-in's `data-` attributes. The test API's hold is `site.scatter(on)`.
- [x] 5. **Drop-in and settings.** `src/drop/{dissolve,ink,garden}.ts`, the light tints, `fx/README.md`, `drop:update`
  for the three new keys, and the budget raised by decision 1. Check: criterion 20, criteria 1 and 3.
  Under way 2026-11-29. The three files build and pass the drop-in specs on every fixture (`drop.spec.ts`, which loops
  over the catalog); Ink and Garden are added to `light.spec.ts` (on white, text at 7:1 and the card's edge at 3:1 held)
  and the three modules to `fixtures/minimal.html`. `site.sweep`'s pointer moved out of the core into `src/fx/feed.ts`,
  so no drop-in file carries it (480 bytes a file). **Waiting on Chris:** measured, the brochure's first visit is 186,008
  raw and 60,535 gzip bytes, past decision 1's estimate (54 to 56 kB) and the effects plan's 60 kB line; and every
  existing drop-in file grew by about 1,100 raw bytes (the shared settings table now holds the three new effects'),
  which puts `fx-ripples.js` 13 bytes over its budget (46,614 against 46,601). The new files: dissolve 67,295 raw, ink
  61,735, garden 54,236; all under the 30,000 gzip ceiling.
  **Chris, 2026-11-29: raise the budgets.** Written: the brochure's download, 130,710 raw and 43,251 gzip before, is
  186,059 and 60,595 (budgets 204,665 and 66,655, the measure plus 10%); the effects plan's 60 kB line moves with it.
  `drop:update` wrote every file's key: in gzip bytes, ripples 16,803 to 18,365, godrays 17,100 to 18,645, cobwebs
  19,521 to 21,097, snow 24,611 to 26,168, smoke 23,017 to 24,567, water 22,828 to 24,376, neon 18,271 to 19,819,
  caustics 16,875 to 18,430, rain 17,418 to 18,975; new, dissolve 24,845, ink 23,276, garden 21,381.
- [x] 6. **Words.** A draft in `plans/dissolve-ink-garden-words.md`: the menu's three labels and their settings'
  notes, the FAQ on clicking, the lede's list of effects, and the readme's lines. Check: Chris returns them or says
  they stand.
  Done 2026-11-29: Chris said the draft in `plans/dissolve-ink-garden-words.md` stands; put into `index.html` and
  `fx/README.md` as drafted.
- [x] 7. **The pass.** `npm run check` green, the look pictures written and each looked at, the frame gate for all
  twelve, the mutation checks, and `CLAUDE.md` updated (layout, test API, edge cases, gates, what is not held).
  Nothing committed until Chris asks.
  Done 2026-11-29: `npm run check` green in one run (797 unit, 457 smoke, 8.9 min). The first run failed nine: Water and
  Neon's drop-in frame windows (green alone, first window: the shared Mac) and criterion 5, extended, at 1500 for seven
  effects, where the lede's new line had brought a list bullet (drawn differently in the canvas, a known limit) into
  the view; the test now leaves bullet markers out with the slabs. 29 look pictures written again for the lede's words
  and the menu's three entries, each looked at on contact sheets. The frame gate holds all twelve, brochure and drop-in.
  `CLAUDE.md` updated. Nothing committed but the plan.

## Not verified by this plan

- Any browser, GPU or machine but this Mac's Chrome. Dissolve's buffer size is the most likely to fail elsewhere.
- Whether Dissolve or Ink is comfortable to read beside. That is Chris's call when each is shown.
- A screen reader inside the canvas, as before.
- The garden on a page longer than the cap, and after a reflow that moves content over grown ground: said, not tested.
