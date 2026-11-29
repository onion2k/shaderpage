# Drop-in effects: one script file per effect

State: landed on main at 68346d6, 2026-11-29.

## Context

Chris wants each of the nine effects as a single compiled JS file that runs on load. Adding an effect to a page
should take no more than `<script src="fx-snow.js" defer></script>`. Decided in conversation (2026-11-28):

- **Audience:** anyone's page, not only Chris's. The defaults must be careful, and odd layouts are tested.
- **What is wrapped:** everything in `body` by default. `data-fx-root="#sel"` on the script tag wraps one element
  instead.
- **Off switch:** the page's own. The script adds no button. `data-fx-control="#id"` makes the page's button a toggle,
  and `window.fx` gives `on()` / `off()` / `toggle()` / `state()`.
- **Light pages:** the script reads the page's own ground. On a light ground, the lit effects shade it rather than
  brighten it.
- **One core:** the brochure is rebuilt on the same core the drop-in files use, so there is one code path.
- **Order:** this starts after the effect-settings plan has landed (it is at part 2 of 7). The drop-in's `data-*`
  settings read that plan's `SETTINGS`.

What ties the effects to this page today (read from the code):

- `main.ts` reads `#site`, `#effects` and `#effects-note`. Per-effect set-up is spread across `if (effect === …)`
  chains in `simulate` and `pack`, and is not in one table.
- `sources.ts` and `renderer.ts` (`KITS`) statically import all 16 WGSL files and all three GPU kits.
- `measure.ts` uses the brochure's selectors (`.card`, `#hello-form`, `main > section`, …).
- The ground is `--ground` (#0c2f3a), and the tints are `tokens.css` names. The `.in-canvas` / `#fx-page` rules live in
  `site.css`.
- Content is found by distance from the ground's colour (`solid_mask` in `common.wgsl`). The lit effects (Godrays,
  Caustics, Neon, Smoke, Water) add light to the ground. On a white page they would show almost nothing.

## Decisions (Chris, 2026-11-28)

- **The gradient check covers the whole chain** from the root up to `html`: a background image or gradient on any of
  them blocks the masked effects (part 2's `decideGround` already reads each layer).
- **`[data-fx-ignore]` leaves out the element and everything inside it.**
- **The wrap style becomes a constructed stylesheet** (`adoptedStyleSheets`), not an inline `<style>`, so that a strict
  CSP does not block it. This is part 4's work, not done in parts 2 or 3.
- **Godrays is capped near content on a light ground** (2026-11-28). There its shade is held to `LIGHT_NEAR_MAX` beside
  text, so text keeps 7:1 as the other lit effects do (`smoke/light.spec.ts`). On a dark ground it keeps the earlier
  exemption (its light is not dimmed beside text), so the brochure's pictures are unchanged.
- **With `data-fx-root`, the canvas stays full-window** (2026-11-28). Anything the visitor must click, the page's own
  effects control included, has to be inside the root. The readme says so.
- **Two host-page defects found in part 5 are fixed** (2026-11-28): `body`'s margin and padding are carried onto the
  default root, and a `position: fixed` element is held in view while the page is in the canvas (part 5a). The
  `body > x` selectors not matching stays a known limit.
- **The light set of default tints** (agreed 2026-11-28; the dark set is `tokens.css`'s):

  | Token | Colour |
  | --- | --- |
  | `light` | `#a35200` |
  | `web` | `#5b6b70` |
  | `neon-warm` | `#c2185b` |
  | `neon-cool` | `#00798c` |
  | `caustic` | `#00796b` |
  | `snow` | `#6b8fb3` |
  | `snow-glint` | `#2f5f8f` |
  | `flame` | `#c84a00` |
  | `smoke` | `#6e7b80` |
  | `water` | `#0f6f8a` |

## Parts

- [x] 1. **One core, one module per effect (no visible change)**

  - **The core.** Add `src/fx/mount.ts`: `mount({ root, effect, settings, measure, ground, tints, clock, onState })`. It
    returns `{ on, off, toggle, state, choose?, destroy }`. It holds what `main.ts` now does as core:
    - support check, wrap and unwrap, renderer, loop, frame decision;
    - ripples, scroll, pointer, resize, device loss;
    - reduced motion (reuses `src/effects/preference.ts`);
    - the `request(on)` and `choose(id)` loops, as they are now.
  - **One module per effect.** Add an `EffectModule` interface in `src/fx/module.ts`:
    `{ info, source(): string, kit?, setup(ctx) → { simulate?, params?, reset? } }`. There is one file per effect,
    `src/fx/effects/<id>.ts`, and each imports only its own WGSL and kit.
    - These modules replace `sources.ts`'s all-import, the `KITS` table in `renderer.ts`, and the `if` chains in
      `main.ts`'s `simulate` and `pack`.
    - `renderer.ts` takes the module or modules it is handed, and imports none itself.
  - **The brochure.** `main.ts` becomes the brochure only: the hello form, the `#effects` control and note, the menu, the
    settings panel and the test API. It builds a registry of all nine modules and calls `mount`. The brochure's
    `measure` (its selectors) and its token reading are passed in.
  - **Proof of no change:** `npm run check` is green, every look picture moves 0 pixels, and the perf baseline holds,
    download included. The effect-settings plan says the download had no headroom. If the split grows it past the
    budget, stop and show the figure to Chris; do not raise the budget.

- [x] 2. **Independent of the host page**

  - **Its own styles.** `wrap.ts` adds its own `<style>` (the `.in-canvas` rules, moved out of `site.css` and kept equal
    by building both from one string). Its ids and classes get a prefix that a host page will not use:
    `data-htmlgpu-fx` attributes, not `#fx`. The brochure moves to the same names, and its pictures still move 0 pixels.
  - **What is wrapped:**
    - **Default root:** a new container that `body`'s children are moved into, because `body` itself cannot go inside a
      canvas in `body`. Running `<script>`s are left where they are.
    - **`data-fx-root`:** wraps that element in place.
    - **Unwrapping** puts back each node in its old order, along with scroll and focus (the existing `wrap`/`unwrap`
      carry).
  - **Ground:** the computed `background-color` of the root, then its ancestors up to `html`. A transparent ground
    counts as white.
    - A background image or gradient on the root or `body` cannot be drawn as a flat ground. The masked effects (all but
      Ripples and Rain) then do not start, and one console line says why.
    - Ripples and Rain draw the page's own pixels, so they still run.
  - **Tints:** a page can set `--fx-<name>` custom properties on the root, which override the built-in default sets
    (part 3). Rain's tint is the root's computed `color`.
  - **Generic measuring:** `src/fx/measure-generic.ts`, which only reads:
    - **headings:** `h1`–`h6`;
    - **buttons and fields:** `button`, `input`, `select`, `textarea`, `a[role=button]`;
    - **rules:** `hr`, and any element with a visible top or bottom border wider than 60% of the root;
    - **cards:** any element whose own background differs from the ground, or that has a visible border, and is at
      least 48 by 48 CSS px;
    - **opt-in and opt-out:** `[data-fx-solid]` adds an element, and `[data-fx-ignore]` leaves one out.

    The kinds are the existing ones (`card`, `heading`, `button`, `field`, `rule`), with the existing caps. The
    brochure keeps its own `measure.ts`.
  - **Pages that change:** the existing ResizeObserver, plus a MutationObserver on the root (subtree, childList,
    attributes `class` and `style`). They measure again at most once an animation frame, and only while effects are on.

- [x] 3. **Light grounds**

  - **Ground mode uniform:** `ground_mode` (0 dark, 1 light), chosen from the ground's relative luminance (light above
    0.4). It takes a padding float in `struct U` if the settings plan left one free. If not, the struct grows by one
    `vec4f`, and `test/wgsl-layout.test.ts` and `uniforms.ts` change together.
  - **Light ground:** each lit shader shades rather than lights. In place of `min(ground + tint * k, 1)` it uses
    `max(ground - (1 - tint) * k, 0)`, so a warm light becomes a warm shade. The existing near-content and slab-edge
    caps bound the change in either direction.
    - In Neon, `ground * NIGHT` becomes no darkening on a light ground.
    - Cobwebs and Snow draw in their tint as now. Only the default tint changes.
    - The brochure is dark, so its pictures move 0 pixels.
  - **Default tints:** two sets, dark (today's `tokens.css` values, built in and held equal to `tokens.css` by a test)
    and light. Chris agrees the light set's colours before any picture is written. A unit test holds each default tint
    at least 3:1 against its set's ground (a graphic, not text). Ground mode picks the set.
  - **Content mask on a light page:** `solid_mask` already measures distance from the ground uniform, so it carries
    over. Its thresholds (`SOLID_FAR_LOW` 0.2, `SOLID_FAR_HIGH` 0.3) were set against the brochure's faint chart lines.
    The light fixture checks them; they are not retuned unless it fails.

- [x] 4. **The drop-in files**

  - **Entry:** `src/drop/entry.ts` has `start(module)`. Each of the nine entries is a three-line `src/drop/<id>.ts`.
  - **When it runs:** `document.currentScript` is read at once. Set-up starts on `DOMContentLoaded`, or straight away
    if the DOM has already loaded.
  - **Guard:** if `window.fx` already exists, a second drop-in script warns and does nothing.
  - **Off for the visitor:** with no HTML-in-Canvas, no WebGPU or no adapter, the page is left untouched (no canvas, no
    class) and one `console.info` line is written. With reduced motion on at load, the effect does not start. It
    follows the setting until the visitor uses the page's control, as `preference.ts` says now.
  - **Attributes:**
    - `data-fx-root` and `data-fx-control` (part 2 and below).
    - `data-<setting>` for each of the effect's `SETTINGS`, for example `data-flakes="3000"`. Values are clamped to
      `min`/`max` and rounded to `step`. An unknown name or a value that is not a number is ignored, with one warning.
  - **`data-fx-control`:** that element becomes a toggle. The script sets `aria-pressed` and removes its `hidden` only
    once effects can run, which is the brochure's pattern. The page writes the button's words.
  - **`window.fx`:** `{ effect, on(), off(), toggle(), state() }`. Every change of state dispatches an `fx:state`
    `CustomEvent` on `document`.
  - **No test API:** the files ship without `src/test-api.ts`, since no dynamic import is left in them.
  - **Build:**
    - `tools/build-drop.ts` calls Vite's `build()` once per effect. Vite's library mode cannot make an IIFE from
      several entries in one build.
    - Each build uses `format: 'iife'`, one entry, `wgslMinify()`, and writes `dist/fx/fx-<id>.js`.
    - `npm run build` runs it after the app build, and `npm run build:drop` runs it alone.
  - **Readme:** `fx/README.md` is copied into `dist/fx/`. It covers:
    - the script tag, the attributes and `window.fx`;
    - that a page which auto-runs an ambient effect needs to wire up an off switch (WCAG 2.2.2);
    - that contrast as drawn depends on the page;
    - which browsers run the effects (Chrome 157+, with WebGPU);
    - whatever part 5 finds breaks on the host page.

- [x] 5. **Fixture pages and the drop-in gates**

  - **Fixtures** in `fixtures/`, served by the dev server. They load the built files from `/dist/fx/`, so the spec runs
    after a build, as perf does.
    - `light.html`: white ground, black text, a fixed header, a sticky aside, an `hr`, two cards, a form, an image, a
      `<dialog>`, a script that listens to `window` scroll, and a long page with `#section` links.
    - `dark.html`: the same on a dark ground.
    - `root.html`: `data-fx-root` on a `main`.
    - `control.html`: `data-fx-control`.
    - `gradient.html`: a background gradient on `body`.
    - `two.html`: two drop-in scripts.
  - **Specs:** `smoke/drop.spec.ts` (`npm run drop`: build, then this spec) works each fixture in real time, waiting on
    `window.fx.state()` and conditions, never on a fixed time. `smoke/site.ts`'s `open` gains a `path` option. The
    drop-in frame gate joins `smoke/frames.spec.ts`: each effect on `light.html` at 2560 by 1600, held to the existing
    gate and its best-of-five.

  Acceptance criteria, each with a test seen failing first:

  1. **One classic script each.** Each of the nine files makes no other request: the network log on the fixture holds
     only the page and the file. Each is valid as a classic script, with no `import` or `export`.
  2. **Size.** Each file is under 30 kB gzipped, the plan's ceiling. The per-file baseline is written from the first
     build into `smoke/perf-baseline.json` under `drop`, and held at the baseline plus 10%, as the brochure's download
     is.
  3. **Runs from a script tag alone.** On `light.html` and `dark.html` every effect is wrapped and drawing, with set-up
     under 300 ms from `DOMContentLoaded` to the first frame.
  4. **Untouched when it cannot run.** With each of HTML-in-Canvas, WebGPU and the adapter removed in turn, and with
     reduced motion on at load, the DOM is the same before and after (serialised `body`), and there is one console line.
  5. **Root.** `data-fx-root` wraps only that element. Everything outside it is the same nodes, untouched.
  6. **The page's control.** `data-fx-control` toggles the effect, sets `aria-pressed`, and stays `hidden` where effects
     cannot run. `window.fx` and `fx:state` do what part 4 says. Ten quick presses leave one canvas.
  7. **Off puts the page back.** Five turns off and on leave the node order, scroll place and focus as they were, with
     one canvas and no listener behind (the brochure's existing check, used on the fixture).
  8. **Settings attributes.** A valid value moves the effect, for example `data-flakes` changes the flake count read
     from the GPU. An out-of-range value is clamped. An unknown name warns once.
  9. **Light ground.** On `light.html` each lit effect changes the ground by at least 8 levels somewhere in view. Text
     on the ground keeps at least 7:1 as drawn within 5 CSS px of content, the effects plan's criterion 6, measured
     over the view. `dark.html` holds the same as the brochure does now.
  10. **Gradient ground.** On `gradient.html` masked effects do not start, and they log why. Ripples and Rain run.
  11. **Two scripts.** On `two.html` the second script does nothing and warns.
  12. **Host-page behaviour, recorded.** For the fixed header, the sticky aside, the `window` scroll listener, the
      `<dialog>` and a `#section` link, the spec holds what actually happens with the effect on. The readme's "what
      breaks" list is written from those results, not guessed. Scroll listeners on `window` are expected to stop firing,
      because scroll moves into the container. The spec confirms it.
  13. **The brochure is unchanged.** Parts 1 to 3 move every existing look picture by 0 pixels, and the perf and frame
      gates hold.

- [x] 5a. **Host-page fixes**

  - **`body`'s box.** The default root is given `body`'s computed margin, padding, border, `box-sizing` and `min-height`
    (`BODY_BOX`, `carryBodyBox` in `wrap.ts`), read at wrap time and again on resize, since a media query can change
    them. Unwrapping removes the root, so it restores everything. Known limit, unchanged: `body > x` selectors do not match.
  - **Fixed elements: counter-scroll, not lift-out.** Each element whose computed `position` is `fixed` stays where it is
    in the DOM, so it is still drawn by the shader and keeps its selectors, focus order and DOM position. On the
    container's scroll, the CSS `translate` cancels the scroll (`src/canvas/pins.ts`). Lifting out would break ancestor
    selectors and focus order, and was not needed: it works inside the drawable canvas.
    - `translate`, not `transform`, so the page's own transform is kept; a `translate` the page gave the element is
      composed with (read once when pinned).
    - It is held by one rule for each element in a constructed stylesheet changed in the scroll event, so it lands in the
      same frame and does not write the element's `style` (which the core watches). The sheet exists only once an element is
      pinned, so the brochure pays nothing.
    - Found at wrap time, and again when the MutationObserver sees a change (the element whose class or style changed, and
      added nodes). Inside an ancestor with its own containing block (transform, filter, contain, and the like), or inside
      another pinned element, it is left alone.
    - Limits: a class change on an ancestor that makes a descendant fixed is not seen until the descendant itself changes;
      a `translate` the page changes on a pinned element is overridden until unwrap.
  - **Tests** (`smoke/drop.spec.ts`, criterion 12): the header stays at 0 at several places and in every frame of a wheel
    scroll; `body`'s box is where the plain page puts it, including after a media query changes it; a fixed element inside
    `data-fx-root` on `root.html` stays at 100; `test/pins.test.ts` for the pure parts.

- [x] 6. **Words and CLAUDE.md**

  - **Readme words** go in `plans/drop-in-words.md` before `fx/README.md` is written.
  - **CLAUDE.md:** gets `src/fx/`, `src/drop/`, `fixtures/`, `npm run drop`, the drop-in gates, and new "What is not
    held" lines. Those lines cover:
    - what breaks on a host page (from criterion 12);
    - that contrast as drawn is the host page's;
    - that the light set is checked only on the fixtures.

## Critical files

- **Split:** `src/main.ts`, `src/canvas/renderer.ts`, `src/effects/sources.ts`, `src/canvas/wrap.ts`,
  `src/styles/site.css`.
- **New:** `src/fx/mount.ts`, `src/fx/module.ts`, `src/fx/effects/*.ts`, `src/fx/measure-generic.ts`,
  `src/drop/*.ts`, `tools/build-drop.ts`, `fixtures/*.html`, `smoke/drop.spec.ts`.
- **Light ground:** `common.wgsl` (struct), `godrays.wgsl`, `caustics.wgsl`, `neon.wgsl`, `smoke.wgsl`, `water.wgsl`,
  `uniforms.ts`, `tints.ts`, `test/wgsl-layout.test.ts`, `test/tokens.test.ts`.
- **Reused as they are:** `preference.ts`, `frame.ts`, `boxes.ts` (caps), `colour.ts` (`parseColour`), `settings.ts`
  (`SETTINGS`), `tools/wgsl-minify.ts`, `test/contrast.ts`, and `smoke/site.ts` (`diff`, `expectRest`).

## Verification

- Part by part:
  - Parts 1 and 2: `npm run check` with 0 pixels moved and the perf baseline held.
  - Part 3: the same, plus the light-ground unit tests.
  - Parts 4 and 5: `npm run build && npm run drop`, plus the drop-in frame gate.
- At the end: `npm run check` (which then includes `drop`) is green. Each fixture is looked at with each effect, and
  each new picture is looked at.
- By hand, once: copy `dist/fx/fx-snow.js` into a page outside the project (a scratch HTML file opened from disk in
  Chrome) to see that a script tag alone is enough.
