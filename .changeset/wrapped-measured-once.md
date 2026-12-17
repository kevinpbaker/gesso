---
'gesso-core': patch
'gesso-framework': patch
---

A `Row` or `Column` is measured once where it was measured twice. A column asks each item how tall it is and then asks again at that very height; a container with a definite width now keeps the lines of its first answer for the box it came out as, and the second question, with everything it asked in turn, is skipped. Opening a page of 2,000 nodes takes 2,285 measurements where it took 3,606, and laying out 100 cards after a resize takes about a sixth less time. A page that is mostly long paragraphs takes about as long as it did. It is skipped only where nothing inside would answer otherwise, so every box is where it was.
