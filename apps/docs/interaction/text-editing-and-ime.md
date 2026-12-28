---
description: Build a text field from the editable node, vet each edit before it lands, and know what the caret, the keymap, an IME and the platform each do.
---

# Text editing and IME

`<editabletext>` is the node under every text field. It keeps its own text, caret, selection and undo history, takes typing, pasting and an IME's composition, and reports each change. [TextInput](/components/text-input) wraps it with a label, a message and the theme: use the component first, and the node when you build a control the library does not have.

The recipient field below is a bare editable. The label under it is redrawn from each `onInput`. Type a digit and nothing happens: `onBeforeInput` refuses it, and a pasted digit meets the same rule.

<LiveExample id="editing" height="220" />

<<< @/src/examples/EditingExample.tsx#field

## The node

An editable takes the common props and `value`, `placeholder`, `multiline`, `readOnly`, `secret`, `inputMode`, `spellCheck`, `textWrap`, `verticalAlign`, `caretColor`, `selectionColor` and `placeholderColor`. The three colours come from the theme when you leave them out.

| Prop        | What it does                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------- |
| `multiline` | Wraps and takes Enter, like a `<textarea>`. Without it, one line that scrolls sideways         |
| `readOnly`  | Takes focus, a caret, a selection and copy, and refuses every edit                             |
| `disabled`  | Stronger: the node takes no press, no focus and no keys                                        |
| `secret`    | A password field: each character is drawn as a bullet, and copy and cut take nothing           |
| `inputMode` | Which on-screen keyboard a phone shows: `'numeric'`, `'email'`, `'tel'` and the rest of HTML's |

The text lives in a model on the node, not in `value`. A keystroke lands in the model before any cell is written, and layout, paint and the caret read it from there. `value` still wins whenever it changes: write each reported value back, as the example does, and the field is controlled without the caret moving. Never write, and the person's text is left alone.

## Vetting an edit

Every change passes through two events.

**`onBeforeInput`** runs first. `preventDefault()` drops the edit. It carries the DOM's `inputType`, whether the edit came from a key, a paste or a screen reader:

| `inputType`                                       | Where it comes from                                           |
| ------------------------------------------------- | ------------------------------------------------------------- |
| `insertText`                                      | Typing                                                        |
| `insertReplacementText`                           | An autocorrection, or a screen reader setting the whole value |
| `insertFromPaste`                                 | A paste, with the clipboard's HTML as `html`                  |
| `insertLineBreak`, `insertParagraph`              | Enter in a multiline field                                    |
| `deleteContentBackward`, `deleteContentForward`   | Backspace and Delete                                          |
| `deleteWordBackward`, `deleteWordForward`         | The same by word                                              |
| `deleteSoftLineBackward`, `deleteSoftLineForward` | Deleting to the end of a line                                 |
| `historyUndo`, `historyRedo`                      | Undo and redo                                                 |

`data` is the text an insertion carries, or `null`. When it replaces something other than the selection, as an autocorrection replaces a word the caret has left, `replaces` says what: the word's `start`, `end` and `text`. One rule on `data` covers typing, pasting and a screen reader, which is why the example needs one condition, not three.

**`onInput`** runs after the text changed. It carries the new `value`, `selectionStart` and `selectionEnd`, and it bubbles, so a form can hear all its fields in one handler. An edit that changed nothing reports nothing. **`onSelectionChange`** hears the caret move without the text changing.

To keep your own undo history, cancel `historyUndo` and `historyRedo` in `onBeforeInput` and apply your own. The field clears its own history when `value` changes from outside, because it never typed that text.

## The caret and the selection

| Gesture                      | What it does                                |
| ---------------------------- | ------------------------------------------- |
| A press                      | Places the caret where you pressed          |
| Shift and a press            | Extends the selection to the press          |
| A second press within 500 ms | Selects the word                            |
| A third press                | Selects the line                            |
| A drag after any of them     | Extends the selection from where it started |

A finger that lands on the selection leaves it until it lifts or moves on, because a hold there [asks for the menu](/components/context-menus) that copies it.

Moves and deletes step by grapheme with `Intl.Segmenter`, so the caret never splits an emoji, and the same segmenter finds words, so a word in Chinese or Japanese is a word. The caret's position comes from the same paragraph layout the renderers draw, so it cannot land between two characters drawn somewhere else.

The caret blinks 530 ms on and 530 ms off from the last activity. Nothing is scheduled while no field has focus, while a composition is open, or while the page is hidden. Typing, a run of backspaces and a whole composition are each one undo step, and a press ends the run.

Runs marked `hidden` or `atomic` change how the caret moves through [rich text](/guide/rich-text#hidden-runs). Mixed-direction text follows the bidirectional algorithm: see [right to left](/layout/right-to-left).

## The keymap

A key that reaches a focused editable, and that no handler took, becomes a command from one keymap: a **move** or a **delete** by grapheme, word, line or document, a **newline**, **select all**, **undo**, **redo**, or an **insert**. The map follows the platform: on a Mac, Command jumps to the ends of a line and Option steps by word; elsewhere, Control does both. [TextInput's keyboard table](/components/text-input) lists it key by key.

- **Editing is a default.** Your handlers run first, and a key one of them marks with `preventDefault()` never reaches the keymap. That is how a field's `onSubmit` takes Enter.
- **Enter in a single-line field is yours.** The field declines it, so the key goes on to your handlers.

## Composition from an IME

A key is not a character. The keyboard layout decides which character a key types, dead keys combine across presses, and an IME builds a word over several keys before it commits it. Only a focused DOM element on the main thread can resolve that, and in a worker app the caret is in the render worker.

So the shell keeps a hidden `<textarea>`. While an editable has focus, the textarea takes DOM focus and sits at the caret, so the IME's candidate window opens beside the text. It forwards text and the composition to the runtime, cancels its own edits so it never becomes a second copy of the text, and mirrors the field's text so copy and the IME's context are right. In a field that checks [spelling](#spelling) it lies over the whole field between compositions.

While a composition is open:

- the composing text is in the model, and both renderers underline it;
- the caret holds still;
- keys that belong to the IME, such as the arrows through candidates and the Enter that commits one, go only to the IME;
- nothing is reported to your app until the commit, which lands as one undo step.

A committed composition raises no `onBeforeInput`. Vet IME text in `onInput` if it matters.

A key you cancel in `onKeyDown` keeps its text out, as in a browser: cancel Option+Z on a Mac and no Ω is typed. `event.textFollows` says whether a key will type text at all.

## A phone's keyboard

A phone's keyboard edits text without saying which key it was. The shell reads what it did to the hidden `<textarea>` instead:

- **Backspace on Android** arrives as a key with no name and then a delete. The field deletes one character, or what the keyboard took when it took more, as a held key does. It is a `deleteContentBackward` in `onBeforeInput`, and `onKeyDown` hears nothing.
- **Sliding along the space bar** moves the caret in the `<textarea>` with no key and no input. On a device whose main pointer is a finger, the field's caret follows it.

So do not wait for the Backspace key in `onKeyDown` to learn that text was deleted: `onBeforeInput` and `onInput` hear it from every keyboard.

## Spelling

`spellCheck` has the browser check what is typed and mark the misspelled words, in the language of [`lang`](/guide/text-language). It is off unless you set it, and on in a [TextArea](/components/text-input).

No browser tells a page which words it finds misspelled. So while a field with `spellCheck` is edited, the shell lays its `<textarea>` over the field with the same text in the same font, see-through, and the browser's own marks show under the words drawn on the canvas. That gives them limits:

- Only the field being edited has marks. They go when it loses focus.
- Chrome and Edge check when something is typed: a field that opens with text has its marks from the first key, and a word you go back and change has its mark with the next one.
- A field whose runs differ in font, size or weight has none, nor has one turned at an angle or longer than 20,000 characters.
- With a finger, the phone's keyboard marks and corrects words itself.
- There is no menu of suggestions: a right-click is your app's.

## What the platform still owns

- **The keyboard layout, dead keys and the IME**, for the reason above.
- **The clipboard.** Copy, cut and paste run on the main thread against the runtime's text, because only a user gesture there can reach the clipboard. A line break pasted into a single-line field becomes a space. To put text on the clipboard yourself, call `ShellService.copyText`.
- **The soft keyboard.** A phone raises it only for focus that a gesture caused. The shell takes focus again from the `pointerup` of the press that started editing.

## A field is a window on its text

A field shrinks to the space it is given and passes no minimum width up to its parent, so a row does not squeeze its other children as you type. The text scrolls inside the field to follow the caret, and the wheel scrolls it without moving the caret. A multiline field shows an overlay scrollbar while it scrolls. A finger on a field places the caret: it does not pan the text.

An editable is a `textbox` to a screen reader. Its `label` is its name, and its text is its value, hidden runs included.

## Editors

Two props are for editors that one field cannot hold. `editingGroup` makes many fields, one per paragraph, select and edit as one document. `textInput` gives a surface that keeps its own text, such as a code editor, the keyboard layout, the IME and the clipboard. [Building an editor](/interaction/building-an-editor) covers both.

## Limits

- There is no `maxLength` and no drag and drop of text. Refuse long insertions in `onBeforeInput`.
- A drag after a double click extends by character, not by whole words.
- The soft keyboard path is checked against a simulated DOM, and against synthetic touch and events in desktop browsers, not on a phone.

## Next

[Selection](/interaction/selection) lets a person select and copy text that is not in a field.
