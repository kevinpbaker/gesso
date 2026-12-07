---
'gesso-core': minor
'gesso-framework': minor
'gesso-components': minor
---

The motion report says how an overlay panel leaves. `motion()` takes `exit` and `leavesAfter`, for the report only, and `inspectNode(node).motion` carries them. A Popover or Menu reports its exit, and a Toast also reports its duration as `leavesAfter`, so a design tool that draws the panel open can still hand off how it goes.
