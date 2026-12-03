---
'gesso-framework': patch
'gesso-vite-plugin': patch
'gesso-electrobun': patch
---

The screen tools answer with less. `ui_snapshot` takes `ref` (a control and what is in it), `within` (what is under each control or group whose name has these words, ignoring case) and `role` (only the controls of that role), alone or together; without them it reads the whole window as before. `ui_press`, `ui_type`, `ui_focus` and `ui_key` now answer with what changed since the outline the agent's MCP session last read: each changed line with the lines it is under, the control acted on, what has focus and a `Gone:` line, up to 120 lines. With nothing read before, they answer with the dialog, menu or list open on top, else the whole window, and `full: true` gives the whole outline. While a modal layer is open, what is behind it is left out of the outline and a control there is refused, as it takes no input from a person either.

`render_frame` sends its PNG once, as the image. Its structured content no longer carries the same PNG in base64 as `data`, which went over some clients' limits at scale 2; it carries `bytes`, the PNG's size, instead. Through WebMCP, which has no image blocks, the picture is still in the structured answer.

`AgentCallContext` has a new `session`, the MCP session a call belongs to, and relays name it in `_meta` under the new `AGENT_SESSION_META` (`gesso/session`), as they name the agent under `AGENT_META`. The Electrobun screen relay now passes the caller on to the window, so a screen action asks the person in the agent's name there too.
