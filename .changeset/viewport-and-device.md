---
'gesso-core': patch
'gesso-framework': patch
---

Two new environment keys. `UiEnvironmentKeys.viewportSize` is the size of the whole surface, a `UiContainerSizeSource` that the runtime provides at its root and reports to on every resize; `containerSize` still reports the nearest container. `UiEnvironmentKeys.device` is the device a subtree is drawn for, a `UiDevice` with an `os` and a `formFactor`. It defaults to the platform the code runs on, and a host that draws a screen for another device, such as a phone frame, provides one. New exports: `UiDevice`, `UiOperatingSystem`, `UiFormFactor`, `UiUserAgentHints`, `deviceFromUserAgent`, `platformDevice` and `devicesEqual`.
