---
description: Make a long list scroll on the page's own frame, so a busy render worker never holds the scroll back.
---

# Scrolling on the page

A scroll view is scrolled by the render worker: each wheel step is laid out and drawn there, and a frame the worker is late with is a frame the list stands still. Give the view `pageScroll` and the page scrolls it instead, on every frame the display draws, while the worker paints the rows ahead of where it is going.

<LiveExample id="pagescroll" height="360" />

<<< @/src/examples/PageScrollExample.tsx#pagescroll

## When to use it

Use it on a long list whose rows cost something to draw, such as pictures, charts or rich text, where a trackpad's scroll should feel as it does in any other app. A short list, or one whose rows are plain text, gains nothing: the worker keeps up with it already.

`pageScroll` changes who moves the content, not what the list is. Its offset, `scrollY`, `scrollIntoView`, `scrollPosition`, keyboard scrolling, hit tests and what a screen reader reads all work as they do without it. They follow the page a frame behind, which is what an offset read after a scroll was before.

## What it does

The view becomes a surface (the `surface` property): the page draws its background and its content, in tiles the worker paints, under a camera the page moves itself.

- **The wheel and the trackpad** go to the page. It moves the camera at the input's speed on each frame, as far as the content goes, and tells the worker where it stopped. A scroll that reaches the end of the list goes on to the page around it, as a browser's own scroll boxes do, once that gesture is over.
- **Scrolls the worker makes** (`scrollIntoView`, a key, a bound `scrollY`) are sent to the page as the camera, so both agree.
- **The tiles** are painted a view further along each way the list scrolls while it holds still, so what comes into view was painted before it was asked for.
- **The scrollbar** is drawn by the page, so it moves on the frame the content does.

Its children are put in a column that is the surface's content, and that column takes the view's `direction`, gaps, `x` and `y` alignment and padding. Write the view as you would without it.

## Where it works

The page scrolls the view when Gesso draws with Canvas2D in a render worker, which is the default in a browser. With the runtime on the main thread, or drawing with WebGPU, there is no page to scroll it, and the view scrolls in the worker as any other.

## Limits

These do not work yet inside a `pageScroll` view, and the view scrolls without them:

- a `sticky` row holds still in the worker's layout, but the page's tiles move it with the rest;
- a rounded corner on the view does not clip its content;
- a scroll view inside it takes no wheel of its own, since the page takes every wheel over the list.

## Next

[Virtualization](/layout/virtualization) builds only the rows near the view, which keeps a list of thousands as cheap to lay out as a list of fifty.
