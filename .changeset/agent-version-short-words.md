---
'gesso-framework': patch
'gesso-vite-plugin': patch
---

An agent is told the application's own version as it connects, with the plugin's new `agentVersion` option; it was always told 0.0.0. The screen tools (`ui_*`, `tokens_view`, `render_frame`) say what they do in about half the words, as every session reads them before its first call.
