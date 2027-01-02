---
'gesso-core': patch
'gesso-components': patch
---

What takes focus by itself inside an `OverlayScope` takes none from a field outside it that a person is typing in: an `autoFocus`, a popover, a drawer or a tour drawn open. A design tool's text field closed as soon as a frame with an open menu was drawn. Pass `yields: true` to `focus()` for the same in a component of your own.
