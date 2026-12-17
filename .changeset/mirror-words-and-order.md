---
'gesso-core': patch
'gesso-framework': patch
---

The page's accessibility tree now shows the words a container is given after what it holds. A heading holding a button, named by a text that was still empty when the button arrived, was read as the button alone; a status holding a button announced nothing of its words. Over 1,000 random trees and edits, 45 ended with words missing before; none do now.

A list turned round now ends in the right order in the accessibility tree when the runtime describes the whole tree again, as it does when it cannot tell where a change started. The one in the middle, which kept its place, was never sent, and five rows turned round read e, d, b, a, c. `dropIndexShifts` now sends every child from the first out of place to the last, as a scoped update already did, and the rule they share is exported as `childrenOutOfPlace`. Over 1,000 random trees with every frame described in full, 360 ended in the wrong order before; none do now.
