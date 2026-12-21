---
'gesso-core': patch
'gesso-framework': patch
---

`renderFrame` waits for a frame's pictures for as long as the thread's pictures still land: `pictureWaitMs` (15 s by default) now counts from the last picture that landed or failed, up to 8 times it in all, not from the start. Eight mocks drawn at once on a cold server each fetched hundreds of pictures that were still landing, and each was cut off at 15 s with every picture named. `mediaLoadsSettled()` gives how many pictures the thread's media modifiers have finished loading.
