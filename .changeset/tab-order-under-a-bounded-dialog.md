---
'gesso-core': patch
---

Tab with nothing focused, where a dialog is modal inside a bound, goes to the first stop it can reach. It went to one under the dialog, which was refused, so Tab did nothing. `tabStops` leaves those stops out too.
