---
'gesso-core': patch
'gesso-framework': patch
'gesso-components': patch
---

Buttons, text inputs, number inputs, selects, checkboxes and switches derive their properties with one small object where they had a chain of RxJS operators, and a binding listens with one object in place of two functions. With their tokens under one subscription as well, a `TextInput` goes from 82.6 to 61.2 KB and each card of a page of sixty from 509 to 387 KB; opening that page is about 6% faster, and a theme switch over 24,600 nodes about 17%.
