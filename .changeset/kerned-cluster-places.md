---
'gesso-core': patch
---

A kerned letter is drawn at its kern where text is placed a letter at a time: in WebKitGTK on X11, and in the WebGPU renderer. Each letter was placed at the width of the text before it, which lacks the kern between the two, so the `o` of `Your` sat too far right, against the `u`. It now ends where the text up to and including it ends. Line widths are unchanged.
