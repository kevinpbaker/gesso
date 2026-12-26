---
'gesso-core': patch
'gesso-framework': patch
'gesso-components': patch
'gesso-devtools': patch
---

Three things a phone could not do in a field, a code editor or selected text:

- **Backspace on Android deleted nothing** unless a word was being composed. Chrome there names no key and then deletes, and both were dropped. A press, a held key and a selection now delete, as `deleteContentBackward` in `onBeforeInput`.
- **Sliding along the space bar moved nothing.** The caret now follows it, on a device whose main pointer is a finger. A `textInput` surface of your own is told through a new optional `select`.
- **Copying by finger copied nothing.** Holding selected text let go of it before the menu opened. It now stays selected until the finger lifts or moves on.

Two faults in `ContextMenus` were found on the way, and both were there with a mouse too: Cut, Copy, Paste and Select All did nothing in a field once the menu had finished opening, because a `Menu` held on to the focus while it faded out, and Copy did nothing over selected text outside a field.
