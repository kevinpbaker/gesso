---
'gesso-framework': patch
---

`ShellService.setUiScale(scale)` draws a render worker's whole interface larger or smaller, as an IDE's View › Zoom does, from 0.25 to 4, read back as `ShellService.uiScale`. The runtime lays out at the window's size over the scale and draws at the pixel ratio times it, so text stays sharp; the worker turns what crosses to the page into the page's pixels, and a surface's camera stays the page's, so a board keeps its place and zoom on the screen. Islands take the scale as `IslandUpdate.scale`. `GessoApp` ignores it.
