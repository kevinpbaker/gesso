---
'gesso-framework': minor
---

`EmbeddedScreen` draws a whole screen inside a box, as a page draws another app in an iframe. The box is the screen's `viewportSize`, measured as it lays out, so the screen lays out for the box and not for the window around it; `device` gives it a device of its own. Its overlays stay in the box, a `StartingInputs` above it does not reach in, and presses inside it reach its controls. A screen inside itself, directly or through another screen, is refused: the box says so, and a warning names the loop. A host that draws screens (a design tool) provides `EmbeddedScreenKey` with the screen it draws and its own name for each screen.
