---
'gesso-core': patch
'gesso-framework': patch
---

A surface's text draws the same while it pans as once it stops. The page now draws a surface's content on whole device pixels on every frame (`SurfaceHost`), not only once the camera has held still, so a layer is no longer resampled between pixels and blurred while a drag moves it, then sharpened 150 ms after the release. A `cursor` change no longer marks a kept subtree out of date: nothing draws it, and a cover that set `grabbing` for a pan drew every frame on screen again on the press and on the release, the release's at the zoom step's scale, stretched, then sharp once more half a second later.
