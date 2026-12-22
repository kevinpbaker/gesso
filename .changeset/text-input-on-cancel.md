---
'gesso-components': patch
---

`TextInput` and `TextArea` take `onCancel`, called on Escape after the field puts back the value it held when it got focus (`onChange` hears it). A field whose value is taken as it is left uses it to write nothing, as a design tool's number fields drop what was typed on Escape. Without `onCancel`, Escape is left to what holds the field.
