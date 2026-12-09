---
'gesso-core': minor
---

A `transition` on a colour property blends a colour written as a name. A palette name (`'controlAccent'`, or one a custom theme adds) and CSS colour text (`'#91ffcc'`, `'white'`) are resolved against the theme the node is under on every frame, so `transition: { color: 240 }` takes `'text'` to `'controlAccent'` through the colours between them instead of writing the new name at once with a warning. A theme that changes while the colour moves moves both ends with it, and the last frame writes the name, so the colour at rest still follows the theme. A name to a `UiColor` and back blends too. Reduced motion still writes it at once. A colour that names nothing is still written directly, with the warning.
