---
'gesso-core': patch
'gesso-framework': patch
---

`holdUnseen`'s `onChange` is now told where a subtree stands once it is first laid out, `seen` included, and then each time that changes. It used to be told only of changes, so a subtree that could be read from the start was never told anything, and an app that waits to hear before it builds had to guess with a timer. In Mockz, every frame in view waited out its 1.5 s fallback, blank, each time a project opened: the frames in view are now drawn about 1.2 s sooner on the sample in the desktop app. A listener that only acts on `small` and `away` sees no difference; one that acts on `seen` hears it once more, at the start.
