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

Its children are put in a column (a row, for a view that scrolls sideways) that is the surface's content, and that box takes the view's `direction`, gaps, `x` and `y` alignment and padding. Write the view as you would without it.

The page draws the view where the worker would: over what is painted before it and under what is painted after it, and inside every box that clips it, rounded corners included.

## When the worker scrolls it after all

The page takes every wheel over the view and moves its content whole. Some content needs the worker's own scrolling, so a `pageScroll` view goes back to the worker on its own while any of these is in it:

- another scroll view, or a text field that scrolls its text, with room to scroll, which would take no wheel of its own;
- a box with an `onWheel` listener (the view's own included), which would not hear the wheel;
- a `sticky` box, which would move with the rows rather than hold.

A nested view or listener under `pointerEvents="none"` does not count, because no wheel can reach it. The view also stays in the worker when it scrolls from the right, in a right-to-left layout, and when it is in the content of another surface, such as a board, which a surface cannot open in.

Once the cause is gone, the page scrolls the view again. Nothing changes for the app either way.

## Making it the default

Call `pageScrollByDefault(true)` in the render worker, before the first view is built, and every scroll view after it is a `pageScroll` view. Give one `pageScroll={false}` to keep it in the worker. It applies to every view built in that worker, so an app that loads code it does not own into the worker (a design tool's user projects, say) gives its own views `pageScroll` instead.

```ts
import { pageScrollByDefault } from 'gesso-core';
import { createComponent, renderRoot } from 'gesso-framework';

import { App } from './App';

pageScrollByDefault(true);
renderRoot(createComponent(App, {}));
```

## Where it works

The page scrolls the view when the runtime is in a render worker and draws with Canvas2D, which is the default in a browser. Only the Canvas2D renderer paints the tiles the page shows. With the runtime on the main thread there is no page to hand the view to, and with the WebGPU renderer the page gets no tiles for it. In both cases the view scrolls in the worker, as any other does.

## Next

[Virtualization](/layout/virtualization) builds only the rows near the view, which keeps a list of thousands as cheap to lay out as a list of fifty.
