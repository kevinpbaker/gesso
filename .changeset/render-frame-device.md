---
'gesso-framework': patch
---

`render_frame` draws for a device. It takes `device` (`{ os, formFactor }`), provided to what it draws as `UiEnvironmentKeys.device`, and `pointer` (`fine` or `coarse`), which defaults to `coarse` for a phone or tablet device, so a phone-sized frame reads as a phone with a finger and its theme is turned for touch, not as the Mac it is drawn on. The frame's size is its `UiEnvironmentKeys.viewportSize`, as before.

`render_frame` answers are smaller. A scale above 1 is lowered, in quarter steps and never below 1, to keep the picture under `maxPixels` device pixels: 1,000,000 by default, up to 8,000,000 when asked for. The answer says the scale it drew at, and the structured content carries it. `renderFrame` takes the same `maxPixels`, `pointer` and `device`, and `RenderedFrame` has the `scale` it drew at.
