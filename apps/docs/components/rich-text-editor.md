---
description: 'RichTextEditor: markdown edited as formatted text, kept as the markdown string your app stores.'
---

# RichTextEditor

Markdown, edited as formatted text. Use it where someone writes more
than a line and you keep the result as markdown: a product
description, a note on an order, a comment. Bold is drawn bold, a
heading is drawn as a heading and a task has a box to tick, while what
your app stores is the markdown text. A document nobody edited is
written back byte for byte.

<LiveExample id="richtexteditor" height="560" />

<<< @/src/examples/RichTextEditorExample.tsx#editor

Click at the end of the first paragraph, press Enter and type `/quo`,
then Enter: the empty line becomes a quote, and Save turns on. Press
Mod+Z until the quote is gone, and Save turns off again, because the
document is once more the exact string it was loaded with. The
Markdown button above the editor shows that string.

## Filling its space or fitting its text

By default the editor fills the height it is given and scrolls inside
it, as in the example, where `flexGrow={1}` gives it the rest of the
column. Give it a height one way or another: a `height`, or a
`flexGrow` in a column that has one.

With `fit`, it grows with its content instead, as a comment box or a
short note does, and the page scrolls around it:

```tsx
<RichTextEditor label="Note on order #4987" fit onSubmit={sendNote} />
```

With `completions`, `@` or `#` opens a list of suggestions your app
supplies: see [Mentions, tags and slash commands](/components/rich-text-completions).

## Props

| Prop            | Type                                  | Default                    | What it does                                                                                                   |
| --------------- | ------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `value`         | `string`                              | none                       | The markdown being edited, when the application holds it. See [the value](#the-value) for how it is followed.  |
| `defaultValue`  | `string`                              | `''`                       | The markdown to start from, when nothing outside follows the document.                                         |
| `onChange`      | `(markdown: string) => void`          | none                       | Called with the whole document as markdown after every change.                                                 |
| `label`         | `string`                              | `'Document'`               | The editor's name, read before its blocks. It also names the markdown button.                                  |
| `placeholder`   | `string`                              | none                       | Shown while the document is empty.                                                                             |
| `fit`           | `boolean`                             | `false`                    | Grows with its content instead of filling its container and scrolling inside it: a comment box, a description. |
| `onSubmit`      | `() => void`                          | none                       | Called on Mod+Enter from anywhere in the editor: sending a comment.                                            |
| `onBlur`        | `() => void`                          | none                       | Called when focus leaves the editor, having been in it: the moment to save.                                    |
| `completions`   | `readonly RichTextCompletionSource[]` | `[]`                       | What can be completed as it is typed, and how it is drawn afterwards. Read when the editor mounts.             |
| `slashCommands` | `readonly RichTextSlashCommand[]`     | `RICH_TEXT_SLASH_COMMANDS` | The slash menu's commands, in their order. Read when the editor mounts.                                        |
| `showSource`    | `boolean`                             | `false`                    | Shows the stored markdown beside the editor as it changes, for a demonstration or a spec.                      |

It also takes the [layout props](/components/#layout-is-yours) and
`rootModifiers`, applied to its root.

There is no `disabled` or `readOnly`. A document that is only read is
[RichTextView](/components/rich-text-view).
`completions` and `slashCommands` are read once, when the editor
mounts, so a page that needs different sources builds a new editor.

## The value

The editor is not controlled the way other controls are. A checkbox
shows what it is handed and waits for your app to write the change
back. A document is many fields, a caret and an undo history, and rebuilding it
from a string on every keystroke would lose all three, so the editor
keeps its own document, applies each edit at once, and reports the
result through `onChange` without waiting for it.

What it does with `value` after that:

- **Its own markdown coming back** (the string `onChange` last reported)
  is recognised and changes nothing. The caret stays and undo still
  works, which is what happens in the example above, where the state is
  written on every change and handed straight back.
- **A different string** replaces the document and clears its undo
  history, as loading another document does.
- **An older string** is a different string. A value that lags behind
  the typing, such as one saved to a server and echoed back a second
  later, replaces what was typed since. Pass back what `onChange` gave,
  or a document from somewhere else, never a stale one.

Given both `value` and `defaultValue`, `value` wins; the editor does not
throw as other controls do.

## Behaviour

Each block is a field, and the blocks are one editing group, so the
arrows cross from one to the next as if the document were one field.

| Key                            | What it does                                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| `Mod+B`, `Mod+I`               | Bold, italic, over the selection, including one across blocks; again takes it off               |
| `Mod+E`                        | Inline code                                                                                     |
| `Mod+Shift+X`                  | Strikethrough                                                                                   |
| `Mod+K`                        | A link around the selection, with the caret where the address goes                              |
| `Enter`                        | Splits the block; a list continues. In an empty list item, leaves the list                      |
| `Backspace` at a block's start | Outdents a nested item, turns any other block into a paragraph, then joins it to the one before |
| `Tab`, `Shift+Tab`             | Indents or outdents a list item. Where nothing changes, moves on as Tab does                    |
| `Escape`, then `Tab`           | Leaves the editor, wherever the caret is                                                        |
| `Mod+Z`                        | Undo                                                                                            |
| `Mod+Shift+Z`, `Mod+Y`         | Redo                                                                                            |
| `Mod+Shift+M`                  | Switches between the formatted document and its markdown                                        |
| `Mod+Enter`                    | Calls `onSubmit`                                                                                |

Undo is the document's, not each field's. Typing is grouped into steps,
a markdown shortcut is its own step after the typing that triggered it
(so undo straight after `# ` became a heading gives back the `# `), and
a pick from a list is one step, so undo gives back `@gr`.

The editor's keys never reach the application's shortcut registry. For
a page that lists its shortcuts, `richTextShortcuts(completions, submit)`
returns the editor's own as `{ keys, label }` entries, each source's
`shortcut` after the slash line. `submit` names what Mod+Enter does
there, default "Submit", and `null` leaves that line out.

While the slash menu or a completion list is open, it takes the
arrows, Enter, Tab and Escape first; those keys are on
[their own page](/components/rich-text-completions#keys-while-a-list-is-open).

**Focus.** Tab moves into the editor. Inside it, Tab indents a list
item, so Escape and then Tab is the way out, wherever the caret is.
`onBlur` fires when focus leaves the editor, having been in it, which
is the moment to save.

**Screen readers.** The editor is a `region` named by `label`, described as "Tab indents a
list item. Escape, then Tab, moves on.", because Tab does something
else here than everywhere around it. Each block is a `textbox` named for
what it is: "Paragraph", "Heading level 2", "List item", "Task, done",
"Quote", "Code block", or "Markdown, as written" for a block it keeps as
source. A task's box is a `checkbox` named by the task's own text and marked
`checked` when ticked, so a checklist sounds like one. The hidden markers are still in
each field's text, so a screen reader reading a block hears `**bold**`
with its asterisks, the known limitation
[hidden runs](/guide/rich-text#hidden-runs) describes.

**Spelling.** The browser marks misspelled words
[in the block being edited](/interaction/text-editing-and-ime#spelling),
if all of it is in one font and weight: a block with a bold word or a
link's hidden markdown shows none.

**Small widths.** Each block wraps its text at the editor's width, so
the example works at 340 px wide.

## When to use something else

- For a line or a paragraph of plain text, with no formatting,
  [TextArea](/components/text-input) is lighter.
- For source code, use [CodeEditor](/components/code-editor).
- To show markdown without editing it, use
  [RichTextView](/components/rich-text-view), which
  draws it with the same parser.

## Next

[Mentions, tags and slash commands](/components/rich-text-completions)
adds suggestions to the editor, as a support team does when it
mentions a teammate in a note.
