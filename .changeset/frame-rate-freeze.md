---
'gesso-electrobun': patch
---

Letting a window follow its display's rate no longer risks freezing a Linux application. The GTK thread was asked to wait, and other code could run before it was let go: a call to Electrobun from there, setting a tray's menu among them, waited for that thread for good.
