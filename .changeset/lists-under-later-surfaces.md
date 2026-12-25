---
'gesso-framework': patch
---

A surface's `surfaceLive` display lists no longer draw over the surfaces painted after it. The page draws the lists on a canvas over the one the surfaces are on, so a menu or a side panel with a scroll box over a board had the board's selection outline drawn through it. Where a later surface fills its box, the page now clears what earlier lists drew there.
