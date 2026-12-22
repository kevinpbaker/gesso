---
'gesso-framework': patch
---

The page's canvas for motion lifts is hidden while it draws none. In WebKitGTK without compositing, as the Linux app draws, a lift let go of stayed on screen after its canvas was cleared: Mockz's tour card stayed where its glide left off, over the card at rest, after Next or Back.
