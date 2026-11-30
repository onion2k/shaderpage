# Three quiet effects: Shadows, Paper and Dappled shade

State: landed on main at e10d794, 2026-11-30.

Built on the branch `quiet-effects` (Opus, at Chris's word), parts 1 to 6. Chris saw the three effects and said they and the words stand (2026-11-30).

## Context

Chris asked for effects that are passive: subtle things that need nothing from the visitor and might make any site
look nice. From the ideas offered (2026-11-30) these three were recommended, one of each kind:

- **Shadows.** A soft contact shadow under each card, button and field, as if each sat a few pixels above the paper.
  It is still: drawn once, and again only when the page changes or scrolls.
- **Paper.** A faint grain and fibre texture on the ground, fixed to the page so it scrolls with it. It is still.
- **Dappled shade.** Light through leaves on the ground, swaying slowly. On a light page it is leaf shadow, and on a
  dark one it is flecks of sun. It is ambient.

All three work on any page through the drop-in files, and none needs a pointer. Most real sites have a light ground,
and all three are made for one first.

This plan is written on Opus in plan mode. It is to be built on Sonnet by the `builder` agent, one part at a time, each
effect shown to Chris before its pictures are written.

## Where it stands now (read from the code)

- There are twelve effects in `src/effects/catalog.ts`. Each has three facts: `ambient`, `masked` and `brightens`.
- `brightens` decides two things:
  - The renderer makes the halo on each upload only for such an effect (`renderer.ts`, `if (brightens(current))
    makeHalo()`).
  - `test/tokens.test.ts` reads that effect's `LIGHT_NEAR_MAX` and `SLAB_NEAR_MAX` from its `.wgsl` file.

  On a light ground, `lay()` in `common.wgsl` already shades rather than lights, so a "brightening" effect is in fact
  one that changes the ground's brightness beside content. `smoke/light.spec.ts` holds those effects on a white page.
- **The halo.** `halo` is the distance field from every solid pixel. `halo_text` is the same from text on the ground
  alone, leaving out slabs (`halo.wgsl`, `fs_seed_text`). `slab_distance` measures to the slab boxes.
- **Reduced motion.**
  - `preference.ts` has `startsOn(reduced) = !reduced` and `onSettingChange`.
  - `mount.ts` `start()` turns effects on at load only if `startsOn`, and the system setting moves the state until
    the visitor has pressed the control.
  - The drop-in's `decideStart` uses the same `startsOn`.
  - No effect is still today, so all of this is "motion: off".
- **Frames.** A non-ambient effect draws on upload, on a scroll and while busy. At rest it draws nothing. Shadows and
  Paper fit that as they are, and need no new frame machinery.
- **Budgets.** The brochure is 60,595 gzip bytes against a budget of 66,655. Every drop-in file carries every effect's
  settings table, so three new effects grow all fifteen files a little.

## What

### Shared (part 1)

- **Catalog.** Three new ids, in order after Garden:

  | id | Label | ambient | masked | brightens | still |
  | --- | --- | --- | --- | --- | --- |
  | `shadows` | Shadows | no | yes | yes | yes |
  | `paper` | Paper | no | yes | yes | yes |
  | `dapple` | Dappled shade | yes | yes | yes | no |

  `brightens` keeps its name. Its comment becomes "changes the ground's brightness beside content (lights a dark
  ground, shades a light one), so the halo is made and the caps hold". Renaming it would touch every module for no
  gain.
- **A fourth fact, `still`.** The effect has no motion of its own: nothing it draws changes unless the page does or
  scrolls (decision 1).
  - `preference.ts` becomes `startsOn(reduced, still)`, which is `!reduced || still`.
  - `onSettingChange` takes `still` too, and the rule for the visitor's own press is unchanged.
  - `mount.ts` passes the fact of the effect now chosen.
  - `decideStart` in the drop-in passes its one module's fact. So `fx-shadows.js` and `fx-paper.js` start on in a
    reduced-motion browser, and every other file starts off as now.
  - In the brochure, the default effect is Ripples, so a reduced-motion load is still plain. Choosing a still effect
    turns effects on, as any choice does. If reduced motion is then set while it is on, it stays on. Choosing a
    moving effect while reduced motion is set is the visitor's own choice, so effects stay on, as a choice does now.
- **The control's note.** Where reduced motion is set and the chosen effect is still, the words say so. The drafts are
  in the words file (part 5).
- **Tokens.**
  - `--leaf`: the leaf-shadow colour, a cool dark green-grey, used on a light ground.
  - `--sun`: the warm fleck colour, used on a dark ground.
  - Both go in `tokens.css`, in `DEFAULT_TINTS` with a light set, and in the `--fx-*` overrides.
  - Shadows and Paper use no token: Shadows darkens toward black, and Paper moves the ground's own colour a level or
    two either way.

### Shadows (part 2)

- **What casts.** Anything painted: the texture's alpha, not `solid_mask`. A white card on a white page has alpha but
  no contrast, so `solid_mask` would miss it, and its shadow is exactly what makes it read as a card. Text on the
  ground casts nothing. Within `halo_text`'s reach of text the shadow is held to 0, so letters never get drop
  shadows and text keeps 7:1.
- **The shadow** at a ground pixel is a weighted blur of alpha over a disc of radius Softness, centred Depth CSS px
  against the light (above, by default).
  - The blur uses 16 taps on a fixed Vogel spiral, the same at every pixel. There is no hashed rotation, so there is
    no noise and the picture is exact.
  - It is drawn only where the page pixel is not fully opaque, so it shows on the ground and never inside a card.
  - Its strength is `Strength × blur`. On a dark ground it is multiplied into the ground. On a light ground it goes
    through `lay` with a black tint, so the caps bound it the same way in both modes.
- **Caps.** `LIGHT_NEAR_MAX` is 0 within 6 CSS px of text. `SLAB_NEAR_MAX` is read by `tokens.test.ts`: the shadow
  against a slab's own edge must keep the dimmest slab edge at 3:1. On a light page the shadow makes a white card
  stand out more, but a grey border on a white card could fall below 3:1, so the cap is worked out for that.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Depth | 1 to 16 CSS px | 4 |
  | Softness | 2 to 24 CSS px | 10 |
  | Strength | ×0 to ×2 | ×1 (0.22 of black at the darkest) |
  | Light from | −45° to 45° | 0° (above) |

### Paper (part 3)

- **The texture** is worked out from page coordinates in CSS px, so it is fixed to the page, scrolls with it, and is
  the same at every pixel ratio. It has two layers:
  - **Grain:** value noise at 1 to 2 CSS px, ±Grain levels.
  - **Fibres:** a few long, thin, faint strands per 200 CSS px, hashed per tile, lighter on a dark ground and
    darker on a light one.
- **Where it shows.** On the ground only, where the page pixel is not opaque. Card insides are unchanged, so Paper
  passes "content left alone" as the lights do.
- **Strength.** At most 4 of 255 levels by default and 8 at the highest setting, through `lay` (each layer has a
  lighter and a darker half). The near-content cap is read by `tokens.test.ts` like any other.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Grain | ×0 to ×2 | ×1 |
  | Fibres | ×0 to ×2 | ×1 |
  | Grain size | 1 to 4 CSS px | 1.5 |

### Dappled shade (part 4)

- **The pattern** is fixed to the view, not the page, as light through a window falls on the screen and not on the
  paper. It is the shadow of a canopy:
  - Leaves are hashed ellipses on a jittered lattice, in two layers at two sizes. The far layer is softer, its
    penumbra wider.
  - Each layer sways on the clock: a slow rotation of each leaf, plus a drift of the whole layer.
  - The gaps between leaves make round sun-spots. A soft threshold of the layered leaf coverage `p` gives this
    (light shining through small gaps makes round images of the sun).
- **Drawing.**
  - On a light ground, shade `(1 − p) × Strength` laid with `--leaf`.
  - On a dark ground, light `p × Strength` laid with `--sun`.
  - Both use `lay`, so the caps hold in both modes: `near_content` beside text and `near_slab` beside slabs.
  - It is ground only. Card insides stay as the page draws them.
- **Reduced motion.** It moves, so it is not still. It is off under reduced motion, like every moving effect.
- **Settings:**

  | Setting | Range | Default |
  | --- | --- | --- |
  | Strength | ×0 to ×2 | ×1 |
  | Leaf size | 40 to 200 CSS px | 90 |
  | Breeze | ×0 to ×2 | ×1 (×0 is still leaves, still drawn every frame) |

## Acceptance criteria

Each criterion is held by a test seen failing first. Pictures are at 1280 by 800, ratio 2, and stepped, unless a
criterion says otherwise.

### Shared

1. The menu lists fifteen effects in catalog order. Each new one compiles with no `reason`, switches in place (same
   canvas, scroll and focus), and turns off and on.
2. `preference.ts` unit tests:
   - `startsOn(true, true)` is true and `startsOn(true, false)` is false.
   - A setting change while a still effect is on, with no press, leaves it on.
   - After a press, the visitor's choice holds as now.
3. Brochure, with reduced motion emulated at load: the page loads plain, as now. Choosing Shadows turns it on. Turning
   reduced motion off and on again leaves Shadows on. Choosing Dappled shade under reduced motion is on, by the
   visitor's choice.
4. Drop-in, with reduced motion emulated: `fx-shadows.js` and `fx-paper.js` start on and draw. `fx-dapple.js` starts
   off with the page untouched, as `fx-ripples.js` does.
5. Shadows and Paper draw nothing at rest: `state().frames` is unchanged over 5 stepped s with nothing done. Dappled
   shade draws every frame.

### Shadows

6. Below each card and the hero button, the ground within Depth plus Softness is darker than the plain page's ground:
   on the brochure, and on `light.html` where its white cards on white show a shadow. Above a card, with the light
   from above, there is no change beyond 2 levels.
7. Card insides and every content pixel are identical to the plain page (0 pixels). Within 6 CSS px of text on the
   ground, no pixel differs from the plain page.
8. **Contrast as drawn:** each slab's edge at 3:1 and text at 7:1, over the whole view, with every setting at its
   highest. Held on the brochure, `light.html` and `dark.html`.
9. Light from at −45° moves the shadow sideways: the pixels darkened on the right of a card's foot outnumber those on
   its left.

### Paper

10. The ground's pixels vary: their standard deviation is above 0.5 levels and their largest change at most 8 levels
    at the highest setting. Content and card insides are identical to the plain page.
11. **Fixed to the page:** after a scroll of 200 px, the ground at a page point is the same as before (0 pixels over a
    patch of open ground).
12. Contrast as drawn, as criterion 8.

### Dappled shade

13. On `light.html` the ground is darker than white somewhere in the view by at least 8 levels, and on the brochure it
    is brighter than `--ground` by at least 8 levels. Neither happens inside a card.
14. It moves: two pictures 1 s apart differ on the ground. With Breeze at 0 they are identical.
15. Contrast as drawn, as criterion 8, with the pattern held (a test hook, `site.light` style) at its strongest
    over the heading.

### Drop-in and gates

16. The three files are built and held as the others are: one classic script, no other effect's shaders, no test API,
    under 30,000 gzip bytes, and in the `drop` baseline. They work on `light.html` and `dark.html`, and
    `light.spec.ts` covers all three.
17. The frame gate holds for all fifteen, brochure and drop-in. The look pictures are written for each new effect at
    1280 and 390.

## Edge cases

- **Each of the three:**
  - no script, no WebGPU, a device lost, `?test&break=`
  - a gradient ground: all three are masked, so all three are refused
  - resize and zoom
  - ten quick presses
- **Reduced motion:**
  - set at load
  - changed while a still effect is on
  - changed while a moving one is on, before and after a press
  - choosing between a still and a moving effect while it is set
- **Shadows:**
  - a page whose painted regions are full-width bands (a header bar casts a band of shadow under it, by design)
  - a fixed header over the page: it casts on the page beneath it as it would in print. That is not tried.
  - an element with a box-shadow of its own, which doubles. The readme says to leave Shadows off there or remove the
    page's own.
- **Paper:** a page whose ground is not flat is refused, as now. A page longer than 16,000 px still has paper, since it
  is worked out from coordinates and kept nowhere.
- **Dappled shade:**
  - a scroll, where the pattern stays put as the page passes beneath it
  - a pixel ratio change, where the leaves keep their CSS size

## Decisions (Chris's; the parts assume my recommendation)

1. **Still effects stay on under reduced motion**, at load in the drop-in and when the setting changes in the
   brochure. Nothing in them moves but the page itself. The alternative is to keep every effect off under reduced
   motion, as now, which is simpler and drops the `still` fact.
2. **Shadows casts from anything painted, not only slabs**, so a white card on white casts, and so does a coloured
   band. The alternative is to cast from slab boxes only (`u.boxes`), which is exact but square-cornered, and misses
   everything the measure does not call a slab.
3. **Dappled shade is fixed to the view, not the page.**
4. **Shadows and Paper count as `brightens`**, with the flag's comment changed, rather than a new flag beside it.
5. **The numbers** (Depth, Softness, Strength, grain levels, leaf size) are first settings, each shown to Chris in his
   Chrome before its pictures are written.

## Performance risk

- **Shadows** reads 16 texture taps per ground pixel. At 2560 by 1600 and ratio 2 while scrolling, that is a full-view
  draw each frame, which the frame gate times.
  - The rung down: taps from the half-size halo-sized texture, or 8 taps.
  - At rest it costs nothing.
- **Paper** is a few hashes per pixel, and costs nothing at rest.
- **Dappled shade** is two lattice layers, each reading a 3 by 3 neighbourhood, every frame. It costs about what
  Caustics does.
- **Bytes.** Three shaders and three settings tables, estimated at 2 to 3 kB gzip on the brochure, within the 6 kB
  left. Each drop-in file grows by the three settings tables, about 0.2 kB. Measured in part 6. If over, it comes back
  to Chris rather than the budget being raised.

## Test plan

- **Unit (Vitest):**
  - `preference.test.ts` (criterion 2)
  - `catalog.test.ts` (the fourth fact, the order, the brightens list)
  - `settings.test.ts` (the new slots)
  - `tokens.test.ts`: each new shader's caps read from its `.wgsl`, and Shadows' slab cap worked out for a grey
    border on white
  - `fx-tints` (`--leaf`, `--sun`)
  - `drop-decide` (`decideStart` with `still`)
  - `wgsl-layout` and `fx-isolation`
- **Smoke:**
  - a new `smoke/quiet-effects.spec.ts` for criteria 3 and 5 to 15
  - `drop.spec.ts` for criterion 4 (reduced motion emulated through `page.emulateMedia`)
  - `light.spec.ts` for the three
- **Look:** each new effect at 1280 and 390, held at `threshold: 0`. Dappled shade at 3 s.
- **Mutation, by hand:**
  - `still` ignored by `startsOn` (criterion 4 fails)
  - the text suppression removed from Shadows (criterion 7 fails)
  - Paper in view coordinates (criterion 11 fails)
  - the opaque test removed (card insides change)
  - Breeze not read (criterion 14's second half fails)

## Parts

- [x] 1. **Shared.** The catalog's three entries and the `still` fact, `preference.ts`, `mount.ts`, `decideStart`,
  and the tokens. Check: criteria 2 to 4 with a stub module, the unit tests.
- [x] 2. **Shadows.** `src/effects/shadows.wgsl`, `src/fx/effects/shadows.ts`, `src/drop/shadows.ts`. Shown to Chris on
  the brochure and `light.html`. Check: criteria 6 to 9.
- [x] 3. **Paper.** `src/effects/paper.wgsl` and its modules. Shown to Chris. Check: criteria 10 to 12.
- [x] 4. **Dappled shade.** `src/effects/dapple.wgsl` and its modules, plus a test hook to hold the pattern. Shown to
  Chris. Check: criteria 13 to 15.
- [x] 5. **Words.** (Chris: they stand, 2026-11-30; applied to `index.html` and `fx/README.md`.) A draft in `plans/quiet-effects-words.md`: the menu's labels and their settings' notes, the
  control's note under reduced motion, the lede's list, the FAQ's "Is the page redrawn all the time?", and the
  readme's lines (the file list, settings rows, colour names, reduced motion, and the box-shadow caveat). Check: Chris
  returns them or says they stand.
- [x] 6. **The pass.** (`npm run check` green, 2026-11-30: 838 unit and 529 smoke tests.) `drop:update` for the three new keys, `npm run check` green, the look pictures written and each
  looked at, the frame gate for all fifteen, the mutation checks, and `CLAUDE.md` updated. Nothing committed until
  Chris asks.

## Not verified by this plan

- Any browser, GPU or machine but this Mac's Chrome.
- Whether a visitor who asked for reduced motion is content with a still effect. That rests on decision 1.
- Shadows on host pages with their own box-shadows or translucent layers: said in the readme, not tested.
- A screen reader inside the canvas, as before.

## What changed in the building

- **Dappled shade's first look read as camouflage**, and on white each line of text sat in a clear box, since the near-
  text cap made a clearing round it. Now the leaves are smaller and softer, the canopy is thick in broad clumps and open
  between them, and on a light ground the shade is held near text by `SHADE_NEAR_MAX`, equal to `SHADE_MAX`: shade on
  white only darkens the paper under dark type, and `tokens.test.ts` holds near-black ink at 7:1 under it. On a dark
  ground the sun is held near text by `LIGHT_NEAR_MAX`, as the lights are.
- **No test hook for Dappled shade** (criterion 15): its contrast is measured at its highest settings at stepped times,
  in `effects.spec.ts` and `light.spec.ts`. The caps are per pixel, so a held pattern would add nothing the times do not.
- **Paper's maxima were cut** to 2.3 levels of grain and 1.5 of fibre at ×1, since grain and a fibre on one pixel came to
  13 levels at the highest setting, over criterion 10's 8.
- **The menu's radios stand in two columns from 64rem wide**, read down the first and then the second: fifteen rows of
  a target's height no longer fitted under the header at 800 tall, and `settings.spec.ts` holds that the whole panel
  shows at a desk's size.
- **The `drop` baseline was written by hand for the three new files only.** `drop:update` writes every file's budget
  again from its new size, which would have raised the other twelve's quietly. They grew by about 0.3 kB each (the three
  new settings tables) and are inside their budgets. The brochure's download is about 63 kB gzipped, inside its budget,
  which is unchanged.
- **The frame gate caught Paper and Dappled shade scrolling** at 2560 by 1600 (median gaps 18.8 and 18.4 ms), when every
  pixel is drawn every frame. Paper now reads only the 2 by 2 block of fibre tiles a point can be reached from (a strand
  reaches under half a tile), and Dappled shade works out no leaves where the canopy is open and gives its far, soft
  layer one leaf a cell: 16.9 and 16.7 ms. Shadows passed as built.
- **Tokens:** `--sun` `#ffd89a` and `--leaf` `#a8c8b0` on the brochure (each 3:1 against `--ground`); the light set
  `#8a5a00` and `#2f4a3a`.
- **Mutation checks**, each seen failing: `still` ignored by `startsOn` (unit tests); the near-text cap taken from
  Shadows (criterion 7); Paper in view coordinates (criterion 11); the shade drawn over opaque pixels too (criterion 5 of
  the effects plan, 140 levels inside a card; with the early return for opaque pixels left in, the same change was an
  equivalent mutant); Breeze not read (criterion 14).
