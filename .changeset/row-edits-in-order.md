---
'gesso-framework': patch
---

Two quick edits of one row of a `rowSource` could end with the older value on screen, and a refused edit could reach the server.

Both saves were sent at once, so their answers could come back in the other order, and the last to come was drawn. And each was given the whole row with every change in it, so a change the server had just refused went along with the next one. Now the edits of one row are saved in the order they were made, each when the one before it has been answered, and each is given the row as last saved with only its own change in it. The first is still sent at once, and edits of different rows still do not wait for each other.

A change that is not saved yet now also stays on its row through a reload, a sort or a scroll far away and back, where the old value came back until the save was answered. `by` has to give each row a key of its own for this, as it always should: two rows with one key show each other's unsaved changes.
