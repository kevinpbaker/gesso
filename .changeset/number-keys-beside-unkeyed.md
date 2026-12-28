---
'gesso-core': patch
---

A child with no key is no longer dropped when a sibling's key is a number equal to its position. `<row />` at index 1 beside `{items.map(item => <box key={item.id} />)}` with an item whose id is 1 was not built, and nothing said so: both were given the node id `parent:1`, and the keyed child removed the unkeyed one as a stale holder of it. It was the same for components, where a header above a list keyed by number shared an anchor with a row. A key that is a number, or the word `fragment` or `component`, is now written `%k1` in the node id, so a key never spells a position or the start of an anchor's id. Other node ids are unchanged.

Three more ways a child was dropped or wrongly refused are fixed with it:

- Two children with one key and different types, and two components with one key, are refused with `Duplicate key '…' in parent '…'`, as two elements of one type already were. Before, the second took the first's place.
- A child with no key never takes the node of a keyed sibling. `{banner && <box />}` arriving in front of a mapped list of boxes took the first keyed node and the list failed with `Duplicate key`, though no key was written twice.
- An unkeyed child that arrives at the position an unkeyed sibling was made at, after that sibling has moved up, gets an id of its own. Before, it removed the sibling: `<box /><row />` then `<row /><text />` drew only the text.
