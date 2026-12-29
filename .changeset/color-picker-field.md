---
'gesso-components': patch
---

`ColorPicker`'s field writes a colour the way it was given. With `alpha`, an opaque colour is `#2c4058` there and no longer `#2c4058ff`, and a colour given in capitals, `#2C4058`, stays in capitals as it is picked. `onChange` reports what it always did.
