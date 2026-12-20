---
'gesso-core': patch
---

Stop warning that two motion layers on one node both write `transform` and `opacity`. The layers compose into one value that each writes alike, so there is no conflict. Every `Dialog` and `Drawer` printed the warning when it opened, because each enters on one `motion` layer and leaves on another. A modifier kind can now name a `composes` group: writers in the same group do not trip the overlap check.
