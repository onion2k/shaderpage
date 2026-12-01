# A longer brochure: the words

Claude drafted these on 2026-12-01 for Chris to edit. They were applied to `index.html` the same day so that the page
scrolls further and the scrolling effects are easier to see. Change anything you like; `index.html` is changed from this
file as it stands when you hand it back.

There are two new sections. Neither makes a claim about the world beyond this site. What they say of the effects is
read from this project's own code (`src/effects/catalog.ts`, `src/effects/settings.ts`) and from `fx/README.md`, which
Chris agreed. So no new source is cited. The header's section links are unchanged, and both sections are reached by
scrolling.

## After "How it works": Sixteen effects

**Sixteen effects**

Each one is chosen from the Effect menu at the top. Each draws over the same page, which stays where it was laid out.

- **Ripples.** Move the pointer or press, and the page ripples.
- **Godrays.** Light falls from the pointer, and the page's own shapes cast its shadows.
- **Cobwebs.** Webs hang in the corners of the boxes. Sweep through one and it tears, then grows back.
- **Snow.** Flakes drift down on the wind and settle on the tops of letters and boxes.
- **Smoke and fire.** Flames burn along the headings, and smoke rises round the boxes.
- **Water.** Water runs down the page and pools on the letters and boxes it meets.
- **Neon.** Lines of the page light up as neon tubes that flicker.
- **Caustics.** Light through moving water plays over the ground.
- **Rain on the glass.** Drops run down the window and bend what is behind them.
- **Dissolve.** A quick swipe blows the words apart into dust, and it flies home.
- **Ink bleed.** The pointer wets the paper, and the words bleed into it along the fibres.
- **Garden.** Leave the pointer still and moss grows, then sprouts and flowers.
- **Shadows.** Every box casts a soft shadow away from the light.
- **Paper.** The ground takes the grain and fibres of paper.
- **Dappled shade.** Light through leaves moves over the page.
- **Scroll stretch.** As the page scrolls, its middle lags behind its edges.

## After "Still a web page": On your own page

**On your own page**

Each effect is also one script file that can be added to any page. The page keeps its own look and its own words, and
the effect is laid over them.

Code: `<script src="fx-snow.js" defer></script>`

- The script adds no button of its own. Name your own button on the script tag, and it turns the effect on and off.
- Settings are attributes on the same tag, such as how much snow falls.
- A page whose background is made of bands of colour, such as a dark hero over a pale page, is drawn with each band as
  ground in its own colour, so the effect falls over them all.
- In a browser without HTML-in-Canvas and WebGPU, the script does nothing and the page is left as it was.
