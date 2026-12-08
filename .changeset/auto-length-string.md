---
'gesso-core': patch
---

A length takes `'auto'`, the same as the `auto` constant. `marginLeft="auto"`, what an author coming from CSS writes first to push an item to the end of a row, was a type error, though the layout engine already read the string as `auto`. Every other string is still refused: `width: '100%'` is still a type error and still throws at layout.
