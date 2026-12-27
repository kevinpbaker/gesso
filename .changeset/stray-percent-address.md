---
'gesso-framework': patch
---

A `%` in the address that starts no escape, as in `/?utm=50%off`, left the app blank: decoding it threw before the first frame, whether or not the app had routes. The same went for a link inside the app, a fragment the router keeps its url in, and escapes that are not UTF-8. The router now keeps such a piece as it was written and decodes the rest, so `utm` reads `50%off`. A param or query value cut in the middle of an emoji no longer throws when the router writes it into a url: the half is written as `�`.
