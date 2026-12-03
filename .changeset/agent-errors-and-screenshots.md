---
'gesso-core': patch
'gesso-framework': patch
---

Agents now hear about errors and can look at the window.

In a render-worker app, every agent tool's answer ends with a line naming the errors the app hit since that MCP session's last call: the newest three kinds, the same error counted once with how many times it came, each with the first source line outside Gesso and Vite, and how many more. A new session hears about the errors since the last call of any session, so a client that opens a session per call still hears them. An error the answer already names is left out. `AgentNoteCall` has the answer's `answer` text. `renderRoot(App).useAgentNote(note)` replaces that line with the app's own, and `gesso-framework/agent` exports `errorNote`, `notedSurface` and the `AgentNote`, `AgentNoteCall` and `NotedError` types to build one. `ApplicationAgentParts` takes an optional `note`.

An element's prop that is not known, or not valid, now says where the element is written when the element has a source (as compiled for development): `The element is written at src/Chip.tsx:12:5.`

The new `ui_screenshot` tool answers with a PNG of the window, of one control's area (by ref, or role and name), or of a region, at a scale. `GessoRuntime.capture(area, scale)` draws it from the Canvas 2D renderer, and `UiHost` has an optional `capture`. Other renderers answer that the app does not let agents look.

Refs are now the same for every MCP session of an app, so a ref read in one call still names its control from a new session. A ref the app never gave out is refused with that said, and a ref whose control is gone says so; neither falls to another control.

The first answer after an action, with nothing read before it and no dialog or menu open, is the area the acted control is in (its nearest group, toolbar, form, list or other landmark, else the controls beside it) instead of the whole window.
