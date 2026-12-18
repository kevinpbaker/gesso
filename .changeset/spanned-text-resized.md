---
'gesso-core': patch
---

Resizing a page of text with `spans` costs about what plain text does. A hard line with runs now keeps what a plain one keeps — its words' widths, and how it was broken with the range of widths that break it the same way — under its text, its font and the runs over it counted from its own start, and a paragraph of one hard line keeps its line box. 500 paragraphs of 60 words with three runs took 52 ms a resize step in Node through a canvas measurer and take 3.3; with one run 42 ms and 3.0, with ten 67 ms and 5.4; plain text 2.9 ms, as before. A paragraph with runs holds about 4.8 KB more at one width (60 words, three runs: 4.5 KB before, 9.2 KB now) and 15.5 KB after eight widths, against 6.7 KB. The first layout of short wrapped labels with a run takes up to 15% longer. Every line, run and width is what it was; runs out of order are measured as before and keep nothing.
