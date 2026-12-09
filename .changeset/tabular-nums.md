---
'gesso-core': patch
'gesso-framework': patch
---

Text takes `fontVariantNumeric: 'tabular-nums'`, as a prop, a span field and a text style field, and it inherits. It turns on the font's `tnum` feature, so every digit takes the same width and a number that changes, such as a count, a clock or a price, keeps its width. A canvas cannot turn on a font feature, so the first time text asks for it, the font service adds the family's declared faces again under a second family name with `featureSettings: '"tnum"'`. That name goes in front of the family's stack in every font string, so measurement, Canvas2D and the WebGPU atlas use the same faces. It reaches only families declared with `useFonts`, and only fonts that have `tnum`. Other text keeps its own digit widths, as it does in CSS for a font without the feature.
