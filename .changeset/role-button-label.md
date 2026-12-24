---
'gesso-core': patch
---

The label of an element with `role="button"` is not selectable, as inside a `<button>`. Before, a row that played a button showed the I-beam over its words, and a drag across it lit them. `selectable={true}` on the element or inside it brings them back.
