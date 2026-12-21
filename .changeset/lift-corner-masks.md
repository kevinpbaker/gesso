---
'gesso-framework': patch
---

A lift moving inside a rounded clip, such as a tray sliding into a device frame on a stage, no longer stalls the page in WebKit. The page drew the whole box of the clips on a canvas on the processor every frame, then copied it back, which took WebKit 17 to 37 ms a lift a frame. Now only the squares of the rounded corners are cut, by masks of their coverage filled on the processor once, and the rest is drawn as a lift under square clips is.
