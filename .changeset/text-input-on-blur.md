---
'gesso-components': patch
---

`TextInput` and `TextArea` take `onBlur`, called when the field loses focus: Tab, a click elsewhere, or the window left. A field whose value is taken as it is left, as a design tool's number fields are, writes it there as well as on `onSubmit`, so what was typed is not lost when the person moves on without Enter.
