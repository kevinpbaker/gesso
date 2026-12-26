---
description: Wrap, clamp and line up text, and predict the size of the box a paragraph fills.
---

# Text

A `<text>` element is measured, broken into lines, and sized by what it
says, and the box around it is decided by that. Text is the input to
most layout decisions, so knowing how a paragraph sizes its box explains
most layout surprises.

Choose a width for the product card below and watch which parts answer:

<LiveExample id="text" height="380" />

<<< @/src/examples/TextExample.tsx#card

The description wraps again and gets taller. The title, clamped to two
lines, does not: it drops what does not fit and ends in an ellipsis. The
price and its stock note stay on one baseline. All three are the same
element with different props.

## Styling text

Give text a role from the theme's [type scale](/appearance/typography)
and a colour from the theme, as the card does with `textStyle="title"`
and `color="textMuted"`. The roles and the props that override one
field of a role are on that page.

## Wrapping, clamping, ellipsis

| Prop           | What it does                                                                     |
| -------------- | -------------------------------------------------------------------------------- |
| `textWrap`     | `word` (the default), `char`, `none`, `break-word` or `anywhere`                 |
| `maxLines`     | Stop after _n_ lines                                                             |
| `textOverflow` | `clip` or `ellipsis`: a line that does not fit is cut at the box, or ends in "…" |

`none` is CSS's `white-space: nowrap`, and `char` is `word-break:
break-all`. `break-word` and `anywhere` wrap as `word` does, but break a
word too wide for a line on its own between its characters, as CSS's
`overflow-wrap` does. `anywhere` also lets a box that sizes to its text
shrink to its widest character, where `break-word` keeps it at its
widest word.

A clamped title is the common case and worth spelling out: `maxLines`
alone truncates, and `textOverflow: 'ellipsis'` is what makes the
truncation legible. Without `textOverflow`, a line wider than its box
runs on past it, as in a browser; `textOverflow: 'clip'` cuts it at the
box's edge, as CSS's `overflow: hidden` with `text-overflow: clip` does.

A line that ends in an ellipsis always keeps its first character. In a
box too narrow for that character and the "…", the box's edge cuts what
does not fit, as in a browser. A box with no width shows nothing.

One line cut with an ellipsis can be written two ways, and they size
their holders differently. `textWrap: 'none'` with `textOverflow:
'ellipsis'` is CSS's `white-space: nowrap` with `text-overflow:
ellipsis`: the text itself shrinks to what its row gives it, but its
min-content is the whole line, so a flex item holding it keeps the line's
width and a row of them overflows. `maxLines: 1` is CSS's line clamp
(`-webkit-line-clamp: 1`): its min-content is its longest word, so the
same row shares its width. The layout conformance cases
`automin/nowrap-ellipsis-*` and `automin/clamped-line-keeps-longest-word`
pin both against Chrome.

A word too long for its line can be broken with a hyphen instead:
[hyphenation](/guide/hyphenation) covers `hyphens` and the languages it
knows.

## Tab stops

A tab in the text (`\t`) reaches the next tab stop, counted from the
start of its line, so short columns line up without a grid:

```tsx
<text text={'Speckled mug\t$18.00\nFog bowl\t$64.00'} tabSize={16} />
```

`tabSize` is how far apart the stops are, in spaces of the text's font,
as CSS `tab-size`; it is 8 unless you set it. A stop nearer than half a
space is passed for the next one, as in a browser. A field takes
`tabSize` too. For columns whose text can be any length, or can wrap, use
a [grid](/layout/grid).

## How a paragraph sizes its box

Width is CSS `fit-content`: given room to choose, a paragraph takes what
it wants up to what it is offered. Two rules follow, and between them
they explain most surprises:

- **A tight bound is authoritative.** Told exactly how wide to be, text
  wraps to that width.
- **A loose bound is available space, not a clamp.** Told "up to this
  much", text takes what it needs, and content that does not fit
  overflows exactly as it would in a browser.

Flex sizing measures each item at its max-content width, then measures
again any item whose width changed. That second pass is what makes a
wrapped paragraph's height right.

## Baseline alignment

`y="baseline"` on a row puts its children on a shared text baseline
rather than on their box edges or centres, which is the only way a
24-pixel price and a 12-pixel note look like they belong on one line:

```tsx
<row gap={8} y="baseline">
  <text text="$64.00" textStyle="headline" />
  <text text="12 in stock" textStyle="bodySmall" color="textMuted" />
</row>
```

Baselines come from the font's own metrics, and a box with no text in it
gets a synthesised one the way CSS specifies, so a badge or an icon can
sit in a baseline-aligned row without falling out of it.

## One measurer

Layout, both renderers and the editing caret all break lines through the
same `layoutParagraph`, so a line cannot wrap in one place for layout and
another for paint, and a caret cannot land between two characters that
the renderer drew somewhere else.

The consequence for you is that text costs measurement. It is memoised
per node and per constraint, so an unchanged paragraph is not measured
again on a later frame, but a screen that re-wraps a thousand
paragraphs on every keystroke is doing real work, and the frame profiler
will say so.

Text you can _edit_, with a caret, a selection and composition from an
IME, is a different subject: see [text editing and
IME](/interaction/text-editing-and-ime) and the
[`TextInput`](/components/text-input) component.

## Language and text size

Two settings change how text draws for one reader. [Text in another
language](/guide/text-language) covers `lang`, which picks glyph forms
and tells spellcheckers and screen readers what the text is in. [The
browser's text size](/access/text-size) covers how a person's larger
text setting reaches every string, and how to hold a label at its
written size.

## Next

[Rich text](/guide/rich-text) puts bold, italic, code and links inside one
paragraph, which these props cannot do alone.
