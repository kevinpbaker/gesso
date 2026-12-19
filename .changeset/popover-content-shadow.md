---
'gesso-components': patch
---

A `Popover` with `framed={false}` no longer cuts the shadow of the frame its content brings. The scroll that holds the content reached only to the panel's edge, so a card's `boxShadows` was clipped away. It now reaches 24 pixels past the panel on every side. A press there is still outside the panel and closes it.
