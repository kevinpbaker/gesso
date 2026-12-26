---
'gesso-components': patch
---

Undo in `CodeEditor` could delete or scramble the text, in two ways:

- Text with Windows line breaks put in through `edit()`, the find bar, a completion or a browser's correction was counted by two characters for each break, where the document has one. Undo then took that many characters too many: `a\r\nb\r\nc\r\n` put in before `keep1` and taken back left `p1`. The carets after it were as far out.
- Tab with several carets put the later ones in the wrong place, some past the end of the text, and undoing what was typed next scrambled the lines. Each caret now lands after its own spaces, and two on one line both reach a tab stop.
