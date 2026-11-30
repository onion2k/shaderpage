# Scroll stretch: the scroll's bend taken out of Ripples into an effect of its own

State: landed on main at 728c0f9, 2026-11-30.

## Context

Ripples does two things today:

- **The ripple:** shockwaves from the pointer.
- **The scroll's bend:** while the page scrolls, the middle of the view lags its edges (the stretch), and the red and
  blue part along the scroll (the colour split, the chromatic effect).

Chris wants Ripples to be only the ripple, and the stretch and the colour split to be a sixteenth effect, chosen in the
menu like any other.

## Where it stands now (read from the code)

- **`src/effects/ripples.wgsl`:** after the ripples' `shift`, the shader adds `lag = u.scroll * LAG * w * res.y *
  sin(π·uv.y)` (`LAG` 0.04) and splits red and blue by `fringe = u.scroll * FRINGE * w * scale` (`FRINGE` 8 CSS px),
  where `w` is the Scroll bend setting (`ripples.bend`, ×0 to ×2, slot 3).
- **The scroll amount** (`u.scroll`, `src/effects/scroll.ts`) is the core's, made for every effect, so the new
  effect needs nothing new in the core.
- **What leans on Ripples' bend:**
  - `smoke/canvas.spec.ts` criterion 6: scrolling changes the picture, then settles.
  - `smoke/live.spec.ts`: "a wheel scroll distorts…".
  - The look pictures `scroll-1280` and `scroll-390` (`midScroll` in `smoke/look-scenes.ts`).
  - `smoke/settings.spec.ts`: `ripples: { bend: scrolled }`.
  - `test/settings.test.ts`: the label and the slot regex for `ripples.bend`.
  - `fx/README.md`: `data-bend` on `fx-ripples.js`.
  - The perf scenes: they scroll with Ripples, but time script work, which the shader does not change.
- **The menu's two columns** are `repeat(8, auto)` rows, so a sixteenth effect fills them exactly: 8 and 8.
- **Size:** each drop-in file carries every effect's settings table, so all sixteen grow by one table (about 0.1 kB).
  The new file is about Ripples' size (gzip about 18.4 kB). The brochure gains one short shader (about 0.4 kB gzip) on
  about 63.8 kB, against a budget of 66,655.

## What

- **A new effect, Scroll stretch** (`stretch`), after Dappled shade.

  | ambient | masked | brightens | still |
  | --- | --- | --- | --- |
  | no | no | no | no |

  - It draws the whole page, as Ripples does, so it runs over a gradient or an image.
  - At rest it draws nothing.
  - It moves with the scroll, so it is off under reduced motion.
- **Its shader** (`src/effects/stretch.wgsl`) is the scroll half of `ripples.wgsl`, unchanged: the same `LAG`, `FRINGE`
  and sums. At its usual settings it draws exactly what Ripples draws mid-scroll today.
- **Its settings (decision 2):**
  - **Stretch:** ×0 to ×2, usual ×1. It scales `LAG`.
  - **Colour split:** ×0 to ×2, usual ×1. It scales `FRINGE`.
  - With both at ×0 it draws the plain page.
- **Ripples** loses the bend: its shader keeps the rings, samples once with no colour split, and its Scroll bend
  setting goes.
  - Scrolling with Ripples draws the page moved and nothing else.
  - Its other three settings and their slots stay.
- **The drop-in:**
  - A new `fx-stretch.js`.
  - `data-bend` on `fx-ripples.js` becomes an unknown name, ignored with its `[fx]` warning, as any unknown setting is.
  - A deep link with `?effect=ripples&bend=…` gets its console line the same way.
- **The words (part 4)** are drafted in `plans/scroll-stretch-words.md` for Chris:
  - The lede's "Move the pointer, press anywhere, or scroll, and the page ripples", which is no longer true of scroll.
  - The menu's label and the settings' notes.
  - The readme's file list and settings rows.
  - The project `README.md`'s tables and a link for the new effect.

## Acceptance criteria

1. The menu lists sixteen effects. Scroll stretch is last. It compiles, switches in place, and fills the eighth row of
   the second column at 1280.
2. **Ripples no longer bends:**
   - With Ripples, criterion 6's scroll recipe gives a frame identical to the plain page at the same scroll place, with
     no ripple alive. It stays inside the rest tolerance, as the page in the canvas always is.
   - A press still ripples.
3. **Scroll stretch bends:**
   - The same recipe changes the picture: the middle lags and the colours part.
   - 1 s after the last scroll, the picture is identical to rest.
   - At rest it draws nothing: frames are unchanged over 5 stepped s.
4. **It is the old bend:** the look pictures `scroll-1280` and `scroll-390`, drawn with Scroll stretch in place of Ripples,
   differ from the old ones by at most 1 level of 255 (222 and 84 pixels: the compiler rounds the sampling position
   differently once the rings' sum is gone). A 1% change to `LAG` moves 76,796 pixels. (Changed in the building: the plan
   said 0 pixels. The builder held that by keeping a dead rings' loop in `stretch.wgsl`; Claude took it out, and the two
   pictures were written again with the lede's new words in any case.)
5. **Its settings work on their own:**
   - Colour split at ×0 gives no red and blue parting: every pixel's red, green and blue come from the same place.
   - Stretch at ×0 gives no lag: the frame is the plain page plus the split alone.
   - Both at ×0 give the plain page at the same scroll place.
6. **Ripples' settings:** Strength, Speed and Lasts, the same as before. `data-bend` on `fx-ripples.js` is warned of
   and ignored.
7. Under reduced motion, Scroll stretch is off at load, by link and in the drop-in.
8. **The drop-in:** `fx-stretch.js` passes the drop-in specs: one classic script, no other effect's shaders, no test
   API, under 30,000 gzip bytes, and in the `drop` baseline. It works over the gradient fixture.
9. **Gates:** the frame gate for all sixteen, brochure and drop-in. The perf baseline holds. The download is within
   its budget.

## Edge cases

- **No script, no WebGPU, device lost, `?test&break=stretch`:** as for every effect.
- **A gradient ground:** it runs, as Ripples does.
- **Ten quick presses:** as for every effect.
- **A scroll while switching:** handled as for any effect.
- **A deep link with the old `bend`:** warned of and ignored.
- **A host page using `data-bend` on `fx-ripples.js`:** loses the bend, with a console line. The readme says so.
- **Touch scrolling:** as the wheel, not tested, as now.
- **Pointer, webs, simulations, the halo:** not reachable.

## Decisions (Chris's; the plan assumes my recommendation)

1. **Name: "Scroll stretch", id `stretch` (recommended).** "Stretch" alone does not say when it happens, and "Chromatic"
   names only half of it.
2. **Two settings, Stretch and Colour split (recommended),** each its own slot, so either can be had alone. The
   alternative is one Bend setting, as Ripples has now, which is fewer controls but cannot give the split without the
   stretch.
3. **Ripples stays the brochure's first effect (recommended).** The brochure then no longer bends on scroll by default,
   which is the point of the change. The alternative is to make Scroll stretch the default, which does not seem to be
   the ask.

## Performance risk

- **Ripples gets cheaper:** two texture reads fewer per pixel.
- **Scroll stretch** is three reads per pixel, while scrolling only, the same as Ripples is now.
- **Bytes:** as above. Measured in the pass. The new drop-in key is written by hand, so that the others' budgets are not
  raised.

## Test plan

- **Unit:**
  - `catalog` (sixteen, the order and the facts)
  - `settings` (the labels and the slots: `stretch.stretch` scales `LAG`, `stretch.split` scales `FRINGE`; Ripples has
    no slot 3)
  - `fx-isolation` (sixteen modules)
  - `drop-checks` OWN
  - `wgsl-layout`
  - `wgsl-minify` (the new shader)
- **Smoke:**
  - `canvas.spec` criterion 6 is changed so that Ripples is criterion 2 here, and criterion 3 runs with Scroll stretch.
  - `live.spec`'s wheel test chooses Scroll stretch.
  - A new `smoke/stretch.spec.ts` for criteria 2, 3, 5, 6 and 7.
  - `settings.spec` scenes (`stretch: { stretch: scrolled, split: scrolled }`; Ripples loses `bend`).
  - `drop.spec`: reduced motion and the gradient.
  - `effects.spec`: switching in place.
- **Look:**
  - `scroll-1280` and `scroll-390` choose Scroll stretch, and must not move.
  - A Ripples mid-scroll picture is not added; criterion 2 holds it by diff.
  - The menu pictures (`menu-open-320`, `menu-snow-settings-*`) move for the sixteenth radio. They are written again
    and looked at.
- **Mutation, by hand:**
  - the colour split left in Ripples (criterion 2 fails)
  - the Colour split setting not read (criterion 5 fails)
  - `LAG` changed by 1% in `stretch.wgsl` (criterion 4 fails)

## Parts

- [x] 1. **The effect:** `catalog.ts`, `settings.ts`, `stretch.wgsl`, `src/fx/effects/stretch.ts`, `src/drop/stretch.ts`,
  registered in `main.ts` and `fixtures/minimal.html`. Check: the unit tests, criteria 1, 3, 4 and 5.
- [x] 2. **Ripples without the bend:** `ripples.wgsl` and its settings. The specs that leaned on it move to Scroll stretch.
  Check: criteria 2 and 6.
- [x] 3. **Drop-in and reduced motion:** `fx-stretch.js`, its `drop` key, and `drop.spec`. Check: criteria 7 and 8.
- [x] 4. **Words:** (Chris: they stand, 2026-11-30; applied.) a draft in `plans/scroll-stretch-words.md`. Check: Chris returns it or says it stands, then it is
  applied.
- [x] 5. **The pass:** (2026-11-30: 867 unit tests, 565 smoke tests; the look pictures written again for the lede and the sixteenth radio and each looked at; the snow and water tests in `effects.spec.ts` now scroll to the first card as measured (`toFirstCard`) and not to a fixed 700, and the round-flake test picks five flakes, since the longer lede moved the card 31 px; download 64,362 gzip.) `npm run check` green, the menu pictures written again and looked at, the mutation checks, and
  `CLAUDE.md` updated. Nothing committed until Chris asks.

## Not verified by this plan

- Host pages that set `data-bend` on `fx-ripples.js` today: they lose the bend. Only the readme and the console line
  tell their authors.
- Touch scrolling, as before.
