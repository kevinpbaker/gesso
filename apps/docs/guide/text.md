---
description: Wrapping, clamping and ellipsis; how a paragraph sizes its box; and why baseline alignment exists.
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

## Styling

Give text a role from the type scale, and a colour from the theme:

```tsx
<text text="Serving bowl" textStyle="title" />
<text text="12 in stock" textStyle="bodySmall" color="textMuted" />
```

The roles are `headline`, `title`, `bodyLarge`, `body`, `bodySmall` and
`label`. A role sets the size, the weight, the line height and the
tracking together, so the screen stays on one scale. Text that names no
role or colour inherits both from the environment, which is why
[light and dark](/guide/appearance) can change every string at once.

When one line must differ from its role, the individual props override
it: `fontSize`, `fontWeight`, `fontFamily`, `lineHeight`,
`letterSpacing`, `textAlign` and `color`.

## Wrapping, clamping, ellipsis

| Prop           | What it does                                                                     |
| -------------- | -------------------------------------------------------------------------------- |
| `textWrap`     | `word` (the default), `char`, or `none`                                          |
| `maxLines`     | Stop after _n_ lines                                                             |
| `textOverflow` | `clip` or `ellipsis`: a line that does not fit is cut at the box, or ends in "…" |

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

## Language

`lang` says which language text is in, as a BCP 47 tag. It is inherited
like the other text props, so it goes on the element that holds the
text in that language, and unset means the page's own (`<html lang>`):

```tsx
<column gap={8}>
  <text text="直角" lang="ja" />
  <text text="直角" lang="zh-Hans" />
  <editabletext value={target} lang="de-CH" spellCheck />
</column>
```

Four things read it:

- **The canvas**, which picks a font's glyph forms per language. This is
  the visible one: Japanese and Chinese share the Han code points, not
  the shapes, so `直` drawn under `ja` and under `zh-Hans` are two
  different glyphs in a font that has both. Both renderers pass it, and
  the WebGPU glyph atlas keeps a cell per language.
- **The hidden field a focused editable types through**, which takes
  `lang` and `dir`. The platform's spellchecker checks against the
  field's language, and some input methods switch to it.
- **The semantics mirror**, so a screen reader reads the text in that
  language's voice.
- **Measuring**: another glyph can be another width, so a change of
  `lang` lays the text out again.

The canvas half needs the engine's own `lang` on a 2D context: Chrome
and Edge have it from 136, Firefox from 151, and Safari does not (as of
2026-11). So on a Mac under Electrobun, which draws in WKWebView, and in
Safari, Han text takes the forms of the page's language whatever
`lang` says. The field and the mirror still get it there. A page that
must draw the right forms in Safari names a font per language, which
works everywhere:

```tsx
<text text="直角" lang="ja" fontFamily="'Hiragino Sans', 'Noto Sans JP', sans-serif" />
<text text="直角" lang="zh-Hans" fontFamily="'PingFang SC', 'Noto Sans SC', sans-serif" />
```

Keep `lang` beside the family even so: the field and the mirror need
it, and the engines that do have it then agree with the font.

## The browser's text size

A person who has set their browser's text size larger than the usual 16
gets every size in the application drawn that much larger: at 20, a
14-pixel label is drawn at 17.5, its line height and letter
spacing with it, and so is every run of a paragraph. The shell reads
the setting when the application starts and again whenever the window
comes back to the front, and the tree is laid out at the new size, as a
page written in `rem` reflows. Boxes keep the sizes they were given, so
text in a fixed-height row can outgrow it; `ShellService.textScale`
says what the scale is, for a layout that wants to make room.

Text that has to fit a shape it does not control, a label inside a
drawn gauge, can keep its written size: `textScale={1}` on any element
holds its subtree at 1. An application that wants none of it passes
`textSize: 'fixed'` to `createApp`, or calls `.textSize('fixed')` on
`createSyncApp`.

## Next

[Rich text](/guide/rich-text) puts bold, italic, code and links inside one
paragraph, which these props cannot do alone.
