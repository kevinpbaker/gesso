---
'gesso-core': patch
---

Resizing a page of long text takes about a third less time. A paragraph keeps the widths of its words, and how it was broken together with the range of widths that break it the same way. A step of a dragged window edge inside that range breaks nothing again, and a step outside it measures only the new lines. 500 paragraphs of 60 words took 5.7 ms a step in Node and take 3.6. A text that fits on one line is laid out as fast as before and keeps about 230 bytes less. Text with `spans` is broken as before, at the same cost. Every line is where it was.
