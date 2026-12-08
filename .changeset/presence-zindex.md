---
'gesso-framework': patch
---

`Presence` takes a `zIndex`, set on its container. A child's own `zIndex` orders it only inside the `Presence`, which wraps each child in a layer, so a tray or a sheet that slides in through a `Presence` could not be raised over what sits beside it, such as a floating bar, without an extra positioned box around the `Presence` to carry the `zIndex`. Now `zIndex` on the `Presence` does that. The order of the layers inside it is unchanged, so `leaving: 'over'` still puts a departing child over the arriving one.
