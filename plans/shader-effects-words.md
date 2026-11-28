# Shader effects: the page's new words

Draft by Claude, 2026-11-28, for Chris to edit. These are the sentences the effect menu makes untrue, each with what
it says now and what it would say. Change anything; the page is changed from this file as it stands when you hand it
back. Nothing here is a claim about the world beyond this page, so no source is needed. The one figure kept ("600 ms")
is _measured here_, as before, and holds for Ripples only.

## The lede (hero)

Now:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Underneath, it is still a web page.

Draft:

> The browser lays this page out as ordinary HTML, hands its pixels to the graphics card, and a WebGPU shader draws
> them. Move the pointer, press anywhere, or scroll, and the page ripples. Pick another effect at the top for light,
> weather, fire or water. Underneath, it is still a web page.

## Card 3, "A shader draws the texture."

Now:

> The shader decides where each pixel lands. Here it pushes them aside along shockwaves that spread from the pointer,
> and stretches them while you scroll.

Draft:

> The shader decides what each pixel shows. It can push them aside along a shockwave, light the ground behind the
> words, or let snow and water settle on the page's own shapes.

## Questions: "Does the effect move what I can click?"

Now:

> No. Clicks land where the page was laid out. As a shockwave passes, it pushes what you see aside by up to 22 pixels
> for a moment, and it is gone in about two seconds.

Draft:

> No. Clicks land where the page was laid out. As a shockwave passes, it pushes what you see aside by up to 22 pixels
> for a moment, and it is gone in about two seconds. Rain on the glass bends what is under a drop by up to 6 pixels.
> The other effects draw around the page's content and leave it where it is.

## Questions: "Is the page redrawn all the time?"

Now:

> No. It is handed to the graphics card only when it changes, and frames are drawn only while something is moving. At
> rest it draws nothing. **Measured here:** no frames and no uploads over 600 ms at rest.

Draft:

> With Ripples, no. The page is handed to the graphics card only when it changes, and frames are drawn only while
> something is moving. At rest it draws nothing. **Measured here:** no frames and no uploads over 600 ms at rest. The
> other effects are always moving, so they draw every frame while they are chosen, but the page itself is still handed
> over only when it changes.

## Questions: "What if I would rather it kept still?"

Now:

> Use the effects control at the top. Where your system asks for reduced motion, effects start off.

Draft:

> Use the effects control at the top. Where your system asks for reduced motion, effects start off. The Effect menu
> beside it chooses which effect runs, and choosing one turns effects on.

## A new question (optional)

Draft:

> **Where does the water come from?**
>
> It is the liquid from Aquaclysm, a game by the same author: particles on the graphics card, counted into a grid,
> pushed apart where they crowd and pulled down. Here the page's own text and boxes are the walls it runs over.
