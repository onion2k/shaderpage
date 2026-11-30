# The ground a host page shows: the words

Draft by Claude, 2026-11-30; Chris said they stand the same day, and they are applied. These are the readme's sentences that the fix changes or adds, each with
what it says now and what it would say. Change anything: `fx/README.md` is changed from this file as it stands when you
hand it back. Nothing here is a claim about the world beyond this site but the browser's rule on images from other
sites. That rule is seen here (tombola.co.uk, 2026-11-30, with the effect off and on) and is said as seen, not as a
quotation of a standard.

## Light pages and dark pages: the first sentence

Now:

> The script reads your page's background colour.

Draft:

> The script reads your page's background colour from what covers most of the page: `body`, or, where a wrapper such
> as `<main>` paints the page and covers more than half of it, that wrapper. While an effect that paints the background
> itself is on (all but Ripples, Rain and Scroll stretch), that wrapper's own background is taken away, and put back
> when the effect is off.

## Light pages and dark pages: a new paragraph, after "The background must be a plain colour…"

> If a coloured wrapper holds a paler one that covers most of the page (a grey margin round a white sheet), the
> effect draws the margin in the sheet's colour while it is on. Set `data-fx-root` to the sheet to keep the margin as
> it is.

## What changes on your page while the effect is on: a new line

> - **Images from other sites** are not drawn while the effect is on: the browser leaves them out of the canvas,
>   unless the other site allows it (CORS) and the image has a `crossorigin` attribute. The console says how many
>   there are. Images served from your own site are drawn as usual.
