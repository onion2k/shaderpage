# The ground map: a ground colour for each part of the page, not one for the whole page

State: landed on main at ea3fca3, 2026-12-01.

## Context

The effects work well on simple pages and badly on pages built from blocks of colour. The commonest case is a
full-width hero that is not the colour of the page around it. Chris raised it on 2026-12-01, after a first idea (a list
of CSS selectors that decide what counts as content) was put aside as treating the symptom.

The cause is that the core holds **one ground colour for the whole page**:

- `readGround` (`src/fx/ground.ts`) returns one colour. `plans/covering-ground.md` made that the colour of what covers
  the page, but it is still one.
- `solid_mask` (`common.wgsl`) calls a pixel content when it is opaque and far from `u.ground`. Every pixel of a dark
  hero on a white page is far from white, so the hero is one solid mass.
- `classify` (`measure-generic.ts`) calls the hero a card (a background of its own, 48 by 48 or more), so it is a slab
  to the simulations, the halo and the slab caps.
- `u.ground_mode` is one value, so the lit effects shade everywhere on a light page, the dark hero included, and the
  tints are one set.

What a visitor sees on such a page:

- **Snow, water and smoke** treat the hero as a wall. Snow rests along its top edge, and smoke goes round it.
- **The masked effects stop at it.** The hero's pixels are opaque, so `over(c, base)` draws the page over the effect,
  and the effect has a hole the shape of the hero.
- **The lit effects go the wrong way on it.** On a light page they shade, so on the dark hero they darken what should
  be lit. Contrast is never worked out against the hero's colour.

The fix: the ground becomes a **map**. Each full-width block of plain colour (a **band**) is ground in its own colour,
as the covering element already is. Bands are cleared while a masked effect runs, as carriers already are, and the
shader reads the ground at each pixel from a texture drawn from them.

## Where it stands now (read from the code, 2026-12-01)

- **The ground.** `readGround(root)` → `decideGround(layers)`: the chain from `html` down to the root, then the
  covering walk below it (one child at each level that is half the root's area or more). It gives
  `{ colour, blocked, carriers, carrierColours }`. It is read once in `mount.ts` `enable`, before wrapping. The colour
  is not read again while open. `findCarriers` finds the carriers again on each measure, by mark or by colour.
- **Clearing.** `wrap.ts` `setCarriers` marks carriers `data-htmlgpu-fx="ground"`. `WRAP_CSS` has
  `html[data-htmlgpu-fx="masked"] [data-htmlgpu-fx="ground"] { background-color: transparent !important }`. A marked
  element's computed background is therefore transparent, which is why `findCarriers` keeps the colours it read.
- **The measure.** `measureGeneric(ground)` reads up to 5,000 elements and `classify(facts, ground, rootWidth)` judges
  each. A card is a box with a background that `differs` from the one page ground, or a drawn border, at 48 by 48 or
  more. `data-fx-solid` and `data-fx-ignore` already override it.
- **The shaders.** `u.ground` and `u.ground_mode` are uniforms (`uniforms.ts`, `GROUND` and `GROUND_MODE`;
  `groundMode` in `ground-mode.ts` is luminance above 0.4). They are read in `common.wgsl` (`solid_mask`, `lay`,
  `over_ground`), `halo.wgsl` and `solid.wgsl` (through `solid_mask`), and in the effects' own files: caustics,
  cobwebs, dapple, dissolve, dissolve-source, godrays, garden, ink, ink-source, neon, paper, shadows, smoke, snow,
  water. Rain reads `u.tint` only.
- **Bindings.** Group 0 is the page texture, the sampler and the uniforms. Group 1 is the halo (binding 0), the
  jump-flood seeds (binding 1) and the text halo (binding 2). Simulations use group 2.
- **Tints.** `readTints(root, mode)` picks one set, `DEFAULT_TINTS` (dark) or `LIGHT_TINTS`, by the page's one mode.
  A `--fx-<name>` on the root overrides it. `u.tint` and `u.tint2` carry the chosen effect's.
- **The brochure** has its own ground (the `--ground` token), its own measure (`src/measure.ts`) and no carriers. It has
  no bands of other colours.

## What

### Bands

- **Why not width.** Many pages put their content in a fixed-width column in the middle of a wide screen. Inside a
  column, the hero and the cards both fill the column's width, so no share of the root's width can tell them apart. On a
  phone, an ordinary card is over 90% of the width. A band is told from a card by how it sits (decision 1, revised on
  2026-12-01).
- **What a band is.** An element inside the root that paints a colour of its own that differs from the ground beneath
  it, and that is:
  - **plain:** no background image or gradient, no border radius, no `box-shadow`, and no drawn left or right border
    (a top or bottom border is allowed: a section's rule);
  - **filling its column:** its border box's left and right edges are within 1 CSS px of its parent's content box;
  - **in the flow:** not `position: fixed`, `sticky` or `absolute`, and at least `MIN_CARD` (48 CSS px) tall;
  - **not a control:** not a heading, button, field or `hr`, and without `data-fx-solid`;
  - **and either tall or stacked:**
    - **tall:** at least `BAND_TALL` (a third) of the view's height, read on each measure;
    - **stacked:** no gap (1 CSS px or less) between it and its previous or next sibling element, where that sibling
      also fills the column. The sibling may have no background: a coloured section between two plain ones is a band.
  - A box that covers half of the root's area is a band too, whatever else: the covering walk's rule (`COVERS`).

  A box that fails these is judged by `classify` as it is today. A card has ground showing above and below it, or has a
  border, rounded corners or a shadow. A gradient hero stays a card.
- **What the rule gets wrong, on purpose.** A tall, plain, unbordered panel in a column (a pale feature box) is taken as
  a band: effects draw over it and snow does not rest on it. Rows of a striped list with no gap between them are bands.
  Both look like ground, which is the milder mistake; `data-fx-solid` puts either right.
- **`data-fx-ground`** makes an element a band when it has a plain colour, whatever its size (decision 2).
  `data-fx-solid` makes it a card, and wins where both are set. `data-fx-ignore` leaves it out, as now.
- **Paint order.** Bands are kept in document order, so a band inside a band is drawn after it, as the page paints it.
  `z-index` and overlapping positioned bands are not followed: a known limit.
- **The covering walk stays.** It gives the base ground under everything and its carriers, as now. A carrier and a
  band are both cleared by the same mark. The base ground is what `u.ground` still holds, for a pixel no band covers.
- **The nested sheet** (a grey wrapper round a white `main`) is now right. Both are bands, so the grey margin is drawn
  grey. `plans/covering-ground.md` listed this as not held; its test is turned round.

### The measure

- `measureGeneric` finds bands in the same pass that finds blocks, since it reads each element's computed background
  already. It returns both.
- **The ground beneath an element** is the colour of the innermost band (or carrier) that holds it, else the base
  ground. `classify` is given that local ground, so a white card on a grey band is a card, and a grey box on a grey
  band is not.
- **A marked band's colour** is the one read before it was marked, kept in a `WeakMap` by element, since its computed
  background is transparent while marked. A band whose colour the page changes while marked keeps the first colour
  until effects are off and on: a known limit, said in the readme.
- **Pure and impure, split as now.** `decideBand(facts, beneath, root)` and `groundBeneath(...)` are pure and
  table-tested. `measureGeneric` is the only reader. The facts a band needs that the measure does not read today: the
  `box-shadow`, the radius, the left and right borders, the parent's content box, the boxes of the previous and next
  sibling elements, and the view's height. All are read in the same pass; a sibling's box is read once and kept.
- **Mount.** The generic readers hand bands to `mount` through a new optional `bands()` option, read after each
  measure (decision 3). The brochure passes none and draws as now. `setCarriers` is given carriers and bands together.

### The ground texture

- **A view-sized texture of the ground colour at each pixel** (`rgba8unorm`, the canvas's size), drawn on each upload
  before the halo passes. It is cleared to the base ground, then each band in view is drawn as a rectangle in its
  colour, in document order, offset by the scroll (decision 4).
- **New files.** `src/canvas/ground-map.ts` holds the texture, its pass and the instance buffer.
  `src/effects/ground-map.ts` is pure: bands in page coordinates to the rectangles in view, culled to the view and
  capped (`BANDS_MAX`, 256). `src/effects/ground-map.wgsl` draws them as instanced quads.
- **Binding.** Group 0, binding 3: `ground_tex`. Every effect's pipeline already shares group 0's layout.

### The shaders

- **`common.wgsl`.**
  - `ground_at(p)` reads `ground_tex` at the pixel by `textureLoad`, exactly.
  - `mode_at(g)` is the luminance rule of `ground-mode.ts`, written again in WGSL, and held equal by a test that reads
    the constant from the shader text (as `wind_at` is held by `test/snow.test.ts`).
  - `solid_mask(c, p)`, `lay(base, tint, k, p)` and `over_ground(c, p)` take the pixel and use the local ground and
    mode.
- **Each effect** that reads `u.ground` or `u.ground_mode` reads `ground_at` and `mode_at` instead: the fifteen files
  listed above. Where an effect uses the ground in a compute pass (`dissolve-source`, `ink-source`), it reads the
  texture at the cell's pixel.
- **Tints for both modes.** The uniform carries `tint`, `tint2`, `tint_light` and `tint2_light` (eight more floats,
  before `params`; `wgsl-layout.test.ts` holds the layout). A shader picks a set by `mode_at`. A host's `--fx-<name>`
  sets both sets to the same colour (decision 5).
- **The halo** is seeded from `solid_mask` with the local ground, so text on the hero seeds the text field and its
  7:1 is guarded there as it is on the page ground. Bands are not slabs, so they do not seed it.
- **The simulations' solid grid** (`solid.wgsl`) is made with the local ground, so a band's edge is not solid. Snow
  falls over it, water runs over it and smoke passes over it. Content on a band is met as content elsewhere is.

### Not in this plan

- Images and gradients drawn as ground: a band with either stays content, as today.
- Rounded bands, borders and box-shadows of a band: such a band stays a card.
- A band's colour changing while it is marked.
- The brochure: it keeps one ground. Its pictures must not move.
- Following `z-index` between overlapping bands.

## Acceptance criteria

1. **`decideBand`, unit, table-driven:**
   - a dark section that fills a centred 1200 px column on a 2560 px root, and is a third of the view tall, is a band;
   - the same section 200 px tall, with ground above and below it, is not; touching a plain sibling that fills the
     column, it is;
   - two plain sections of different colours touching each other in the column are both bands;
   - a box that leaves 16 px of the column at its side does not fill the column, and is not one;
   - a box covering half the root's area is one, whatever else;
   - a left or right border, a radius, a `box-shadow`, a gradient, `fixed`, `sticky` and `absolute` each stop it, and
     a top or bottom border does not;
   - one 47 px tall is not;
   - a heading, a button, a field and an `hr` never are;
   - `data-fx-solid` wins, and `data-fx-ground` makes a narrow, short plain box one;
   - a background the same colour as the ground beneath is not one;
   - the fixtures' cards as they are (bordered, or `minimal.html`'s plain one with 16 px of ground above and below)
     are not bands, at 1280 and at 390 wide.
2. **`groundBeneath` and `classify` with it, unit:**
   - a white card on a grey band is a card;
   - a grey box on a grey band is not;
   - a card on no band is judged as today, for every existing fixture's facts.
3. **The ground-map rectangles, unit:** bands culled to the view, offset by the scroll, in document order, capped at
   `BANDS_MAX` (the nearest the top kept).
4. **`mode_at` held to `groundMode`:** the threshold read from `common.wgsl` equals `LIGHT_GROUND_LUMINANCE`, and the
   WGSL luminance has the same weights and curve as `relativeLuminance`.
5. **A new fixture, `fixtures/bands.html`:**
   - a white page;
   - a full-width dark hero with white text and a button;
   - a light grey section holding white cards;
   - a teal footer band;
   - variants: `?gradient` (the hero as a gradient), `?inset` (the hero at 80% width, a card), `?radius` (the hero
     rounded), `?swap` (a new band added 1 s in).
6. **Snow over the hero** (`fx-snow.js`, `bands.html`, after 10 s): more than 200 pixels differ from the plain page
   inside the hero's open ground, away from its text. Fails today.
7. **Nothing rests on a band's edge** (the core on `bands.html`'s shape in `host.spec.ts`, through the snow hook): after
   30 s, no resting flake in the strip 6 CSS px above the hero's lower edge or the footer band's upper edge, away from
   content. Fails today.
8. **The lit effects per region** (`light.spec.ts`, on `bands.html`), each of Smoke and fire, Water, Neon, Caustics:
   - the ground of the dark hero is lightened, and that of the white page darkened, each by at least 8 levels;
   - text on each region keeps 7:1 and each slab's edge keeps 3:1.
   - Fails today on the hero.
9. **The quiet effects per region:** Shadows casts under a card on the grey band, in the direction for a light ground;
   Paper's grain on the hero is at most 8 levels; Dappled shade gives sun on the hero and shade on the white.
10. **No hole:** with Caustics, the hero's open ground differs from the plain page (the effect is drawn over it). Fails
    today.
11. **Off and on:** every mark is gone, the stylesheet is out, every band's computed background is its own again, and
    the page is as the plain page (the existing "off puts the page back" check, on `bands.html`).
12. **Not masked:** with `fx-ripples.js`, `fx-rain.js` and `fx-stretch.js`, no band is cleared, and the page at rest is
    the plain page within the rest tolerance.
13. **The variants:**
    - `?gradient`: the hero is a card, the masked effects run on the rest of the page, and no `[fx]` refusal line is
      printed;
    - `?inset`: the hero is a card, as today;
    - `?radius`: the hero is a card, as today;
    - `?swap`: the new band is marked within two animation frames, and snow is drawn over it.
14. **The nested sheet** (`sheet.html?nested`): the grey margin is drawn grey while a masked effect runs (it was drawn
    white). The test that held the old behaviour is turned round.
15. **Nothing else moves:**
    - the brochure's look pictures, 0 pixels;
    - every existing fixture reads the same base ground and the same blocks, and the drop-in specs pass unchanged;
    - `sheet.html` as before, except criterion 14, and its teal `header` and `footer`, which are now bands (plain,
      filling the root, stacked against `main`) and are marked with `main`: found in part 2, three of
      `drop.spec.ts`'s marked-set expectations name them.

## Edge cases

- **No bands (the existing fixtures, most simple pages):** the texture is the base ground everywhere, and every effect
  draws as today. Held by criterion 15.
- **A band within a band:** the inner one is drawn after, as the page paints it.
- **A card that straddles a band's edge:** judged against the band that holds it in the DOM, not the one under its
  middle.
- **Text that straddles a band's edge,** or sits on the edge: each pixel is judged against the ground under it.
- **A band taller than the view, or above it:** culled to the view on each upload.
- **More than `BANDS_MAX` bands in view:** the nearest the top kept, the rest drawn as base ground. A page with that
  many is unlikely, so it is held only by the unit test.
- **A band's own border:** a band with a drawn border keeps it, since only the background is cleared. Its edge is not
  solid to the simulations; the border's pixels are content by colour.
- **A sticky or fixed full-width header:** not a band. It stays content, as today.
- **Grid and flex children:** a card in a row of three does not fill its parent's content box, so it is not a band. A
  child that spans every column of a grid does, and is judged as any other.
- **A resize** can move a box across `BAND_TALL`, or close a gap between siblings: it is judged again on the measure
  that follows the resize.
- **`data-fx-root`:** bands are found inside that root only.
- **Resize, zoom, ratio change:** bands are measured again with the blocks, and the texture is remade at the new size.
- **A page that changes:** bands found again on each measure. A removed band is unmarked, and a new one is marked.
- **Reduced motion, device loss, no script, no WebGPU:** as now. Marks are placed only while wrapped.
- **The brochure:** passes no bands. The texture is its one ground.
- **Light text on a dark band inside a light page:** the text keeps its colour. The halo is seeded from it against the
  band's ground, so the near-content cap applies.

## Decisions (Chris, 2026-12-01: all six as recommended; decision 1 revised the same day)

1. **A band by how it sits, not by its width** (revised 2026-12-01; first agreed as 90% of the root's width).
   - Part 1, built to the 90% rule, made `minimal.html`'s plain card a band, and `smoke/host.spec.ts`'s "a card added
     to the root is measured" failed. On a phone an ordinary card is over 90% wide, and on a wide screen a hero in a
     centred column is far under it. Chris: "pages on wide screen are constrained to a fixed width block in the
     centre, so neither full-width or 90% will work".
   - So a band is plain, fills its column, and is tall (`BAND_TALL`, a third of the view) or stacked against a
     sibling that fills the column, as "Bands" says. A box covering half the root's area is one too.
   - What it gets wrong is said under "Bands": a tall plain panel and a striped list are taken as ground.
2. **`data-fx-ground` as an override (recommended).** It costs one attribute check and a line in the readme, and
   answers the cases the width rule gets wrong. The alternative is the rule alone.
3. **Bands through a new `bands()` mount option (recommended)**, so the brochure and its measure are untouched. The
   alternative changes `measure` to return `{ blocks, bands }`, which moves `src/measure.ts` too.
4. **A view-sized texture (recommended)** over a list of rectangles in the uniform.
   - The texture is exact at every edge, has no small cap, and costs one lookup per read. Its costs: one more render
     pass per upload, and one more texture the size of the page texture (16 MB at 2560 by 1600).
   - A uniform list caps the bands at about 16 and loops over them on every read. `solid.wgsl` reads sixteen taps a
     cell, and the halo seeds every texel, so the loop is paid many times a frame.
   - A texture at a lower resolution than the canvas is not offered: a band's edge must be exact, or a line of "content"
     appears along every band's edge.
5. **A host's `--fx-<name>` sets both tint sets (recommended).** It is what an author who set one colour expects. The
   alternative is `--fx-<name>-light` and `--fx-<name>-dark`, which is more to read in the readme for a rare need.
6. **Words.** The readme's changes are drafted in `plans/ground-map-words.md` for Chris, as before: the ground is read
   per band, what makes a band, `data-fx-ground`, the nested-sheet line reversed, and the limits under "Not in this
   plan".

## Performance risk

- **One render pass per upload.** While scrolling every frame uploads, so the pass runs every frame: a clear and up to
  `BANDS_MAX` quads. The halo's jump flood is already per upload and much heavier. Measured by the frame gate on
  `bands.html` for Snow, Caustics and Dissolve.
- **Every read of the ground becomes a texture load.** `solid_mask` is called per texel in the halo seeds and sixteen
  times a cell in `solid.wgsl`. A `textureLoad` beside the page texture's own sample is cheap, but it is new. Held by
  the frame gate, for the brochure and for the drop-in files at 2560 by 1600.
- **The measure** reads nothing it does not read today: a band is judged from facts already gathered. A `WeakMap` of
  marked colours is added. The 4 ms script budget (`perf.spec.ts`) holds it.
- **Memory:** one `rgba8unorm` texture the canvas's size.
- **Download:** every drop-in file grows by the band rule, the pass and the shader, estimated under 1 kB gzip each,
  measured in the pass against each file's `drop` baseline plus 10%. The brochure's download carries the pass and
  shader too, against its budget of 66,655 gzip.

## Test plan

- **Unit:**
  - `test/fx-bands.test.ts` (new): criteria 1 and 2.
  - `test/ground-map.test.ts` (new): criterion 3.
  - `test/fx-ground-mode.test.ts`: criterion 4.
  - `test/wgsl-layout.test.ts`: the uniform with the four tints.
  - `test/fx-measure.test.ts`: the existing fixtures' facts, unchanged blocks.
- **Smoke:**
  - `smoke/drop.spec.ts`: criteria 5, 6, 10 to 14.
  - `smoke/host.spec.ts`: criterion 7.
  - `smoke/light.spec.ts`: criterion 8.
  - `smoke/quiet-effects.spec.ts` or `drop.spec.ts` on `bands.html`: criterion 9.
  - `smoke/look.spec.ts`: criterion 15's brochure half (no update run).
  - `smoke/frames.spec.ts`: the drop-in gate on `bands.html` for Snow, Caustics and Dissolve.
- **Seen failing first:** criteria 6, 7, 8, 10 and 14 fail on main today, which is the problem.
- **Mutation, by hand:**
  - `ground_at` returning `u.ground` (criteria 6, 8 and 10 fail);
  - bands not marked (criterion 10 fails);
  - `classify` given the base ground (criterion 2 fails);
  - the texture drawn without the scroll offset (criterion 7 fails below the first view);
  - bands not found again on a measure (criterion 13's `?swap` fails).
- **By hand, once:** a real page with a full-width hero, through Claude in Chrome with a userscript, as was done for
  tombola. It is not a gate.

## Parts

Decisions 1 to 6 were agreed by Chris on 2026-12-01, each as recommended; decision 1 was revised the same day, after
part 1's first build.

- [x] 1. **Bands in the measure:** (2026-12-01: 924 unit tests green, `host.spec.ts` 8 of 8 unchanged, `drop.spec.ts` and
  `light.spec.ts` 124 of 124.) `decideBand`, `groundBeneath`, `classify` with the local ground, the colours of
  marked bands, and the `bands()` option. Check: criteria 1, 2, and 15's existing fixtures, with
  `smoke/host.spec.ts` passing unchanged.
- [x] 2. **Marking bands** (2026-12-01: 8 new tests in `drop.spec.ts`, 5 seen failing first; host, drop and light 139 of
  140. The one left red is the nested sheet's header, drawn white until part 4 reads the ground map; it is held there.) with the carriers' mark, found again on each measure. Check: criteria 11, 12, 13 (`?swap`
  marked).
- [x] 3. **The ground texture and its pass,** (2026-12-01: 934 unit tests; `effects.spec.ts` 135 of 135; look 41 of 41, no
  picture moved; the texture read back on `minimal.html` holds the hero's colour and white, and fails with no bands.) bound at group 0 binding 3, the base ground everywhere until bands are
  drawn. Check: criterion 3, and criterion 15 (the brochure's pictures unchanged with the texture in place).
- [x] 4. **`common.wgsl`'s `ground_at`, `mode_at` and the four tints,** (2026-12-01: 939 unit tests; effects, more, quiet and
  settings 261 of 261; look 41 of 41 unmoved; host, drop and light green but for the size budget. Each drop file grew about
  7.3 kB raw and 2.3 kB gzip; Chris: rewrite the `drop` baseline, the commit giving each figure before and after.) then each effect's shader moved over to them.
  Check: criteria 4, 6, 7, 8, 9 and 10.
- [x] 5. **The variants and the nested sheet.** (2026-12-01: four drawing tests for criterion 13, each seen failing with the
  ground map off; criterion 14 needed the covering walk's carrier colours handed to the measure, so a grey wrapper is a
  band in its own grey. Host, drop and light 156 of 156.) Check: criteria 13 and 14.
- [x] 6. **Words:** `fx/README.md`, drafted in `plans/ground-map-words.md` for Chris. (2026-12-01: drafted and applied at
  Chris's word to finish; his to edit after.)
- [x] 7. **The pass:** (2026-12-01: `npm run check` green, 941 unit and 600 smoke tests, perf and look included. Chris had
  the `drop` and `download` baselines written again (each drop file about 2.3 kB gzip larger, 21,764 to 29,763; the
  brochure 60,595 to 67,044 gzip, with the longer brochure in it). Mutations caught: `ground_at` returning `u.ground`,
  bands not marked, `groundBeneath` ignoring its ancestors, the texture's bands left out. Not tried: the texture without
  the scroll offset, and a real page by hand. The longer brochure moved four look pictures (plain 320 and 1280, Garden and
  Shadows at 1280), each looked at, and five brochure tests were moved to the new layout.) `npm run check` green, the frame gate on `bands.html`, sizes measured against the baselines, the
  mutations caught, a real page tried by hand, and `CLAUDE.md` updated. Nothing committed until Chris asks.

## Not verified by this plan

- Pages other than the fixtures and the one tried by hand.
- Overlapping positioned bands, and `z-index` between them.
- GPU time of the new pass on its own: it is inside the frame gate's figures only.
- Other browsers and GPUs, as for everything here.
