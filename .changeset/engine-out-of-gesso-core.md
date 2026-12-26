---
'gesso-core': minor
'gesso-framework': minor
'gesso-testing': minor
---

**Breaking:** `gesso-core` exports what an application builds against, and the engine has moved to `gesso-core/internal`.

It exported 1,218 names, and about half of them were the engine's own: the graph, the layout engine, the two renderers, the input controllers and their helpers. Those 610 are now in `gesso-core/internal`. The 608 that stay are the elements, properties and their types, modifiers, theming, events, motion, painting and media, and everything their types mention.

If TypeScript says `gesso-core` has no exported member of some name, take it from the other entry:

```ts
// Before
import { LayoutEngine, UiGraph, percent } from 'gesso-core';

// After
import { percent } from 'gesso-core';
import { LayoutEngine, UiGraph } from 'gesso-core/internal';
```

They are the same classes and functions, so nothing else changes. `gesso-core/internal` can change in any minor release without a note like this one, so if an application needs something from it, please open an issue: it may belong in `gesso-core`.
