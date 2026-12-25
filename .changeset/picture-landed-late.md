---
'gesso-framework': patch
---

`renderFrame` draws a picture that lands after the quiet limit. Once the pictures that held a frame past its quiet limit have landed, the frame they ask for is run before it is drawn, with a quiet limit of its own from the last landing. Before, a frame of a set height stopped the moment they landed and drew them as placeholders, with none named in `unloaded`.
