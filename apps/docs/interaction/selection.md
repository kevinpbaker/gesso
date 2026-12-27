---
description: 'Let a person select and copy text that is not in a field: what is selectable, how a selection crosses nodes, what copy sends, and how to keep chrome out of it.'
---

# Selection

On a canvas, a heading and a paragraph are glyphs, and dragging across them selects nothing unless something makes it happen. Gesso's selection controller does: a person can drag across any `<text>`, from one node into the next, and copy what is highlighted. A field's caret is a different thing, covered on [text editing and IME](/interaction/text-editing-and-ime).

Drag across the support conversation below, from the subject into the reply, and press Ctrl+C or ⌘C. The status line is chrome, so the drag passes it by, and the button copies the order number.

<LiveExample id="selection" height="360" />

<<< @/src/examples/SelectionExample.tsx#thread

## What is selectable

Text is selectable unless something says otherwise. `selectable` is read up the ancestor chain, as CSS reads `user-select`: the nearest node that sets it decides.

| Where                | Effect                                                       |
| -------------------- | ------------------------------------------------------------ |
| Nothing set          | The text is selectable                                       |
| `selectable={false}` | That node and its subtree are out                            |
| `selectable={true}`  | That node and its subtree are back in                        |
| Inside a button      | Out by default, so a drag across a control does not light it |
| Anything inert       | Out, with its subtree                                        |

A button is a `<button>`, or any element with `role="button"`.

Inert means `disabled`, `pointerEvents="none"`, `visible={false}` or `opacity={0}`: what cannot be pressed cannot be highlighted either. The components in `gesso-components` set `selectable={false}` on their own chrome, such as a `Checkbox` label or a `Tabs` tab. A label inside a button opts back in with `selectable={true}` on the label itself.

Only `<text>` takes part. An editable has its own selection, and an image is not text.

## A selection crosses nodes

A selection has two ends: an anchor where the press landed, and a focus that follows the pointer. When a press starts, the selectable text is collected in document order, and the range covers the end of the first node, all of each node between, and the start of the last. Document order, not paint order: `zIndex` does not change what is read first.

| Gesture                      | What it does                            |
| ---------------------------- | --------------------------------------- |
| A press                      | Places both ends at the point           |
| Shift and a press            | Moves the focus end, keeping the anchor |
| A second press within 500 ms | Selects the word                        |
| A third press                | Selects the line                        |
| A drag                       | Moves the focus end, across nodes       |
| A press on anything else     | Clears the selection                    |

A finger or a pen that lands on selected text leaves it selected until it lifts or moves on, because a hold there [asks for the menu](/components/context-menus) that copies it. Lifting it without a hold is a press like any other.

When a drag is over a gap or a margin, the nearest selectable node wins, with vertical distance counting more than horizontal, so a point beside a line belongs to that line. A drag that comes within 24 px of a scroll pane's edge, or goes past it, scrolls the pane, faster the deeper the pointer goes.

A press inside a field, or focus moving into one, clears the canvas selection, so two selections are never lit at once.

## Copy

| Key          | What it does                                             |
| ------------ | -------------------------------------------------------- |
| `Ctrl/Cmd+C` | Copies the selection. Not taken when nothing is selected |
| `Ctrl/Cmd+A` | Selects every selectable node under the root             |
| `Escape`     | Clears the selection                                     |

These keys are defaults, so they run after your `onKeyDown` handlers and only if none called `preventDefault()`. A focused field takes all three first, and an open [find](/interaction/find) session takes Escape.

The browser's own copy works too: Copy in the Edit menu, and ⌘C or Ctrl+C when the canvas has focus. The render worker tells the page what is selected each time it changes, and the page answers the `copy` event with that text in the same task. With nothing selected, the event is left alone.

A render worker has no clipboard, so a copy from your own code is a request the shell carries out on the main thread. The text is each selected node joined by one newline, the paragraph break a reader expects. Text cut short by `maxLines` or an ellipsis still holds its whole string: a selection that reaches the `…` copies the hidden text too, as a browser does, and never the `…` itself.

Your own code puts text on the clipboard with the same request, `ShellService.copyText`:

<<< @/src/examples/SelectionExample.tsx#copy

## How it is drawn

The selected range is written on each node, and both renderers draw the highlight from the lines they already laid out for the text: find matches first, then the selection, then the glyphs. The colour is the theme's `primary` at 35 per cent opacity. `selectionColor` on the node, or on any container above it, changes it.

## Limits

- **No keyboard selection.** The arrow keys do not extend a canvas selection. Copy, select all and Escape are the whole keyboard surface.
- **A selection cannot cross into a field.** The two are separate. Fields can select across each other in an [editing group](/interaction/building-an-editor).
- **Your app can read the selection, not set it.** `EditingService.selectedText()` says what is highlighted and `EditingService.copy()` copies it, which is how `ContextMenus` offers Copy. There is no selection-changed event for canvas text.

## Next

[Find](/interaction/find) searches the same text instead of dragging across it, and shows its current match as a selection.
