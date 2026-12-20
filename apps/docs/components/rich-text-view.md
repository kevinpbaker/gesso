---
description: 'RichTextView: draw saved markdown read-only, such as a comment or a note, with mentions as chips.'
---

# RichTextView

`RichTextView` draws markdown read-only. It uses the same block parser and inline styles as [RichTextEditor](/components/rich-text-editor), without the markers the editor keeps, so a saved comment reads as formatted text. Use it wherever the app shows markdown that someone wrote in an editor.

<LiveExample id="richtextview" height="460" />

<<< @/src/examples/RichTextViewExample.tsx#view

Each note is the markdown its editor saved. The bold words, the list, the tasks, the link and the `@luca` mention are drawn without a `**`, a `- [x]` or a bracket in sight.

## What it draws

Each block of the markdown is a line or a box, in the page's own colours:

| Markdown                                 | Drawn as                                                                                     |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| Paragraph                                | Text in `text`                                                                               |
| Heading, levels 1 to 6                   | Bold text, from 22 down to 14 logical pixels                                                 |
| Bulleted, numbered and task items        | A marker in `textMuted` (a bullet, the number, or ☐ and ☑), then the text, indented by depth |
| Quote                                    | The text beside a bar in `border`                                                            |
| Fenced code, and anything else           | Its source in a monospaced face, on `surface`                                                |
| Thematic break                           | A line in `border`                                                                           |
| Bold, italic, strikethrough, inline code | Styled runs                                                                                  |
| Link                                     | An underlined run in `controlAccent`                                                         |
| A source's token: a mention, a tag       | A chip in `controlAccent`                                                                    |

"Anything else" is what the editor holds as source, such as a table or raw HTML: the view shows it as written, so nothing in it is lost or rewritten.

## Mentions and tags

A mention is a chip only when the view knows what a mention looks like. Pass the same `completions` the editor was given, and the view reads their tokens, such as `@` and a handle, to draw each one as the chip it was in the editor. Without them, `@luca` is plain text. The view reads only the tokens, so it never opens a menu or looks a name up. [Mentions, tags and slash commands](/components/rich-text-completions) builds the sources.

## Props

| Prop          | Type                                  | Default  | What it does                                                                               |
| ------------- | ------------------------------------- | -------- | ------------------------------------------------------------------------------------------ |
| `value`       | `string`                              | required | The markdown to draw.                                                                      |
| `completions` | `readonly RichTextCompletionSource[]` | none     | The sources the text was written with. Only their tokens are read, so a mention is a chip. |

It takes the layout props too, such as `flexGrow` and `width`.

## Behaviour

- **Nothing in it is a control.** It takes no focus, and a task's box is a glyph, not a checkbox: nothing in it can be pressed. A link is drawn as one but does not navigate. Put a [Link](/components/link) beside the view for a place the reader must be able to go.
- **A screen reader** reads each block's text in order, without the markers.
- **At a small width** paragraphs and list items wrap, and a long list item keeps its indent.
- **Sizes are its own.** It draws body text at 14 logical pixels and headings from 22 down, rather than the `textStyle` around it.

## When to use something else

- To let the reader change the markdown, use [RichTextEditor](/components/rich-text-editor).
- For one line or a paragraph with no markdown in it, use `text` with a `textStyle`.
- A table in the view is its source, so a document built on tables, such as a price list, reads better drawn with [DataTable](/components/data-table).

## Next

[Slider](/components/slider) picks a number by dragging, the next input in the list.
