---
description: Make a long list scroll on the page's own frame, so a busy render worker never holds the scroll back.
---

# Scrolling on the page

A scroll view that the render worker scrolls lays out and draws each wheel step there, and a frame the worker is late with is a frame the list stands still. So by default the page scrolls every `ScrollView` instead, on every frame the display draws, while the worker paints the rows ahead of where it is going. `pageScroll={false}` keeps one view in the worker.

<LiveExample id="pagescroll" height="360" />

<<< @/src/examples/PageScrollExample.tsx#pagescroll

## What it changes

It matters most on a long list whose rows cost something to draw, such as pictures, charts or rich text, where a trackpad's scroll should feel as it does in any other app.

`pageScroll` changes who moves the content, not what the list is. Its offset, `scrollY`, `scrollIntoView`, `scrollPosition`, keyboard scrolling, hit tests and what a screen reader reads all work as they do without it. They follow the page a frame behind, which is what an offset read after a scroll was before.

## What it does

The view becomes a surface (the `surface` property): the page draws its background and its content, in tiles the worker paints, under a camera the page moves itself.

- **The wheel and the trackpad** go to the page. It moves the camera at the input's speed on each frame, as far as the content goes, and tells the worker where it stopped. A scroll that reaches the end of the list goes on to the page around it, as a browser's own scroll boxes do, once that gesture is over.
- **Scrolls the worker makes** (`scrollIntoView`, a key, a bound `scrollY`) are sent to the page as the camera, so both agree.
- **The tiles** are painted a view further along each way the list scrolls while it holds still, so what comes into view was painted before it was asked for.
- **The scrollbar** is drawn by the page, so it moves on the frame the content does.

Its children are put in a column (a row, for a view that scrolls sideways) that is the surface's content, and that box takes the view's `direction`, gaps, `x` and `y` alignment and padding. Write the view as you would without it.

That box is the builder's, not yours, so the tree is shown without it. In the devtools tree, `InspectionService.nodesAt` and the nodes under the pointer, the view's children are directly under the view. Code that walks the nodes itself, with `firstChild`, `nextSibling` and `parent`, finds the box there. Use `shownChildren(node)` and `shownParent(node)` from gesso-core to walk as the tree is shown, or `isImplicitNode(node)` to pass over the box.

The page draws the view where the worker would: over what is painted before it and under what is painted after it, and inside every box that clips it, rounded corners included.

## When the worker scrolls it after all

The page takes every wheel over the view and moves its content whole. Some content needs the worker's own scrolling, so a `pageScroll` view goes back to the worker on its own while any of these is in it:

- another scroll view, or a text field that scrolls its text, with room to scroll, which would take no wheel of its own;
- a box with an `onWheel` listener (the view's own included), which would not hear the wheel.

A `sticky` box does not send the view back: the page holds it where it sticks.

A nested view or listener under `pointerEvents="none"` does not count, because no wheel can reach it. The view also stays in the worker when it scrolls from the right, in a right-to-left layout, and when it is in the content of another surface, such as a board, which a surface cannot open in.

Once the cause is gone, the page scrolls the view again. Nothing changes for the app either way.

## Turning it off

The builder decides each view as it builds it, from the first of these that says anything:

1. the view's own `pageScroll`;
2. the nearest ancestor with `pageScrollDefault`;
3. `pageScrollByDefault`, which is on unless the render worker turns it off.

`pageScrollDefault={false}` on a box keeps every view under it in the worker, except one with `pageScroll` of its own or under a nearer `pageScrollDefault`. Use it for a part of the app whose own code walks the views' children itself and is not ready for the box.

```tsx
<column pageScrollDefault={false}>
  <Legacy />
</column>
```

A view keeps how it scrolls from when it was built: a `pageScrollDefault` changed later applies to the views built after it.

`LazyColumn`, `LazyRow`, `LazyGrid` and `VirtualSheet` scroll in the worker whatever these say. They place their rows themselves.

## Where it works

The page scrolls the view when the runtime is in a render worker and draws with Canvas2D, which is the default in a browser. Only the Canvas2D renderer paints the tiles the page shows. With the runtime on the main thread there is no page to hand the view to, and with the WebGPU renderer the page gets no tiles for it. In both cases the view scrolls in the worker, as any other does.

## Next

[Virtualization](/layout/virtualization) builds only the rows near the view, which keeps a list of thousands as cheap to lay out as a list of fifty.
