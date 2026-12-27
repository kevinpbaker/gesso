---
description: 'Let an AI agent read and work a Gesso screen the way a screen reader does: an outline of its controls with stable refs, presses and typing through the accessibility path, and pictures of the window.'
---

# Agents on the screen

[Channels](/structure/agents-and-mcp) are the right way in for anything they cover. Some things they do not cover: a dialog's buttons, a tab, a field the person is halfway through. A canvas has no DOM for an agent to query, so Gesso offers the screen as a screen reader hears it, as six MCP tools beside the channel tools, wherever the page's channels are offered.

| Tool            | Does                                                                        |
| --------------- | --------------------------------------------------------------------------- |
| `ui_snapshot`   | The screen as an outline: each control's role, name, state, value and a ref |
| `ui_screenshot` | A picture of the window, of one control's area, or of a region              |
| `ui_press`      | Presses a control, as a click would                                         |
| `ui_type`       | Replaces a field's text                                                     |
| `ui_focus`      | Moves focus to a control                                                    |
| `ui_key`        | Presses a key where focus is: Enter, Escape, Tab, ArrowDown                 |

```text
- text "Book a class" [e1]
- textbox "Name" value="Amara Okafor" [e3] (focused)
- combobox "Class" value="Wheel throwing, Saturday 10:00" [e4]
- button "Book" [e5]
```

## Naming a control

A control is named by its ref, or by role and name (`label` means the same as `name`). A name matches exactly before it matches as a part, so `Save` is not `Save as`. When a name alone matches more than one thing, the action settles it: a card titled "Sign in" above its Sign in button, pressed by `{"label": "Sign in"}`, presses the button, since a title cannot be pressed. Two matches the action could both take are an error that lists each with its role and ref, never a guess.

A ref stays the same from one snapshot to the next, and every MCP session of the same app gets the same refs, so a ref read in one call still names its control in the next. A ref the app never gave out (one from before a reload) is refused, and so is a ref whose control is gone. Neither falls through to another control.

## Reading part of the screen

A whole window can run to hundreds of lines, so `ui_snapshot` reads one part when asked: `ref` for a control and what is in it, `within` for what is under each control or group whose name has those words, and `role` for only the controls of that role. They combine:

```json
{ "within": "Book a class", "role": "button" }
```

## What an action answers

Every action answers once the screen holds still, with what changed since the outline that agent's session last read: each new or changed line with the lines it is under, the control acted on, what has focus, and a `Gone:` line for what went, up to 120 lines. An action with nothing read before it answers with the dialog, menu or list open on top, or else the area the control is in. `full: true` on any action answers with the whole outline.

```text
What changed (1 line, with the lines around them; full: true for the whole outline):
- button "Book" [e5] (busy)
```

## Modal layers

While a modal layer is open (a record marked `modal`, as `Dialog`'s is), what is behind it is left out of every outline, with a line that says so, and a control there is refused, as the page under a modal takes no input from a person either. Any node can be one:

```tsx
<column role="dialog" label="Add to Home Screen" states={['modal']}>
  …
</column>
```

What is behind it is what comes before it in the tree, which is the paint order; a node raised with `zIndex` is the exception. A modal inside an `OverlayScope` holds only that scope, as its [focus trap](/interaction/focus-and-traps) does.

## Acting as the person

An action goes through the path the accessibility mirror uses: a press is the click a pointer makes, and typing is the edit a keyboard makes. An agent can do what a person could and no more. A disabled control refuses it, and an open focus trap holds it as it holds Tab. The outline is also what `gesso-testing` queries, so a control a test can find by role and name is one an agent can use.

That cuts both ways: an agent can press a Delete that the screen draws, even when the command behind it was never marked `@confirm`. Mark such controls with `agentConfirm` so the person is asked first: [the screen tools act as the person](/structure/agents-and-mcp#the-screen-tools-act-as-the-person).

## When the code broke the screen

An agent that edits code reads its work through these tools, so they say when the code broke it:

- **The app threw as it started.** Every tool answers with what was thrown and where (`ReferenceError: Each is not defined at App (src/App.tsx:88:12)`), and a saved fix starts the app without a reload.
- **A later change threw as it loaded.** The outline still comes back, headed with the error and a note that it is the screen from before the change.
- **The running app hit an error** (in a `renderRoot` app). Each tool's answer ends with a line naming the errors since that session's last call, up to three, each with its source line. A prop error says where the element is written, as compiled for development. `renderRoot(App).useAgentNote(note)` replaces that line with your own list of problems.

## Pictures

`ui_screenshot` is the window as drawn, a PNG, for what an outline cannot show: two controls drawn over each other, a clipped label, a colour. It takes a control for its area, or a `region` in the window's pixels, and a `scale`. It needs the Canvas2D renderer; other renderers answer that they cannot look.

## Where the tools are offered

The screen tools come after the channel tools in the dev server's endpoint and through WebMCP ([serving agents](/structure/agents-serving)). A desktop app relays them from each window ([agents in a desktop app](/structure/agents-on-the-desktop)), and offers them only in development, because pressing anything the person can press includes the buttons of a dialog your app draws for itself. The question put to the person for a `@confirm` command or an `agentConfirm` control is the exception: [only they can answer it](/structure/agents-and-mcp#asking-the-person).

## Next

[Agents designing with your components](/structure/agents-designing): the project's own components, tokens and a renderer for the screens an agent builds.
