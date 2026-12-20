---
'gesso-core': patch
---

Send a motion lift on the frame it is lifted, even when the node starts outside its clip. A screen pushed in from past a device's edge was culled where it stood and lifted only a frame later, once it had moved in; a worker busy before then left the device empty on the page until it was free.
