---
description: 'Edit code with CodeEditor: syntax colours, several carets, folding, completion, undo, find and replace, and 100,000 lines that type like ten.'
---

# CodeEditor

`CodeEditor` is an editor for source code: one text, in a monospace
font, with line numbers, colours, several carets and its own undo. The
length of the file does not matter to it. It draws the lines in view, so
a key takes as long in a hundred thousand lines as in ten.

<LiveExample id="codeeditor" height="420" />

<<< @/src/examples/CodeEditorExample.tsx#editor

Type in the function, then press `Mod+/` to comment a line out. Hold Alt
and click to put down a second caret, and type at both. Press the arrow
beside line 4 to fold the function, and type `order.` to see what an
order holds. Open the 100,000 lines, press `Mod+End` and type there.

## The text

The editor keeps the text and reports each change through `onChange`. Give
it a `value` to open a file, and another `value` to open another one:
that replaces the text and its undo history. The text that `onChange`
gave, coming back as `value`, changes nothing, however late it arrives,
so an application may hold the text in its own state and save it over a
network.

The caret and the scroll stay where they were in the new text, which
suits a file read again or put in order by a formatter. To open each file at
its top, with nothing of the last one, give the editor a `key`: the
file's name.

`onChange` is given the whole text, which has to be joined to give it. In
a file of megabytes that is a few milliseconds a key. Leave `onChange`
out there, and read `text` from the editor's handle when it is saved.

```tsx
let editor: CodeEditorHandle | null = null;

<CodeEditor
  value={file.text}
  language={typescriptLanguage}
  editorRef={next => (editor = next)}
  onBlur={() => editor && save(editor.text)}
/>;
```

A file that breaks its lines with a carriage return and a newline is given back the same
way.

## Languages

`typescriptLanguage` (which reads JavaScript and JSX too) and `jsonLanguage` come with
the package. An editor that uses neither does not carry them. For any
other language, write a `CodeLanguage`: a function that is given one
line, and the state the line before it ended in, and names the runs it
finds.

```ts
const ini: CodeLanguage<null> = {
  name: 'INI',
  start: null,
  lineComment: ';',
  tokenize(line, state, token) {
    const key = /^\s*[^=;\s][^=;]*/.exec(line);
    if (line.trimStart().startsWith(';')) {
      token(0, line.length, 'comment');
    } else if (key !== null) {
      token(0, key[0].length, 'property');
      token(key[0].length + 1, line.length, 'string');
    }
    return state;
  }
};
```

The state is whatever carries over a line's end, such as being inside a
comment. Return one that compares equal with `===` when nothing has
changed, a string say, and an edit colours again only the lines it
changed. The lines past the screen are read between frames. A language
that throws is reported once to the console, and the text is drawn
plain.

A language colours text. It does not check it: this version has no error
marks. `words`, the language's own words, is for
[completion](#completion) to offer.

## Folding

An arrow beside a line's number folds the lines it holds behind it, and
a mark at the end of the line opens them again. A line holds the lines
after it that start further in, so any language folds that is set out
with indentation, with nothing to write for it.

What is folded away is still in the text. Find looks through it, and
opens it to show a match. A line that is moved, copied, commented out or
deleted takes what is folded behind it along. A caret is never left in
a fold: whatever puts it there, an undo say, opens the fold.

To open a file folded as it was left, keep `foldedLines` from the
handle, and give each to `fold(line)` when the file is next opened. Set
`folding={false}` to leave the arrows out.

## Completion

Give `completions` a function, and the editor lists what it answers as a
word is typed, after a `.`, and at Ctrl+Space. The arrows move through the
list, Enter or Tab writes the choice, and Escape closes it.

<<< @/src/examples/CodeEditorExample.tsx#completions

`wordCompletions` offers the words within a thousand lines of the caret,
the nearest first, and the language's own. It is a good start, and all a
language with no server may need.

The function is told the `word` so far, the line's text `before` the
caret, and where the caret is. It answers with a list or a promise of
one. It is asked once for each word: the editor narrows the list itself
as the word grows, so a slow server is waited for once and not at every
key. When the caret goes elsewhere first, `signal` is aborted and the
answer is dropped.

| In a `CodeCompletion` | What it is                                                               |
| --------------------- | ------------------------------------------------------------------------ |
| `label`               | What the list shows, and what is typed is matched against                |
| `insert`              | What is written in place of the word. Default the label                  |
| `detail`              | A quieter second part, such as a type                                    |
| `kind`                | What it is, one of the [kinds of run](#colours-and-font), for its colour |

Nothing is listed in a comment or a string until Ctrl+Space asks for it.
`completionTriggers` are the characters that open the list with no word
yet: `completionTriggers=".:"`, say.

## Find and replace

`editor.find` is the text as [find](/interaction/find) searches it. Give
it to `FindService`, put a [FindBar](/components/find-bar) in the
screen, and the bar finds and replaces in the whole file, as the example
does. The bar's count is from its last search, so it does not follow
what is typed while the bar is open.

## Driving it

`editorRef` is handed the editor once it is built, and `null` when it
goes. Offsets count UTF-16 code units, as a string's do, with one for
each line break. `line` and `column` count from 1, as an error message
does.

| On the handle            | What it does                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `text`, `lineCount`      | The text now, and how many lines it is                                                         |
| `selections`, `main`     | Every selection, as `{ anchor, head }`, and the main one                                       |
| `select(selections)`     | Selects one or several, and scrolls to the last                                                |
| `insert(text)`           | Types over every selection                                                                     |
| `edit(changes)`          | Makes `{ from, to, insert }` changes as one step of undo, and keeps the carets in their places |
| `run(command)`           | Does what a key does: `'undo'`, `'toggleComment'`, `'foldAll'`                                 |
| `canUndo`, `canRedo`     | Whether there is a step to take                                                                |
| `positionOf`, `offsetOf` | Between an offset and a line and column                                                        |
| `revealLine(line)`       | Scrolls a line to the middle, and leaves the caret                                             |
| `fold`, `unfold`         | Folds what a line holds, or opens it: `fold(4)`                                                |
| `foldedLines`            | The lines with others folded behind them                                                       |
| `focus()`                | Gives it the keyboard                                                                          |
| `find`                   | The text for `FindService`                                                                     |

## Colours and font

The `codeTokens` theme extension holds the font, its size, the line height and a colour
for each kind of run, one set for light grounds and one for dark. Change
them for the whole application with `withThemeExtension`, as
[Themes and the environment](/appearance/themes-and-the-environment)
shows. The text, the ground and the selection are the theme's own.

A colour that cannot be read on the theme's ground is moved until it
can: to 4.5:1, or 7:1 when the person asked for more contrast.

Give a monospace font. A proportional one works, and is measured rather than counted, which is
slower on long lines.

## Props

| Prop                 | Type                                    | Default   | What it does                                                                         |
| -------------------- | --------------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| `value`              | `string`                                | none      | The text. One the editor did not report opens as another file.                       |
| `defaultValue`       | `string`                                | `''`      | The text to start from, when nothing outside follows it.                             |
| `onChange`           | `(value: string) => void`               | none      | Told the whole text after each change.                                               |
| `onSelectionChange`  | `(change: CodeSelectionChange) => void` | none      | Told every selection, the main one, and the caret's line and column.                 |
| `onBlur`             | `() => void`                            | none      | The editor lost focus.                                                               |
| `language`           | `CodeLanguage`                          | none      | Colours the text, and knows its comments.                                            |
| `label`              | `string`                                | `'Code'`  | Its accessible name. The file's name is a good one.                                  |
| `readOnly`           | `boolean`                               | `false`   | Takes a caret, a selection and a copy, and no change.                                |
| `lineNumbers`        | `boolean`                               | `true`    | Shows them, with the arrows that fold. A press on a number selects its line.         |
| `folding`            | `boolean`                               | `true`    | Lets the lines a line holds be folded behind it.                                     |
| `completions`        | `CodeCompletionSource`                  | none      | What can be written at the caret: `wordCompletions`, or your own.                    |
| `completionTriggers` | `string`                                | `'.'`     | The characters that open the list with no word typed yet.                            |
| `wrap`               | `boolean`                               | `false`   | Breaks lines that do not fit, rather than scrolling sideways.                        |
| `tabSize`            | `number`                                | `2`       | How many columns a tab is drawn, and how many spaces Tab puts in.                    |
| `insertTabs`         | `boolean`                               | `false`   | Tab puts in a tab rather than spaces.                                                |
| `fontSize`           | `number`                                | the theme | The font's size in pixels.                                                           |
| `fontFamily`         | `string`                                | the theme | A monospace font.                                                                    |
| `flush`              | `boolean`                               | `false`   | Drawn as part of the surface it sits in: no border, no ground of its own. Read once. |
| `editorRef`          | `(editor) => void`                      | none      | Receives the handle above, and `null` when the editor goes.                          |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too: the editor needs a
definite height, as any scroll container does. The full list is in the
[API reference](/reference/api).

## Keyboard

`Mod` is Cmd on a Mac and Ctrl elsewhere. The arrows, Home, End and the
word and line steps follow the platform, and Shift extends each of them.

| Key                    | What it does                                                              |
| ---------------------- | ------------------------------------------------------------------------- |
| Tab, Shift+Tab         | Indents and outdents, by the lines when several are selected              |
| Enter                  | A new line, indented as this one and a step more after an opening bracket |
| `Mod+/`                | Comments the lines out, or back in                                        |
| `Mod+]`, `Mod+[`       | Indents and outdents                                                      |
| Alt+Up, Alt+Down       | Moves the lines                                                           |
| Shift+Alt+Up, Down     | Copies the lines                                                          |
| `Mod+Shift+K`          | Deletes the lines                                                         |
| `Mod+D`                | Selects the word, then the next place it stands as well                   |
| `Mod+Alt+Up`, Down     | Adds a caret on the row above or below                                    |
| Alt+click              | Adds a caret there                                                        |
| Ctrl+Space             | Lists what can be written at the caret                                    |
| Ctrl+Shift+`[`, `]`    | Folds the block the caret is in, or opens it. On a Mac, Cmd+Option        |
| Ctrl+Alt+`[`, `]`      | Folds or opens everything, on a Mac too                                   |
| `Mod+Z`, `Mod+Shift+Z` | Undoes and redoes                                                         |
| `Mod+C`, `Mod+X`       | With nothing selected, copies or cuts the whole line                      |
| Escape                 | Back to one caret, then to no selection                                   |
| Escape, then Tab       | Moves on, out of the editor                                               |

Pasting as many lines as there are carets puts one at each. A Mac may
use Ctrl+Space for its input sources, so Option+Escape opens the list there
too.

A browser has uses of its own for some of these: `Mod+D` bookmarks the
page, and on a Mac `Mod+[` goes back to the one before. A render worker
hears a key too late to cancel that, so tell the page which keys are
yours, with `interceptKey` on `createApp`:

```ts
createApp({
  renderWorker: () => new Worker(url),
  interceptKey: event => (event.ctrlKey || event.metaKey) && ['d', '[', ']'].includes(event.key)
});
```

In a desktop window there is no browser in the way.

## What a screen reader hears

| What       | Value                                                             |
| ---------- | ----------------------------------------------------------------- |
| Role       | `textbox`, on the node that takes focus and scrolls               |
| Name       | `label`                                                           |
| How to use | "Tab indents. Escape, then Tab, moves on."                        |
| Text       | The ten lines about the caret, with the caret and the selection   |
| Read only  | the `readonly` state                                              |
| Folding    | "6 lines folded", and "Unfolded", as it is done                   |
| Completion | A `combobox` while the list is up, and the choice the keys are on |

As the caret moves, the reader says the line or the character it moves
to, as in any text box. It is given ten lines at a time, so the command
that reads a whole field reads those ten and not the file. The colours
are not spoken, and neither is how many carets there are.

## The limits

- Between two letters of a right-to-left word, the caret is placed by
  the width of the text before it, so it can stand beside the wrong one.
  The text itself is right.
- With a finger, a drag scrolls and a tap places the caret. Selecting
  takes a mouse or a keyboard.
- A line longer than 5,000 characters is not coloured.
- Up and Down keep to the drawn rows, with wrapping or without.

## When to use something else

- A line or a paragraph of plain text: [TextArea](/components/text-input).
- Formatted text: [RichTextEditor](/components/rich-text-editor).
- Code that is only shown, in a few lines: a `<text>` in a monospace
  font. For more than a screen of it, use this with `readOnly`.
- An editor that works another way:
  [Building an editor](/interaction/building-an-editor) shows the parts
  this one is made of.

## Next

[Slider](/components/slider) sets a number by feel rather than by
typing it.
