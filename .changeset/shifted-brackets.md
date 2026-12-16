---
'gesso-core': patch
---

A shortcut on `[`, `]` or `\` written with Shift, such as `Mod+Shift+]`, now runs. It matched only a press reported as `]`, and with Shift held a US keyboard reports `}`, so it did nothing. Where a browser does report `]`, `Mod+]` took the press if it was registered first. Now the shortcut that agrees with the press on Shift runs. `Mod+]` on a layout that types `]` with Shift works as before.
