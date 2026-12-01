# The ground map: the words

Claude drafted these on 2026-12-01 and applied them the same day, at Chris's word to finish and merge the plan. They are
for Chris to edit afterwards. Below are the readme's sentences that the ground map changes or adds, each with what it
said and what it says now. Nothing here is a claim about the world beyond this site; every figure was read from the code.

## Light pages and dark pages: a new paragraph, after the first

> **Bands of colour.** A page is often built from blocks of colour: a dark hero, a grey section, a coloured footer. The
> script takes each of these as ground in its own colour, so an effect falls over them all and lights each the way its
> own colour needs: a dark band is lit, and a light one shaded. A block counts as a band when it is a plain colour (no
> image, gradient, rounded corners, shadow or border at its sides), fills the width of the column it sits in, and is
> either at least a third of the window's height or sits right against the block above or below it. Anything else with a
> background of its own, such as a card, is something the effect meets: snow rests on it and smoke goes round it.
>
> Where the script guesses wrong, say so on the element: `data-fx-ground` makes a plain block a band, and `data-fx-solid`
> makes it something the effect meets. `data-fx-ignore` leaves an element and what is inside it out altogether.

## Light pages and dark pages: the nested sheet

Before:

> If a coloured wrapper holds a paler one that covers most of the page (a grey margin round a white sheet), the effect
> draws the margin in the sheet's colour while it is on. Set `data-fx-root` to the sheet to keep the margin as it is.

Now:

> A coloured wrapper round a paler sheet (a grey margin round a white page) is drawn as two bands, each in its own colour.

## What changes on your page while the effect is on: Shadows

Before:

> - **Shadows** casts from anything your page paints a background on: cards, buttons, fields, and a coloured band such
>   as a header. …

Now:

> - **Shadows** casts from cards, buttons and fields, not from text or from bands of colour, which are ground. …

## What changes on your page while the effect is on: a new line

> - **A band whose colour your script changes** while the effect is on keeps the colour it had when it was first drawn,
>   until the effect is turned off and on again.

## The sizes

"Each is 18 to 27 kB gzipped" is now "Each is 22 to 30 kB gzipped" (21,764 to 29,763 bytes, measured 2026-12-01).
