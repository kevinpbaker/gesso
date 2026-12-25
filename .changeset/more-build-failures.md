---
'gesso-core': patch
'gesso-framework': patch
---

Three failures to build are now reported to `onError` as `build`. A stream handed to a component as an input that failed was thrown on its thread as an uncaught error, naming no component. A component that threw in a later slice of a `staged` build did the same, and left the rest of the staged screen unbuilt and hidden. And a failure under a component given a subject that had itself failed was lost, because describing the component read the subject. `UiBuildFailure` has `building`, the nodes being built as it failed.
