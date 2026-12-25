---
'gesso-core': patch
'gesso-testing': patch
---

The code that reads and draws SVG files loads with the first `Image` given one, side by side with the file, instead of before every app's first frame. A render worker is about 8 kB gzipped smaller to start. `parseSvg`, `svgPaint` and `drawSvg` are exported as before. In a test, `settle()` waits for it.
