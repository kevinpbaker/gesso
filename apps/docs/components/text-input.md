---
description: 'The text field and its multiline twin: the value, the validation message, the editing the field arrives with, and what it announces.'
---

# TextInput and TextArea

`TextInput` is one line of text with a name above it and a message under it. `TextArea` is the same component with `multiline` on: one behaviour, and the only difference you see is what Enter does. Use either wherever someone types free text.

<LiveExample id="textinput" height="440" />

<<< @/src/examples/TextInputExample.tsx#fields

Type `amara` into Email: the field turns invalid and shows the error in place of its description, and both go once the address has an `@`. In Message, Enter starts a line; in Email, Enter sends. The order number keeps its own text.

## Props

`TextAreaProps` is `TextInputProps` without `multiline` and `secret`;
everything else on this table is shared.

| Prop           | Type                      | Default | What it does                                                                                                                                            |
| -------------- | ------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`        | `string`                  | none    | The text to show. Supplying it makes the field controlled.                                                                                              |
| `defaultValue` | `string`                  | `''`    | The text to start with, for a field that owns its own value. Supplying both throws, naming the component.                                               |
| `onChange`     | `(value: string) => void` | none    | Called with the whole new text after every edit.                                                                                                        |
| `label`        | `string`                  | `''`    | Drawn above the field and used as its accessible name. An empty label draws nothing.                                                                    |
| `labelHidden`  | `boolean`                 | `false` | The label still names the field but is not drawn: for a search field whose placeholder and place already say what it is.                                |
| `placeholder`  | `string`                  | none    | Drawn in the field while it is empty, and measured: an empty field is at least as wide as its placeholder.                                              |
| `description`  | `string`                  | `''`    | Drawn under the field, and announced after the name. An `error` replaces what is drawn.                                                                 |
| `error`        | `string`                  | `''`    | A non-empty string marks the field `invalid`, turns its border to the `danger` token, and shows this message under it in place of the description.      |
| `disabled`     | `boolean`                 | `false` | Refuses focus, so the field is not a tab stop and takes no edits, and draws the label in the disabled foreground token.                                 |
| `readOnly`     | `boolean`                 | `false` | Takes focus, and allows the caret, selection and copying, but refuses every edit. Announced as `readonly`.                                              |
| `required`     | `boolean`                 | `false` | Announced as `required`. It validates nothing on its own; the message is `error`'s job.                                                                 |
| `multiline`    | `boolean`                 | `false` | Wraps the text instead of scrolling it, raises the field's minimum height from 32 to 72, and hands Enter to the text. `TextArea` sets it, and drops it. |
| `secret`       | `boolean`                 | `false` | A password field. See [Secret fields](#secret-fields).                                                                                                  |
| `spellCheck`   | `boolean`                 | `false` | Whether the browser checks spelling and marks misspelled words. `true` in a `TextArea`.                                                                 |
| `onSubmit`     | `() => void`              | none    | Called on Enter in a single-line field, and on Command-Enter or Control-Enter in a multiline one, where Enter alone is a new line.                      |
| `ref`          | `UiNodeRef`               | none    | Receives the node that _is_ the field, which is what a form focuses and an overlay anchors to, rather than the component's outer column.                |

There are no colour props: the field reads the theme. The [shared layout props](/components/) land on the component's root. In a row, a field shrinks to the space it is given and scrolls or wraps inside, so typing never pushes its neighbours narrower.

## Controlled and uncontrolled

Hand the field `value` and it shows what the application gives it; hand it `defaultValue` and it keeps its own text:

```tsx
<TextInput label="Email" value={email} onChange={next => (email.value = next)} />
<TextInput label="Order number" defaultValue="#4987" />
```

The keystrokes land in the field's own model in the render worker, so the caret never waits for a round trip through your code. `value` is applied whenever it differs from the last string the field took: write every reported value straight back and nothing is disturbed. Two things to know before you transform text in `onChange`:

- Writing a **different** string back resets the field's undo history.
- A field with `value` and no `onChange` keeps what is typed until you hand it a new value. A field only the application may change is `readOnly`.

## What the field brings with it

Editing is what the field's `EditableText` node is, so none of this is yours to write:

- **A caret and a selection.** A press places the caret, Shift extends, a second press selects the word and a third the line.
- **Grapheme steps.** Moves and deletes step by grapheme through `Intl.Segmenter`, so the caret never splits an emoji, and a CJK word is a word.
- **Undo** that takes a run of typing back as one step.
- **IME composition.** The candidate window opens at the caret, and both renderers draw the composition underline.
- **Spelling marks** in a `TextArea`, or wherever `spellCheck` is on: the browser's own, [while the field is edited](/interaction/text-editing-and-ime#spelling).
- **The clipboard.** Copy, cut and paste are the platform's own. Newlines pasted into a single-line field become spaces.
- **Scrolling.** A single-line field scrolls its text to follow the caret; a multiline one wraps, and shows an overlay scrollbar while it scrolls.

There is no `maxLength`, and no drag-and-drop of text. The editing path has been checked by hand in Chrome on Linux; WKWebView and WebView2 have not. [Text editing and IME](/interaction/text-editing-and-ime) covers the node underneath, and [Working with the caret](/components/text-input-caret) covers placing a popup at the caret.

## Secret fields

`secret` makes a password field:

```tsx
<TextInput label="Password" secret value={password} onChange={next => (password.value = next)} />
```

Every character is drawn as a bullet, and `onChange` gets the real text. Copy and cut take nothing; paste works. While the field has focus, the shell edits it through a hidden `<input type="password">`, so the platform treats it as a password: nothing autocorrects or remembers it, and a screen reader calls it a secure text field. The text stays in the render worker, and the semantics record holds only the bullets. A secret field is one line, and Enter calls `onSubmit`.

## Behaviour

The key map is the platform's: on a Mac, Command jumps to the ends of a line and Option steps by word; elsewhere Control does both. "Primary" is Command on a Mac and Control elsewhere.

| Key                       | What it does                                                          |
| ------------------------- | --------------------------------------------------------------------- |
| Left, Right               | Move the caret one grapheme                                           |
| Word modifier, Left/Right | Move it one word                                                      |
| Command, Left/Right       | Move it to the start or end of the visual line (Mac)                  |
| Up, Down                  | Move up or down one visual line, keeping the caret's x                |
| Command, Up/Down          | Move to the start or end of the text (Mac)                            |
| Home, End                 | The start or end of the visual line                                   |
| Control, Home/End         | The start or end of the text                                          |
| Backspace, Delete         | Delete one grapheme back or forward; with the word modifier, one word |
| Command, Backspace        | Delete to the start of the line (Mac)                                 |
| Enter                     | Single line: calls `onSubmit`. Multiline: inserts a newline           |
| Command or Control, Enter | Calls `onSubmit`, in a multiline field as in a single-line one        |
| Primary, A                | Select all                                                            |
| Primary, Z                | Undo; with Shift, redo. Control+Y also redoes off a Mac               |
| Tab                       | Leaves the field. Nothing here captures it, in a `TextArea` either    |

Shift extends the selection on every move. An `onKeyDown` that handles a key first takes it from the field, which is how `onSubmit` takes Enter from the text. In a multiline field Enter is a newline, so `onSubmit` is Command or Control with Enter, as in a chat composer.

- **Screen reader:** the field is a `textbox` named by `label`, described by `description`, with its text as `valueText`. Its states are `invalid` while `error` is not empty, `required` and `readonly`; disabled is a flag of its own. The message under the field carries its own text into the tree.
- **Focus:** a disabled field is not a tab stop. A read-only field takes focus and allows the caret, selection and copying.
- **Small width:** a field is a window on its text. It takes the width it is given, and an empty field is at least as wide as its placeholder.

## When to use something else

- For a quantity, use a [NumberInput](/components/number-input), which parses and steps.
- For a value chosen from a list with typing, use a [Combobox](/components/combobox).
- For formatted text, use a [RichTextEditor](/components/rich-text-editor).

## Next

[RichTextEditor](/components/rich-text-editor) is the field for text with headings, lists and links.
