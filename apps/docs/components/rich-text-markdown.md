---
description: 'How RichTextEditor holds each piece of markdown, shows its source, and what it copies and pastes.'
---

# Markdown in the editor

The [RichTextEditor](/components/rich-text-editor) keeps markdown, not
a document format of its own. Each piece of the markdown becomes a
block or a styled run, and what fits neither stays as its exact source.
This page says what the editor does with each piece, how to see and
edit the source, and what the clipboard carries.

<LiveExample id="richtextmarkdown" height="440" />

<<< @/src/examples/RichTextMarkdownExample.tsx#markdown

The heading, the bold words and the tasks are blocks and runs. The
table is one block that shows its source. Press **Markdown** above the
editor and the document is the same string it was loaded from.

## What the editor holds

The document is parsed as CommonMark with the GitHub extensions, by
micromark, and flattened into a list of blocks. Each block is edited in
a field of its own, styled with runs over its inline source, so
`**bold**` is still `**bold**` in the text and the asterisks are hidden
runs the caret steps over.

| Construct                                 | How the editor holds it                                      | Typed at the start of a line |
| ----------------------------------------- | ------------------------------------------------------------ | ---------------------------- |
| Paragraph                                 | A block                                                      |                              |
| Heading, levels 1 to 6                    | A block                                                      | `# ` to `###### `            |
| Bulleted list item, nested                | A block at a depth                                           | `- `, `* ` or `+ `           |
| Numbered list item, nested                | A block at a depth, renumbered when the list was in order    | `1. ` or `1) `               |
| Task item                                 | A block with a box to tick                                   | `[ ] ` or `[x] `             |
| Quote                                     | A block                                                      | `> `                         |
| Fenced code, with a language              | A block in a monospaced face, with no formatting             | ` ``` ` or `~~~`             |
| Thematic break                            | A divider, with an empty paragraph after it                  | `---`, `***` or `___`        |
| Bold, italic, strikethrough, inline code  | Styled runs, markers hidden                                  |                              |
| Link, `[text](url)`                       | An underlined run in `controlAccent`                         |                              |
| A source's token: a mention, a key, a tag | A chip                                                       |                              |
| Anything else                             | A block holding its exact source, shown and saved as written |                              |

"Anything else" is a table, raw HTML, a link reference definition, a
list item holding two paragraphs or a code block, and whatever else
does not fit the shape of a block. It stays editable as its source and
is never rewritten unless it is edited.

Saving writes an unedited block from the source it came from, so a
document nobody touched is the same string, and only an edited block is
written fresh. A spec loads and saves every example in the CommonMark
spec to hold it to that.

## The source view

The Markdown button above the editor, or Mod+Shift+M, swaps the
formatted document for its markdown in one field, with the caret on the
same character. Edits there are read back as blocks when you switch
back, as one step undo takes back. The button is named for its editor,
"View the markdown of" and the `label`, so two editors on one page do
not sound the same.

## Clipboard

A copy puts the selection on the clipboard twice: as markdown text, and
as HTML rendered from that same markdown, so pasting into a document or
an email keeps the headings and bold instead of showing asterisks. Part
of one block's text is copied as text, not as the block: a word from a
heading pastes as a word. Code is copied as typed. Raw HTML in the
markdown is escaped in the HTML copy.

A paste that carries HTML, from another tab or a document, is converted
to markdown: headings, lists, task lists, links, emphasis, code and
tables. The converter is loaded the first time it is needed, so an
editor nobody pastes HTML into never loads it. Plain text is taken as
markdown already. A paste that makes blocks is spliced in as a document
editor does it; a single plain line is left to the field, as typed text.

## Theming

The editor is a field, so its frame is a field's: `controlBorder` around
a `controlBackground` fill, with the blocks' text in
`controlForeground`. Links and chips are `controlAccent`, as a
[Link](/components/link) is, and a task's box is drawn as a
[Checkbox](/components/checkbox) is. The menus are `surface` with a
`border`, the highlighted row `controlBackgroundHovered`, as in
Combobox. Code, quotes and dividers use `surface`, `textMuted` and
`border`.

## Next

<a id="richtextview"></a>[RichTextView](/components/rich-text-view)
draws the markdown this editor saves, read-only, such as a comment
under a conversation.
