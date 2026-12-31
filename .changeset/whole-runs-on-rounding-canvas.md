---
'gesso-core': patch
---

Text is drawn a run at a time again in WebKitGTK on X11, the engine an Electrobun window uses on Linux. That engine rounds each glyph's advance to a whole pixel, so since 0.12 a line was drawn one grapheme cluster at a time, each at its measured place: one `fillText` a letter, about 13 microseconds each, and a key typed into a page of prose drew thousands of them. A left-to-right run is now one call, in the same font at sixteen times its size under a transform that makes it sixteen times smaller, which puts every glyph where the text before it was measured to end. A frame of prose costs about a tenth of what it did there.

The glyphs land on the same pixels as before at a whole scale. At a fractional one (a UI scale of 1.3) a glyph whose place falls on half a device pixel may land one pixel over. Ligatures now form there (`fi`, `ffl`), as they do in Chrome and Safari and as the measured widths already counted them. Line breaks, widths and caret places are unchanged, and nothing changes in an engine that does not round.
