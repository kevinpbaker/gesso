---
description: 'Edit code with CodeEditor: syntax colours, several carets, undo, wrapping, find and replace, and a file of 100,000 lines that types like a short one.'
---

# CodeEditor

`CodeEditor` is an editor for source code: one text, in a monospace
font, with line numbers, colours, several carets and its own undo. The
length of the file does not matter to it. It draws the lines in view, so
a key takes as long in a hundred thousand lines as in ten.

<LiveExample id="codeeditor" height="420" />

<<< @/src/examples/CodeEditorExample.tsx#editor

Type in the function, then press `Mod+/` to comment a line out. Hold Alt
and click to put down a second caret, and type at both. Open the
100,000 lines, press `Mod+End` and type there.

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

A language colours text. It does not check it: this version has no
completion, no error marks and no folding.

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
| `run(command)`           | Does what a key does: `'undo'`, `'toggleComment'`, `'addCaretBelow'`                           |
| `canUndo`, `canRedo`     | Whether there is a step to take                                                                |
| `positionOf`, `offsetOf` | Between an offset and a line and column                                                        |
| `revealLine(line)`       | Scrolls a line to the middle, and leaves the caret                                             |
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

| Prop                | Type                                    | Default   | What it does                                                                         |
| ------------------- | --------------------------------------- | --------- | ------------------------------------------------------------------------------------ |
| `value`             | `string`                                | none      | The text. One the editor did not report opens as another file.                       |
| `defaultValue`      | `string`                                | `''`      | The text to start from, when nothing outside follows it.                             |
| `onChange`          | `(value: string) => void`               | none      | Told the whole text after each change.                                               |
| `onSelectionChange` | `(change: CodeSelectionChange) => void` | none      | Told every selection, the main one, and the caret's line and column.                 |
| `onBlur`            | `() => void`                            | none      | The editor lost focus.                                                               |
| `language`          | `CodeLanguage`                          | none      | Colours the text, and knows its comments.                                            |
| `label`             | `string`                                | `'Code'`  | Its accessible name. The file's name is a good one.                                  |
| `readOnly`          | `boolean`                               | `false`   | Takes a caret, a selection and a copy, and no change.                                |
| `lineNumbers`       | `boolean`                               | `true`    | Shows them. A press on one selects its line.                                         |
| `wrap`              | `boolean`                               | `false`   | Breaks lines that do not fit, rather than scrolling sideways.                        |
| `tabSize`           | `number`                                | `2`       | How many columns a tab is drawn, and how many spaces Tab puts in.                    |
| `insertTabs`        | `boolean`                               | `false`   | Tab puts in a tab rather than spaces.                                                |
| `fontSize`          | `number`                                | the theme | The font's size in pixels.                                                           |
| `fontFamily`        | `string`                                | the theme | A monospace font.                                                                    |
| `flush`             | `boolean`                               | `false`   | Drawn as part of the surface it sits in: no border, no ground of its own. Read once. |
| `editorRef`         | `(editor) => void`                      | none      | Receives the handle above, and `null` when the editor goes.                          |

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
| `Mod+Z`, `Mod+Shift+Z` | Undoes and redoes                                                         |
| `Mod+C`, `Mod+X`       | With nothing selected, copies or cuts the whole line                      |
| Escape                 | Back to one caret, then to no selection                                   |
| Escape, then Tab       | Moves on, out of the editor                                               |

Pasting as many lines as there are carets puts one at each.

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

| What       | Value                                                           |
| ---------- | --------------------------------------------------------------- |
| Role       | `textbox`, on the node that takes focus and scrolls             |
| Name       | `label`                                                         |
| How to use | "Tab indents. Escape, then Tab, moves on."                      |
| Text       | The ten lines about the caret, with the caret and the selection |
| Read only  | the `readonly` state                                            |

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
