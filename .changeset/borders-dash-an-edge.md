---
'gesso-core': minor
---

`borders()` dashes or dots an edge: `borders({ bottom: { width: 1, style: 'dashed' } })`, or `style` for every edge that names none. The values are `solid`, `dashed` and `dotted`, as CSS's `border-bottom-style`. Each edge starts and ends on a dash, fitted as Chrome fits one dashed side: dashes of three widths with gaps of two below 3 px, and two and one from 3 px. Dots are as long as the line is thick, and square on whole pixels up to 3 px, round above. Both renderers draw them from one place (`decorationPieces`, `edgeDashes`). A `DecorationFill` takes `dashes` for the same thing. The `borderWidth`, `borderColor` and `borderStyle` docs point to `borders()` for one edge.
