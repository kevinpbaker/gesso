---
'gesso-core': patch
---

A line cut with `textOverflow: 'ellipsis'` keeps its first character however narrow its box is, as in a browser. In a box too narrow for the character and the "…", both are drawn and cut at the box's edge: a 9 px column shows "S." for "Solei". Before, it showed "…" alone, and nothing at all in a box narrower than the "…". A box with no width still shows nothing.
