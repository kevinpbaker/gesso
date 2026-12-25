---
'gesso-core': patch
'gesso-framework': patch
'gesso-testing': patch
---

An autocorrection or a spelling suggestion replaces the word it corrects. It was inserted at the caret, beside the word, so "teh" corrected to "the" became "tehthe". The caret stays where it was, and the correction is one undo step. `onBeforeInput` hears which word in the new `event.replaces`, and `fireEvent.beforeInput` takes the same as its third argument.
