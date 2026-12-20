---
'gesso-core': patch
'gesso-framework': patch
---

Answer the browser's own `copy` with the text selected on the canvas. The Edit menu's Copy, and Cmd+C when the canvas has focus, did nothing for static text, and the keyboard copy depended on a clipboard write that came a message after the key. The render worker now sends the selected text to the page when it changes, and the page puts it on the `copy` event's clipboard in the same task. `UiSelectionController.revision` and `GessoRuntime.onSelectionText` are new.
