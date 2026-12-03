---
'gesso-core': patch
---

`LayoutEngine.nextScrollbarChange` and `scrollbarsShowing`, asked after every frame, look only through the scroll containers and fields whose scrollbars were shown, not every field: on a long Calcwright sheet that was up to 1.4 ms of the first frame of a scroll. `Canvas2DRenderer.prepareAhead` looks at a `paint` node more than three screens from the view only every fourth turn, which halves the time it spends finding what to make (40 to 22 ms over a scroll down that sheet).
