---
'gesso-core': patch
'gesso-components': minor
---

A box sized by `aspectRatio` gives its children a definite height. A box `width={160} aspectRatio={16 / 9}` is 90 high, and a child at `percent(100)` height now fills those 90, as in Chrome. Before, the child was 0 high, because the ratio was applied only after the children were laid out. `Image`, and every other control, now takes `aspectRatio`. The docs for `textWrap` name the CSS each value stands for (`word-break: break-all` is `char`; `overflow-wrap: break-word` is `break-word`). The docs for `borderWidth` point to `borders()` for a border on one side.
