# A link to an effect: `?effect=` and its settings in the address

State: landed on main at 4634085, 2026-11-30.

## Context

Chris wants to link straight to an effect with its settings, through the address's query (GET) parameters, so that
`/?effect=snow&wind=1.5&flakes=3000` opens the brochure with Snow chosen and those settings set. Today the brochure
always opens on Ripples at the defaults, and nothing is kept across a reload.

## Where it stands now (read from the code)

- `src/main.ts` reads `location.search` only for `?test` and `?test&break=`. It calls `mount(...)` without `first`,
  so the core starts at `DEFAULT_EFFECT` (`ripples`).
- `mount` already takes `first?: EffectId`, and the drop-in (`src/drop/entry.ts`) already does what this needs: it
  passes `first: id`, then calls `core.setSetting` for each value before `start()`.
- `src/drop/decide.ts` has `roundToStep` (clamp and round to the setting's step) and `parseAttributes` (unknown name or
  non-number: ignored with a line). `src/effects/settings.ts` has `SETTINGS`, `findSetting`, `defaultsFor`.
- `src/menu.ts` calls `choose` on a radio and `setSetting` on every `input` of a slider.
- Reduced motion: a moving effect does not start at load; a still one (Shadows, Paper) does (`startsOn`).
- Every setting name is one plain word (`wind`, `flakes`, `leaf`), so it can stand as a query name as it is.
- There are no numbers in the ask. The cost in bytes is a small pure module, measured at the pass.

## What

- **Reading, at load.** `?effect=<id>` picks the first effect. Every other query name that is a setting of that effect
  sets it, held to its range and step as the drop-in's attributes are (`roundToStep`). The links take the forms
  `/?effect=snow`, `/?effect=snow&wind=1.5`, and `/?effect=paper&grain=2#questions`.
  - An unknown effect, an unknown setting or a value that is not a number is ignored, with one `[fx] …` line in the
    console for each, as the drop-in does. The page opens as it would have without it.
  - A setting with no `effect=` is ignored, since it belongs to no effect.
  - `test`, `break` and the `#section` are left alone and still work beside it.
- **Writing, as the visitor goes (decision 1).** When the visitor picks an effect or lets go of a slider, the address
  is rewritten with `history.replaceState`, so the address bar is always a link to what is on screen.
  - Only settings that differ from the defaults are written, and nothing at all for Ripples at its defaults, so
    the plain address stays plain.
  - Other query names and the `#section` are kept. No history entry is added, so Back leaves the page as now.
- **Reduced motion.** A link is the same as a visitor's choice made at load, and the existing rule holds:
  - Under reduced motion, a link to a moving effect loads plain, with that effect chosen in the menu and its
    settings set. Pressing the control starts it.
  - A link to Shadows or Paper starts on.
- **Where the effect cannot run** (no WebGPU), the page is plain as now and the link is read for the menu only; it is
  hidden anyway. If the linked effect fails to build (`?test&break=`), the whole of Effects is unavailable, with its
  reason, and the page stays plain, as a drop-in file whose effect fails does: the core builds the first effect before
  any other. (Changed in the building: the plan said Ripples would be drawn; Chris, 2026-11-30: leave it unavailable.)
- **The words (part 4).** One sentence is added to the FAQ "Can I change how an effect looks?", saying that the address
  keeps the effect and its settings, so a page can be shared as it looks. Drafted in `plans/deep-link-words.md` for
  Chris.
- **Not in this:** the drop-in files (they take `data-*`), and an `effects=off` parameter.

## Acceptance criteria

1. `readLink(search)` (pure, unit-tested) returns the effect, the values and the lines:
   - `?effect=snow&wind=1.5` gives `snow` and `{ wind: 1.5 }`.
   - `wind=9` gives the maximum.
   - `wind=1.03` is rounded to the step.
   - `?effect=nope` gives no effect and one line.
   - `?effect=snow&colour=red` gives one line and no value.
   - `?wind=2` alone gives nothing.
   - A repeated name: the last one wins.
2. `writeLink(search, hash, effect, values)` (pure) keeps the other names and the hash, writes only non-default
   settings, writes nothing for Ripples at its defaults, and removes the old effect's settings when the effect changes.
   It round-trips: `readLink(writeLink(x))` equals `x` for every effect at its highest and lowest settings.
3. Opening `/?test&effect=snow&wind=1.5&flakes=3000`: `state().effect` is `snow`, and `state().settings.snow` has wind
   1.5 and flakes 3000. The menu's Snow radio is checked, and the slider reads `×1.5`.
4. Choosing Paper in the menu writes `?…effect=paper` with `test` kept. Moving Grain to ×2 and letting go adds `grain=2`.
   `history.length` is unchanged.
5. Reloading the written address opens Paper with Grain at ×2 (decision 1, which replaces the settings plan's
   "default after reload" for a page whose address carries them; a plain address still opens at the defaults).
6. Under reduced motion, `/?test&effect=snow` loads plain, and the menu shows Snow. `/?test&effect=shadows` loads on.
7. `/?test&effect=nope&wind=x` opens Ripples at the defaults, with one console line for each name ignored.
8. `/?effect=snow#questions` opens Snow, scrolled to the section, with the details still working.
9. With script off, an address with `?effect=` is the plain page, unchanged (0 pixels against the plain picture).

## Edge cases

- **No script:** the parameters are inert (criterion 9).
- **No WebGPU, no HTML-in-Canvas, no adapter:** the page is plain, as now, and the address is not written.
- **Device lost, set-up failing:** as now; the address is unchanged.
- **Reduced motion:** at load (criterion 6). If it changes while open, it follows the existing rule.
- **Ten quick presses or slider drags:** `replaceState` is called on choice and on a slider's `change` (letting go),
  not on every `input`, so a drag does not run into the browser's limit on address rewrites.
- **`#section` on load:** kept (criterion 8).
- **Resize, zoom, rotation, touch, printing, ripples, webs, simulation state:** not reachable. A setting set by the
  link that rebuilds a simulation (flakes, amount) is set before the first build, so it builds once.
- **The test API:** `?test` is kept beside it. `site.settings()` is the test's path, not a visitor's, so it does not
  write the address.

## Decisions (Chris's; the plan assumes my recommendation)

1. **The address follows the visitor (recommended),** so it is always a link to what is on screen, and a reload keeps
   the effect and its settings.
   - Cost: the settings plan's "default after reload" no longer holds where the address carries settings. It is the
     address that carries them, not storage, so "nothing is persisted" still stands.
   - The alternative is to read the address only at load and never write it. That keeps reload at the defaults, but a
     link then has to be written by hand, or needs a "Copy link" button. That is more UI and more words.
2. **Flat names (recommended):** `?effect=snow&wind=1.5`. The alternative is `snow.wind=1.5`, which is longer and
   gives nothing extra, since only one effect's settings are ever in a link.

## Performance risk

- None per frame: the address is read once and written on a choice or a letting-go.
- Download: one small pure module (estimated under 0.5 kB gzip) on the brochure's 63 kB, against a 66,655 budget.
  Measured in the pass, and the drop-in files are untouched (held by `drop-files`).

## Test plan

- **Unit (Vitest):** `test/link.test.ts` for criteria 1 and 2, table-driven, with every effect's settings at their ends
  for the round trip. `roundToStep` moves to `src/effects/settings.ts`, imported by `decide.ts`, with its tests kept.
- **Smoke:** `smoke/link.spec.ts` for criteria 3 to 8, stepped. Reduced motion is through `page.emulateMedia`. Console
  lines come from `page.on('console')`. `smoke/plain.spec.ts` gains criterion 9.
- **Changed:** `smoke/settings.spec.ts`'s "default after reload" is kept for a plain address, and joined by criterion 5.
- **Look:** no new picture (the menu and effects look as now). The existing pictures must not move.
- **Mutation, by hand:**
  - `writeLink` writing defaults (criterion 2 fails)
  - `pushState` in place of `replaceState` (criterion 4 fails)
  - the value not held to its range (criterion 1 fails)
  - `first` not passed (criterion 3 fails)

## Parts

- [x] 1. **`src/link.ts`, pure:** `readLink` and `writeLink`, with `roundToStep` moved to `settings.ts`. Check: criteria 1
  and 2, unit tests seen failing first.
- [x] 2. **Reading in `main.ts`:** pass `first`, set the values before `start()`, choose it in the menu, and print the
  lines. Check: criteria 3, 6, 7, 8 and 9.
- [x] 3. **Writing:** `main.ts` rewrites the address from `onState`'s effect and from the menu's letting-go (a
  `change` hook added to `createMenu`'s settings callbacks). Check: criteria 4 and 5.
- [x] 4. **Words:** (Chris: it stands, 2026-11-30; applied.) a draft in `plans/deep-link-words.md` (the FAQ sentence). Check: Chris returns it or says it stands;
  then it is applied.
- [x] 5. **The pass:** (2026-11-30: 858 unit tests; every smoke spec green but Dappled shade's brochure frame gate, which fails on `main` as well under load and is not this plan's; the four mutations caught; download 63,802 gzip.) `npm run check` green, the look pictures unmoved, the download measured, the mutation checks, and
  `CLAUDE.md` updated (Layout: `link.ts`; the test API's address; edge cases). Nothing committed until Chris asks.

## Not verified by this plan

- Browsers other than this Mac's Chrome, and their limits on `replaceState`.
- A link pasted into a chat app that rewrites or strips query strings.
