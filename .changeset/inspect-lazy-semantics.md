---
'gesso-framework': patch
---

`InspectionService.inspect` reads the node's semantics only when the report's `semantics` is read. The semantics tree is built for the whole scene the first time it is read after a frame changed it, which on a large scene is most of a second; an editor that reads boxes, owners and sources for many nodes (a check of a screen, an outline under the pointer) no longer pays for it on every frame.
