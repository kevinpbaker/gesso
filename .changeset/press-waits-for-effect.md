---
'gesso-framework': patch
---

`ui_press` waits up to `settleMs` (1 s) for the press to change the screen before it answers, so a press that starts a write or a request is answered with its effect. When nothing has changed by then, the answer says so first. `render_frame` given no width says a module that is missing or cannot be drawn first, not only that it needs a width.
