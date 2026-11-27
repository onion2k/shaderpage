# Shader brochure: the page's words

Draft by Claude, 2026-11-27, for Chris to edit. Change anything; the page is
built from this file as it stands when you hand it back.

A claim about the feature carries a number for its source. A claim marked
_measured here_ comes from this project's own headless tests on this Mac in
Chrome 158, and is true of that machine only.

Sources, each read on 2026-11-27:

1. Chrome for Developers, "HTML-in-Canvas: concepts",
   https://developer.chrome.com/docs/web-platform/html-in-canvas/concepts
2. Chrome for Developers, "HTML-in-Canvas with WebGPU",
   https://developer.chrome.com/docs/web-platform/html-in-canvas/webgpu
3. Chrome for Developers, "HTML-in-Canvas" (overview),
   https://developer.chrome.com/docs/web-platform/html-in-canvas

## Header

- Site name: **Page in a canvas**
- Skip link: Skip to content
- Section links: How it works · Still a web page · Questions · Say hello
- Effects control, by state:
  - Effects: on
  - Effects: off
  - Effects: unavailable in this browser

## Hero

**This whole page is drawn by a shader.**

The browser lays this page out as ordinary HTML, hands its pixels to the
graphics card, and a WebGPU shader draws them. Move the pointer, press
anywhere, or scroll, and the page ripples. Underneath, it is still a web
page.

Button: See how it works

## How it works

**The page moves into a canvas.**
A canvas marked `content="drawable"` lays out the elements inside it, and
any of them marked `drawable` can be drawn by the canvas. [1] This page's
script moves the whole page into one.

**The browser paints it to a texture.**
When anything inside changes, the canvas is sent a `paint` event. [1] One
call, `drawElementImageToTexture`, then copies the page into a WebGPU
texture. [2] Nothing is screenshotted.

**A shader draws the texture.**
The shader decides where each pixel lands. Here it pushes them aside along
shockwaves that spread from the pointer, and stretches them while you
scroll.

## Still a web page

These are the page's own elements, not a picture of them, so what a web
page does still works.

- Select this sentence and copy it.
- Press Tab to walk through the links and buttons. The focus ring is drawn
  through the shader too.
- Hover a button and its colour changes.
- Clicks land where the page was laid out, because the script tells the
  browser where the page sits. [2]
- Chrome's documentation says content inside the canvas is offered to
  assistive technology as ordinary page content. [1]

## Questions

**Which browsers show the effect?**
Chrome's documentation says HTML-in-Canvas shipped in Chrome 157. [1] The
effect also needs WebGPU. Anywhere else you get this same page without it.

**What happens without it?**
The script does nothing and the page stays plain HTML. Turn effects off at
the top of the page to see exactly that.

**Does the effect move what I can click?**
No. Clicks land where the page was laid out. As a shockwave passes, it
pushes what you see aside by up to 22 pixels for a moment, and it is gone
in about two seconds.

**Is the page redrawn all the time?**
No. It is handed to the graphics card only when it changes, and frames are
drawn only while something is moving. At rest it draws nothing.
_Measured here: no frames and no uploads over 600 ms at rest._

**What if I would rather it kept still?**
Use the effects control at the top. Where your system asks for reduced
motion, effects start off.

## Say hello

- Label: Your name
- Button: Say hello
- Reply: Hello, {name}. Nothing was sent: this page has no server.
- Reply when the field is empty: Type a name first.

## Footer

Built with HTML-in-Canvas and WebGPU.
Link: Chrome's guide to HTML-in-Canvas (source 3).

## Left out, because it is not known

- Which browsers other than Chrome have the feature.
- How a screen reader reads the page inside the canvas in practice. The
  line above reports what Chrome's documentation says, not a test.
