---
'gesso-framework': patch
---

The screen tools name controls as `flow_play` does: `ui_press`, `ui_type`, `ui_focus` and `tokens_view` take `label` as well as `name`. A name alone that matches more than one thing is settled by the action, so `ui_press {"label": "Sign In"}` presses the Sign In button and not the "Sign In" title above it; matches the action could all be taken on are still an error listing each with its role and ref.

A modal layer inside an `OverlayScope` hides only what is behind it in that scope, as its focus trap holds only that scope: a dialog open in one of a design tool's frames no longer hides the tool, and the frames before it, from an agent's outline. Several modal layers open in different scopes are each said, grouped by name, and the first answer of a session after an action is the whole window, not one frame's dialog. Any node marked `states: ['modal']` is a modal layer, as a dialog a screen draws in place is. `UiHost` has an optional `modalBound`, and `GessoRuntime` has `modalBound(id)` to serve it.
