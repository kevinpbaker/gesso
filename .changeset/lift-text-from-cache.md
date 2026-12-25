---
'gesso-core': patch
---

A lift's picture drawn as the frame draws it copies its text from the text cache, as the frame does, instead of drawing it directly. Drawn directly, text in the picture could sit a device pixel off and be smoothed otherwise than the frame's, and changed as the frame took it back: Mockz's product tray flickered as it landed.
