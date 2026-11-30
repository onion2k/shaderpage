# The ground a host page shows: read from what covers the page, not only from the root's ancestors

State: landed on main at 466febd, 2026-11-30.

## Context

Chris put `fx-snow.js` on tombola.co.uk with a userscript (2026-11-30). The snow looked as if it were behind the
page. Read through Claude in Chrome, the cause was:

- **The colour the script read.** `readGround` (`src/fx/ground.ts`) takes the ground from the root (`body`'s wrapper)
  and its ancestors. That is tombola's teal `body`, `rgb(0, 162, 149)`.
- **What the page actually shows.** Nearly the whole page sits on `<main>`, which paints itself white. In the masked
  path, a pixel is content when it is opaque and far from the ground (`solid_mask`, `common.wgsl`).
- **The result.** All of `main` counted as one slab. `over(c, base)` then drew the page's opaque white over every
  flake, so snow showed only where the teal did.

The same will happen on any page whose visible ground is painted by a wrapper (`main`, `#app`, `.page`), not by
`body`. That is common.

The fix: the ground is the colour of the element that covers most of the page. While a masked effect runs, that
element's own background is taken away, as the container's already is, so the effect can draw the ground itself.

## Where it stands now (read from the code)

- `readGround(root)` → `decideGround(layers)`. This is a pure function: the root's and its ancestors' computed
  backgrounds, laid over white. Any background image blocks the masked effects. It is read once, before wrapping
  (`mount.ts` `enable`).
- The masked path (`wrap-style.ts`) takes the container's ground away with `html[data-htmlgpu-fx="masked"]
  [data-htmlgpu-fx="page"]`. Where nothing is painted, the texture's alpha is 0, and the shader lays its own ground
  there.
- `measure-generic.ts` `classify` judges a card by its background against the ground, so with the right ground `main`
  is no longer a slab.
- The fixtures paint the ground on `body`, not on a descendant, so they would read the same under the new rule. The
  brochure has its own reader (tokens) and is not touched.
- On tombola, `main`'s box is 6,791 CSS px tall at 1720 wide. The header and footer are the rest.

## What

- **The covering element.** Walk down from the root. At each level, take the one child whose box covers at least half
  of the root's area (there can be no more than one), and go on into it. Stop when no child does.
  - On the way, each element with an opaque `background-color` replaces the ground colour.
  - An element with a background image or gradient blocks the masked effects, as an ancestor's does now.
  - A translucent background is laid over the colour so far, as `decideGround` does.
  - Elements whose computed `position` is `fixed` are passed over.
- **The ground** is the colour after the deepest such element. The elements on the chain that painted a colour are the
  **ground carriers**.
- **While a masked effect runs**, each carrier is marked with `data-htmlgpu-fx="ground"`, and the constructed sheet
  sets `html[data-htmlgpu-fx="masked"] [data-htmlgpu-fx="ground"] { background-color: transparent !important }`.
  - The mark comes off on unwrap.
  - The plain page and an effect that is not masked (Ripples, Rain, Scroll stretch) draw it as the page does.
- **Pure and impure, split as now:**
  - `decideGround` takes the chain: `{ backgroundColor, backgroundImage, coversHalf }` for each level from `html`
    down, and returns `{ colour, blocked, carriers }`, where `carriers` are the indices.
  - `readGround(root)` reads the boxes and computed styles, and stays the only DOM reader.
  - The ancestors are read as now. The new walk adds the descendants.
- **A page that changes:**
  - On the measure the mutation observer already runs, carriers are found again. A new element that carries the same
    colour (a single-page app that replaces `main`) is marked, and one that has gone is unmarked.
  - The colour itself is not changed mid-session. A page whose ground changes colour keeps the first reading until
    effects are turned off and on, and the readme says so.
- **Images from other sites (decision 2).** When a masked or non-masked effect starts, one `[fx]` console line counts
  the `<img>` elements in the root that cannot be drawn inside the canvas, and says why:
  - those whose `currentSrc` is on another origin and that have no `crossorigin` attribute;
  - wording, for example: `[fx] 23 images come from another site and are not drawn while the effect is on (the
    browser leaves them out of the canvas).`
  - Nothing is changed in the page. The readme says so too, with tombola's case as the pattern.

## Acceptance criteria

1. **`decideGround`, unit:**
   - A chain where only `html` and `body` paint gives the same colour as today, for every existing fixture's chain.
   - A white `main` covering more than half under a teal `body` gives white, with `main` as the carrier.
   - A child covering under half is not followed.
   - A translucent carrier is laid over the colour beneath.
   - A gradient on a covering child blocks.
   - A fixed child is passed over.
2. **A new fixture, `fixtures/sheet.html`**, built after tombola, with no copying of the site:
   - a teal `body` and a white `<main>` holding about 85% of the page;
   - a teal header and footer outside `main`;
   - cards and text inside `main`.

   With `fx-snow.js`:
   - after 10 s, flakes are drawn over `main`'s open white: more than 200 pixels differ from the plain page within the
     view's open white;
   - text inside `main` keeps 7:1.
   - It fails today: no flake over the white.
3. **The lit effects** (`light.spec.ts`) on `sheet.html`: the ground is changed by at least 8 levels, text keeps 7:1 and
   a slab's edge keeps 3:1, as on `light.html`.
4. **Off and on:**
   - Turning the effect off removes every `data-htmlgpu-fx` mark and the stylesheet.
   - `main`'s computed background is white again, and the page is as the plain page: the existing "off puts the page
     back" check, on `sheet.html`.
5. **Not masked:** with `fx-ripples.js` on `sheet.html`, `main` keeps its background (it is not marked, or is marked but
   left alone), and the page at rest is the plain page within the rest tolerance.
6. **A page that changes:** `sheet.html?swap` replaces `main` with a new white `main` 1 s in. Within two animation
   frames, the new one is marked, and flakes are drawn over it again.
7. **The fixtures as they are:** `light.html`, `dark.html`, `root.html`, `control.html`, `gradient.html` and `two.html`
   read the same ground as before, and the drop-in specs pass unchanged.
8. **Images:** on `sheet.html` with two `<img>` from another origin (the fixture serves one from `127.0.0.1` and one
   from `localhost`, so the two are cross-origin to each other), the console has one `[fx]` line counting them.
   `light.html` has no such line.

## Edge cases

- **No covering child (the fixtures):** as today.
- **A covering child with a gradient:** masked effects are refused, with the existing line.
- **A covering child that is transparent:** passed through, and the walk goes on into it.
- **Two nested carriers of different colours** (a grey wrapper holding a white sheet that covers more than half): the
  deepest wins, and both are cleared. Where the grey shows around the white, it is drawn as the new ground (white):
  - this is a change from the plain page in that margin;
  - it is said in the readme and in "What is not held";
  - it is tested on a nested variant of the fixture, to show it happens and stays inside the margin.
- **`data-fx-root`:** the walk starts at that root, as the ancestors do now.
- **A page whose covering element is fixed** (a full-screen app shell): passed over, so the ground is as today.
- **Resize:** the carriers are found again on the measure that follows.
- **Unwrap with a carrier the page has removed:** removing a mark from a detached node is harmless.
- **Reduced motion, device loss:** as now. A mark is placed only while wrapped.
- **No script, no WebGPU:** nothing is marked.
- **Not reachable:** the brochure (its own reader).

## Decisions (Chris's; the plan assumes my recommendation)

1. **Half the root's area (recommended)** as the share that makes an element the ground. On tombola `main` is about
   85%.
   - A higher share, such as 80%, misses pages with tall footers.
   - A lower share, such as 30%, picks up a big hero band and calls it the ground.
2. **The console line for images from other sites (recommended).** It is a few lines of code and saves a page's author
   from the question Chris had to ask. The alternative is to leave it to the readme alone.
3. **No new attribute.** The alternative is `data-fx-ground="main"`, so that an author can name the element. Not
   recommended for now: the automatic rule covers the case, and `data-fx-root` is already there as a way out.

## Performance risk

- **The walk** reads one `getBoundingClientRect` and one `getComputedStyle` per level, a handful of levels, once at
  start and once per measure. That is far under the 5,000-element measure that is already there.
- **The drop-in files** grow by the walk and the console line, about 0.3 kB gzip each. That is within their +10%,
  measured in the pass. The brochure does not load `ground.ts`'s new walk if `main.ts` does not use it; it is checked in
  the download figure.
- **No GPU work** is added. The frame gate is run for the drop-in files on `sheet.html` for Snow and Caustics.

## Test plan

- **Unit:** `test/fx-ground.test.ts` for criterion 1, table-driven, with every existing fixture's chain written out.
- **Smoke:**
  - `smoke/drop.spec.ts` for criteria 2, 4, 5, 6 and 8 on `sheet.html`.
  - `smoke/light.spec.ts` for criterion 3.
  - `smoke/host.spec.ts`: the core with `sheet.html`'s shape, for the nested case.
- **Seen failing first:** criteria 2, 3 and 6 fail on main today, which is the bug.
- **Mutation, by hand:**
  - the walk stopped at the root (criterion 2 fails)
  - the mark's rule left out of the sheet (criterion 2 fails)
  - the mark not taken off on unwrap (criterion 4 fails)
  - carriers not found again on a measure (criterion 6 fails)
- **Look:** no new picture. The drop-in has none, and the brochure is untouched.
- **By hand, once:** tombola with the userscript, through Claude in Chrome, seen with snow over the white. It is not a
  gate, since the site changes.

## Parts

- [x] 1. **`decideGround` with the chain and carriers,** and `readGround`'s walk. Check: criterion 1.
- [x] 2. **The mark and its rule** (`wrap.ts`, `wrap-style.ts`), placed on wrap, refound on measure, removed on unwrap.
  Check: criteria 2, 4, 5, 6 and 7.
- [x] 3. **The lit effects on `sheet.html`.** Check: criterion 3.
- [x] 4. **The images line** (`decide.ts`, `entry.ts`). Check: criterion 8.
- [x] 5. **Words:** (Chris: they stand, 2026-11-30; applied.) `fx/README.md` (the ground is read from what covers the page; the nested-margin case; images from
  other sites), drafted in `plans/covering-ground-words.md` for Chris.
- [x] 6. **The pass:** (2026-11-30: 886 unit and 576 smoke tests green; all sixteen drop files inside their budgets; download 64,651 gzip; the four mutations caught; tombola tried in headless Chrome with the built `fx-snow.js`: `main` marked, snow over the white, 22 images counted.) `npm run check` green, sizes measured, the mutation checks, tombola tried by hand, and
  `CLAUDE.md` updated. Nothing committed until Chris asks.

## Not verified by this plan

- Sites other than the fixture and one manual look at tombola.
- A page whose ground changes colour while the effect runs: it keeps the first reading.
- Images: the line counts what is certainly left out (another origin, no `crossorigin`). An image with `crossorigin`
  whose server refuses CORS fails to load at all, and is not counted.
