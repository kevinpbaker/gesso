---
'gesso-framework': patch
---

The screen's tools (`ui_*`, `tokens_view`, `render_frame`) check their arguments against their schema, as an application's own tools do. `tokens_view` with `find` as text was answered with the whole theme.
