# Effect settings

State: parked, built and pushed on branch effect-settings, waiting on Chris to merge it into main.

## Context

Chris wants to tune each effect himself: things like the number of particles, the wind's strength and the ripple's
strength. Today every tuning number is a constant, mostly a WGSL `const`. The visitor's only choices are which effect,
and whether effects are on.

## Where it stands now (read from the code)

- **Uniforms.** 560 floats, in `uniforms.ts` and `struct U` in `common.wgsl`. Two floats (14–15) are padding, and
  there is no other room. The struct's layout is checked from the WGSL text by `test/wgsl-layout.ts` against the
  offsets in `uniforms.ts`.
- **Simulations.** Snow, smoke and water each have their own `Sim` struct, written once per step. Some of what a
  setting needs already goes through them:
  - snow's brush radius;
  - smoke's `fire` (`FIRE_POWER 0.85`, in `main.ts`);
  - water's gravity, stiffness and viscosity.
- **Changing these needs a rebuild:** snow's flake count (1,500 for a 1280×800 view, capped at 6,000) and water's
  pool (16,000, capped at 64,000). Both size GPU buffers, and changing them restarts the simulation. Resize already
  goes through the same path.
- **Copies held equal by tests.** Snow's wind is written twice, in `windAt` in `snow.ts` and in `snow-step.wgsl`, and
  a test holds the two equal. Ripple life is in `ripples.ts` and `ripples.wgsl`, also held equal. `MAX_WIND 340` is a
  test-held ceiling on the wind.
- **Contrast.** `tokens.test.ts` reads each effect's `LIGHT_NEAR_MAX` and `SLAB_NEAR_MAX` from its `.wgsl` file.
  These caps are applied after the light is added up, so a brighter setting is still capped beside text and at slab
  edges.
- **Rain's bend.** `MAX_SHIFT 6` is held at 6 or less, the limit the effects plan agreed.
- **Download.** The budget is 123,116 bytes raw and 40,727 gzipped; the build is now at about 123,071 raw. **There is
  no headroom**, so any interface code breaks the gate.
- **Nothing is persisted**: no storage, and no URL setting outside `?test`.
- **A stale line.** CLAUDE.md says the contrast test reads the ripple's strength from `ripples.wgsl`, but it does not.
  The `CLAUDE.md` update corrects that line.

## What

- **The settings for the chosen effect sit in the effect menu's panel, below the radios,** under a heading "Snow
  settings" (or whichever effect is chosen). There are three or four settings per effect.
- **Each setting is a native `<input type="range">`** with its label, and an `<output>` that shows the value in words
  a person reads ("1,500 flakes", "2.2 s", "×1.5"). Arrow keys, Page Up/Down, Home and End work as they do for any
  range input.
- **A "Reset" button** puts this effect's settings back to their defaults.
- **Moving a slider changes the picture as it moves.** The two counts are the exception: they are applied when the
  slider is let go, and that simulation starts again.
- **Defaults are today's values exactly,** so with no setting touched every look picture stays as it is, except the
  open-menu picture.
- **Settings are kept per effect for the visit,** across switching effect and turning effects off and on. They are
  not saved, so a reload starts at the defaults.
- **A setting changed while effects are off is kept,** and does not turn effects on.

| Effect | Settings (range, default in bold) |
|---|---|
| Ripples | Strength ×0–2 (**1**, `PUSH`); Speed ×0.5–2 (**1**, `SPEED`); Lasts 1–4 s (**2.2**, `LIFE`/`RIPPLE_LIFE`); Scroll bend ×0–2 (**1**, `LAG`, `FRINGE`) |
| Godrays | Brightness ×0.25–1.5 (**1**); Shadow 0–1 (**0.32**); Reach 320–1280 px (**640**) |
| Cobwebs | Threads 0.2–1 (**0.6**, `STRENGTH`); Spacing 8–24 px (**13**, `PITCH`); Grows back after 5–60 s (**20**) |
| Snow | Flakes 300–6,000 (**1,500** at 1280×800, scaled by area as now; *rebuild*); Size ×0.5–2 (**1**); Wind ×0–2 (**1**); Glints ×0–2 (**1**) |
| Smoke and fire | Fire 0–1.3 (**0.85**, `FIRE_POWER`); Smoke ×0–2 (**1**); Rise ×0.5–2 (**1**, `BUOYANCY`) |
| Water | Amount 1,500–64,000 (**16,000**, scaled by area as now; *rebuild*); Flow ×0.5–1.5 (**1**, gravity); Thickness 0–0.2 (**0.06**, viscosity) |
| Neon | Brightness ×0.25–1 (**1**); Glow width 50–200 px (**110**, `WIDE`); Flicker ×0–2 (**1**, stutter rate) |
| Caustics | Brightness ×0–1.5 (**1**); Scale 200–900 px (**460**, `TILE`); Speed ×0–2 (**1**) |
| Rain | Drops: fewer to more (**today's 0.6 cut**); Drop size ×0.5–1 (**1**); Bend 0–6 px (**6**, `MAX_SHIFT`) |

**How it is built:**
- **One pure module** holds the settings for every effect: `src/effects/settings.ts`. It says each setting's
  label, range, step, default, how it is shown, and whether it rebuilds. It also turns the values into the floats a
  shader is handed.
- **The draw shaders.** They read a new `params: array<vec4f, 2>`, added at the end of `struct U` in place of the
  constants it replaces. The contrast caps stay as `const`s and are applied last, as now.
- **The simulations.** Each takes its settings through its own `Sim` struct.
- **Snow's wind.** It becomes `windAt(x, y, t) × scale` in both places, still held equal, and the wind ceiling test
  becomes `MAX_WIND × the largest scale`.

## Acceptance criteria

1. **The settings show and work by keyboard.** With the menu open, the chosen effect's settings show under its name.
   - Each control is a labelled range input, at least 44 px tall.
   - Tab reaches each one, and the arrow keys change it.
   - The value in words updates.
   - Choosing another effect shows that effect's settings.
2. **Defaults change nothing.** With no setting touched, every look picture is pixel-identical (`threshold: 0`)
   except the open-menu picture at 320. `settings.ts` defaults equal the constants they replace; the test reads those
   constants from the `.ts` and `.wgsl` sources.
3. **Each setting moves the picture,** in a stepped run: setting it to its lowest and to its highest gives two
   pictures that differ. The exception is a setting whose effect is drawn only after a press (the three ripple
   settings), and those are tested after a press.
4. **The counts.** Changing Flakes or Amount and letting go makes `state().snow` / `state().water` report the new
   count, scaled by area and within the caps. A slider dragged without being let go does not rebuild.
5. **Settings are kept for the visit.** A setting changed on Snow, then Water chosen and Snow chosen again, still
   reads the same. The same holds across turning effects off and on. After a reload it is the default. Reset puts
   every setting of that effect back and the picture back to the default picture.
6. **Contrast at the extremes.** With every brightness-type setting at its highest, the effects plan's criterion 6
   still holds for each effect that holds it: text on the ground at 7:1 (all but Godrays), and slab edges at 3:1.
7. **The simulations' rules at the extremes.** With every setting of the effect at its highest, and then at its
   lowest:
   - water never inside a solid cell;
   - smoke density over the card 0;
   - snow resting on the first card's edge;
   - Rain's bend at most 6 CSS px.
8. **Frames at the highest counts.** The frame gate passes for Snow at its highest flake count, and for Water at its
   highest amount, at 2560×1600.
9. **Off and reduced motion are unchanged.** Changing a setting while effects are off draws no frame and does not
   turn them on. Reduced motion at load is unchanged.
10. **The interface is plain where it should be.** With script off, or effects unavailable, no settings show.
    Settings take no space outside the menu's panel, and at 320 wide and at 200% zoom the panel scrolls within the
    view.
11. **Uniforms.** The new `params` field is checked by the existing layout test for every effect's file, and each
    `Sim` struct is checked by its own test.

## Edge cases

- **No script, no WebGPU, no adapter, device lost:** no settings, as the menu already behaves.
- **A failed effect:** its settings are not shown.
- **Resize while a count is set:** the setting is kept, and the new size is scaled from it.
- **A drag through many values:** the uniforms are written each frame from the latest value. A count rebuilds once,
  on release.
- **A press during a rebuild:** the old simulation keeps drawing until the new one is ready, as `choose(id)` does.
- **Ten quick count changes** make at most one rebuild in flight, then one for the last value.
- **Touch:** range inputs work by touch natively. There is no touch test.
- **Focus:** it stays in the panel while settings change, and Escape returns it to the menu button.
- **Widths 320 and 390, and 200% zoom:** held by criterion 10.
- **Printing:** not reachable.

## Decisions (yours: my recommendation is what the parts assume)

1. **Which settings.** The table above has 30 settings: what you named, plus one or two of the most visible levers
   for each effect. Change any row, add or drop settings. Each extra setting costs one row in the panel and one smoke
   check.
2. **Not saved across a reload,** as now ("nothing is persisted"). The alternative is to keep settings in the address
   (`#snow.wind=1.5`) so a tuned look can be shared. That costs a parse and its tests, and it is the first state in
   the URL outside `?test`.
3. **Settings in the same panel as the effects, not a second button.** One place to look. At 320 the panel grows to
   about four more rows and scrolls, as it already does at 200% zoom.
4. **Brightness stays capped beside text.** A higher brightness brightens open ground, but the 7:1 and 3:1 caps still
   apply, so near text a higher setting may show no change. The alternative is to let a high setting break the caps
   and record it as not held, as Godrays already is. That is a visual call.
5. **Raise the download baseline.** The panel's code and 30 setting descriptions are about 2–4 kB gzipped by
   estimate, and the build is at its budget now. I'd measure it, then write a new baseline that says the before and
   after (still far under the 60 kB total).
6. **The highest counts are those the frame gate passes.** If 6,000 flakes or 64,000 water particles misses 25 ms at
   2560×1600, I lower that slider's highest value to the largest count that passes, rather than make the simulation
   cheaper. I would tell you the figure.
7. **Words.** One FAQ answer or a line under the menu saying the settings exist and are not saved, drafted for you to
   edit.

## Performance risk

- **Per frame:** a few more floats in one uniform write, so nothing measurable. The perf gate's script-time baseline
  holds it.
- **The count extremes are the real cost** (criterion 8, frame gate). Water at 64,000 is four times today's pool;
  Snow at 6,000 flakes is four times today's.
- **Download:** decision 5.
- **The full check** gains about 30 smoke checks, roughly +40 s on today's 3 min 19 s by estimate.

## Test plan

- **Unit (Vitest):**
  - `settings.test.ts`: every effect has its settings; each default is inside its range and on a step; the defaults
    equal the source constants; `paramsFor` packs into the struct's layout; values outside the range are clamped.
  - Snow's scaled `windAt` is still held equal to the WGSL.
  - Each `Sim` layout.
  - `uniforms.test.ts` includes `params`.
  - `tokens.test.ts` reads that each brightness setting's highest value times its constant is still capped, or
    reaches the cap only through the shader's cap.
- **Smoke (`smoke/settings.spec.ts`, `?test`):** criteria 1, 3 to 7, 9 and 10. The test API gains
  `site.settings(effect, { name: value })`, which works through the same function the slider calls, and
  `state().settings`.
- **Frames:** `frames.spec.ts` gains Snow and Water at their highest count (criterion 8).
- **Look:** all existing pictures unchanged (criterion 2). New pictures: the open menu with Snow's settings at 320
  and 1280. Every one looked at.
- **Mutation, by hand:**
  - a setting wired to the wrong slot;
  - the count applied on `input`;
  - Reset leaving one setting changed;
  - the cap removed with brightness at its highest;
  - settings lost across switching effect.
  Each must fail a test.

## Parts

- [x] 1. **The settings catalog.** `src/effects/settings.ts`, built from the table. Check: `settings.test.ts`, with
  defaults read from the sources.
- [x] 2. **Draw shaders read `params`.** `common.wgsl`, `uniforms.ts`, and each effect's `.wgsl` file; `main.ts`
  writes the drawn effect's params; ripple life is moved off its two constants. Check: the layout test, and every
  existing look picture still identical (criterion 2).
- [x] 3. **Simulation settings.** The snow, smoke and water `Sim` structs, snow's wind scale, and the count rebuild
  through the resize path. Check: the unit tests, and criteria 4 and 7.
- [x] 4. **The panel.** `menu.ts` builds the sliders and Reset from the catalog, `site.css` styles them, and
  `main.ts` keeps the values per effect. Test API. Check: criteria 1, 5, 9 and 10.
- [x] 5. **Extremes.** Contrast and frames at the highest settings, lowering a count's highest value if decision 6
  applies. Check: criteria 6 and 8.
- [x] 6. **Words,** drafted for Chris. Check: he returns them or says they stand.
- [x] 7. **The pass.**
  - `npm run check` green.
  - The new pictures written and looked at.
  - The download baseline rewritten, with its before and after.
  - The mutation checks done.
  - `CLAUDE.md` updated: layout, test API, gates, and the stale ripple-contrast line.
  - Committed on `effect-settings`; merge and push only when Chris asks.

## Not verified by this plan

- Every combination of settings. Only each setting at its ends, with the others at their defaults, and every setting
  of an effect at its highest or lowest together. Odd mixes (thin water at the strongest flow, say) are not tested.
- Other browsers, GPUs and machines. A phone at the highest counts will be slower than the gate shows.
- A screen reader's reading of the sliders inside the canvas.
