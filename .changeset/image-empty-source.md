---
'gesso-core': patch
---

An `Image` whose `src` has no value, such as a stream that starts at `undefined` or an empty string, now draws nothing and reports `failed` instead of throwing. It loads as soon as the source gets a value.
