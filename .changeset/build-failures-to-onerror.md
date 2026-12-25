---
'gesso-core': minor
'gesso-framework': minor
'gesso-devtools': patch
---

`onError` hears what fails to build. A stream bound to a property or to a node's children that threw, a screen whose component threw as the router showed it, and a modifier that threw reached only the console of the thread they happened on, so a route that never opened looked like a button that did nothing. Each now arrives with the new source `build`, naming the part and the node, in the error overlay as well.

A single-thread app's `onError` also hears a frame that threw, which only a render worker's did. Its listener's `source` is now `'renderer' | 'listener' | 'build' | 'frame'`, exported as `SyncErrorListener`. A `switch` over every `RuntimeErrorSource` needs a case for `build`.
