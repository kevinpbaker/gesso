---
'gesso-framework': patch
---

A sound that played to its end and was left for five minutes plays again in a Linux desktop app. WebKitGTK gives up the player of such a sound without saying so, after which it claimed to play and stayed at 0. `AudioSink` now loads the source again first.
