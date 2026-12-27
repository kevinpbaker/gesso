---
description: Build a document editor from many fields that select and edit as one, or a surface such as a code editor that keeps its own text and still gets the keyboard layout, the IME and the clipboard.
---

# Building an editor

One text field holds one run of text. A document editor needs more: many paragraphs that a person selects across as if they were one text, or a surface, such as a code editor, that keeps and draws its own text. Two props cover these. `editingGroup` joins fields into one document. `textInput` gives your own surface what only the platform can give it.

The product description below is three fields in one editing group. Select from the middle of the first paragraph into the second and type: the two paragraphs join.

<LiveExample id="productnotes" height="220" />

<<< @/src/examples/ProductNotesExample.tsx#group

Read [text editing and IME](/interaction/text-editing-and-ime) first: every field in a group is an ordinary `<editabletext>`.

## Fields that select as one

Set `editingGroup` on a container, and the editables inside it select as one text:

| Gesture                             | What it does                                           |
| ----------------------------------- | ------------------------------------------------------ |
| An arrow off the edge of a field    | Moves into the next field; up and down keep the column |
| Shift and an arrow off the edge     | Extends the selection into the next field              |
| A drag out of a field               | Extends the selection across the fields it crosses     |
| Shift and a press in another field  | Extends the selection there                            |
| `Ctrl/Cmd+A`                        | Selects every field in the group                       |
| A plain arrow over such a selection | Collapses it to the side the arrow points to           |
| A press beside or between fields    | Lands in the nearest field, at the nearest place       |
| Tab                                 | Leaves the group                                       |

Every field between the two ends draws its part of the selection, and focus is in the field that holds the moving end. A press on a button or anything else with its own press handler inside the group is left to it.

The group is one tab stop, at its first field, so a document of two hundred paragraphs is one stop to tab to and one to tab past. Tabbing back in lands in the field the person was last in. A focusable node in the group that is not a field, such as a task's checkbox, keeps its own stop. A field that wants Tab for itself, such as a list item that indents, takes it in `onKeyDown` and lets it go when it has no use for it.

## Edits across fields are yours

Typing, Backspace, Delete, Enter, paste and cut over a selection that crosses fields are not applied to any field. They go to `onEdit` with both ends and an `inputType` in the DOM's words:

```ts
interface UiGroupEdit {
  readonly inputType: string; // 'insertText', 'insertParagraph', 'insertFromPaste', 'deleteByCut', ...
  readonly data: string | null;
  readonly html?: string | null; // a paste's HTML, when the clipboard had some
  readonly start: UiTextPosition; // { node, offset }, before `end` in document order
  readonly end: UiTextPosition;
}
```

Only your app knows that joining a heading to the list under it gives a heading. So `onEdit` changes your document, the document changes the fields, and you put the caret back with `EditingService.select(anchor, focus)`, as the example does. A selection inside one field is still that field's, edited as usual.

The group takes these options:

| Option                   | What it does                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| `onEdit(edit)`           | Applies an edit over a selection that crosses fields                                       |
| `onSelectionChange(sel)` | Hears a selection across fields begin, move and end (`null`)                               |
| `copyText(start, end)`   | What copy and cut put on the clipboard. Default: each field's part, joined by newlines     |
| `copyHtml(start, end)`   | HTML put on the clipboard beside the text, so a paste into a document keeps its formatting |

A command over the whole selection, such as bold or indent, listens with `onSelectionChange`, because a key reaches only the focused field, which holds one part. `copyHtml` is also asked for a selection inside one field of the group, and is asked again only when the selection or its text changes.

[RichTextEditor](/components/rich-text-editor) is a full editor built this way.

## A surface that keeps its own text

[CodeEditor](/components/code-editor) is a full one, built on what this section describes. Read on to build another.

A code editor holds a window of a large file, has many carets and draws every line itself. A canvas cannot resolve the keyboard layout, run an IME or reach the clipboard on its own, so give the node `textInput`, a function that says what the shell should mirror while the node has focus:

```tsx
<box
  focusable
  role="textbox"
  label="main.ts"
  textInput={() => ({
    text: lineText, // context for the IME, and what a screen reader reads
    selectionStart: column,
    selectionEnd: column,
    caret: { x: caretX, y: caretY, width: 1, height: lineHeight }, // in the node's coordinates
    clipboard: selectedText || lineText + '\n', // what copy and cut take
    select: (start, end) => moveCaret(start, end) // a phone's keyboard moved it, with no key
  })}
  onKeyDown={event => {
    if (isCommand(event)) {
      run(event);
      event.preventDefault(); // its text, if any, is dropped too
    }
  }}
  onBeforeInput={event => event.data !== null && insert(event.data)}
  onCompositionUpdate={event => drawComposition(event.text, event.caret)}
  onCompositionEnd={event => commit(event.text)}
  onPaste={event => {
    insert(event.text);
    event.preventDefault();
  }}
/>
```

| Event                                                           | What it carries                                                                                                  |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `onBeforeInput`                                                 | Typed text (`insertText`), dictation, a correction, `deleteByCut`, or a phone's delete (`deleteContentBackward`) |
| `onCompositionStart`, `onCompositionUpdate`, `onCompositionEnd` | The IME's text and its caret, then what it committed                                                             |
| `onPaste`                                                       | The clipboard's text and HTML                                                                                    |

Nothing is applied for you. The function is called on every frame the surface has focus, so it should return what you already know, not compute it. `clipboard` is what copy and cut take when that is not the selected part of `text`: a whole line with nothing selected, or several selections joined. A surface that loses focus with a composition open hears it committed, as a browser commits one.

A phone's keyboard may press no key you can name. On Android, Backspace reaches the surface as `deleteContentBackward`, with `replaces` when it took more than the character before the caret, and not as a key. `select` is told where the caret or the selection went when a finger slides along the space bar, in offsets into `text`; without it the surface's caret stays where it was.

What the surface draws is not in the semantics tree. The shell's hidden field is what a screen reader reads, and its value is the `text` you mirror, so mirror what matters, such as the caret's line, and give the node a `role` and a `label`.

## Next

[Selection](/interaction/selection) lets a person select and copy text that is not in any field.
