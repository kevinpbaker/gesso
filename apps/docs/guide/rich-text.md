---
description: 'Put bold, italic, code, colour, underline and links inside one paragraph, as runs of a single text element.'
---

# Rich text

A `<text>` element takes either a string or a list of runs. A run is a
stretch of the paragraph with its own style: a word in bold, a phrase in
italic, a code in a monospaced face, a link the reader can press. The
paragraph breaks its lines from all of its runs together.

<LiveExample id="richtext" height="440" />

That care guide is four `<text>` elements: no component, and no node per
word. Runs are enough to read markdown. To edit it, use
[RichTextEditor](/components/rich-text-editor), which is built from the
same runs.

## Runs

`spans` replaces `text`. Each run carries its own text and the style
fields it overrides. A field it does not set comes from the element, and
the element's from its environment.

```tsx
<text
  spans={[
    { text: 'Fired to ' },
    { text: 'cone 6', fontWeight: 700 },
    { text: ', so it is safe in the oven. See the ' },
    { text: 'glaze guide', color: 'primary', textDecoration: 'underline', link: { href: '/glazes' } },
    { text: '.' }
  ]}
/>
```

| Field                                       | What it changes                                    |
| ------------------------------------------- | -------------------------------------------------- |
| `fontFamily`, `fontSize`, `fontWeight`      | The face the run is measured and drawn in          |
| `fontStyle`                                 | `normal`, `italic` or `oblique`                    |
| `fontStretch`, `fontVariant`, `fontKerning` | The width axis, small caps, and the font's kerning |
| `fontVariantNumeric`                        | `tabular-nums` for digits of one width             |
| `letterSpacing`                             | Tracking, for this run only                        |
| `hidden`                                    | Keeps the run in the text but draws nothing for it |
| `color`, `backgroundColor`                  | A value or a theme token, resolved per run         |
| `backgroundRadius`, `backgroundPadding`     | Round the background and grow it past the run      |
| `textDecoration`                            | `underline`, `line-through`, or both               |
| `textDecorationStyle`                       | `solid`, `wavy`, `dotted` or `dashed`              |
| `textDecorationColor`                       | The lines' own colour, a value or a theme token    |
| `link`                                      | Makes the run pressable; see below                 |

The ten fields in the first six rows change how wide the run measures,
so a change to one lays the paragraph out again. A run that changed only
its colour, its background or its decoration is repainted from the lines
that layout already found.

## One string, whatever the runs

**The runs' texts, joined, are the paragraph.** An offset into it means
the same thing to every layer:

- the line breaker measures each run in its own font and breaks the
  line from all of them,
- a selection crosses a run boundary without noticing one,
- find-in-page matches text that starts in one run and ends in another,
- and the accessibility mirror reads the paragraph as prose.

A run is a shape of a paragraph, not a node inside it, which is why none
of that needs a second tree.

## Inline links

A run with a `link` is pressable. It shows a pointer cursor, lights up
under the pointer with a wash of its own colour and an underline, and
runs `onClick` when a press is released where it landed. A press that
drags selects instead, as it does on a page.

```tsx
{ text: 'here', color: 'primary', link: { href: '/returns', onClick: openReturns, label: 'the returns policy' } }
```

`label` names the run for a screen reader when its own words do not:
"here" and "read more" mean nothing out of context. `href` is for the
application's own use, and the runtime never navigates to it. The care
guide above passes each link's `href` to `ShellService.openUrl`, because
a worker has no window to open.

In the accessibility mirror the paragraph becomes a `paragraph` whose
children are the prose and the links in reading order, so a screen
reader reaches each link as it would on a page.

## Review marks and chips

`textDecorationStyle` draws the line `wavy`, `dotted` or `dashed`, and
`textDecorationColor` gives it its own colour. Both are paint only, so
marking a misspelling or a review comment costs a repaint and no layout:

```tsx
{ text: 'Teh', textDecoration: 'underline', textDecorationStyle: 'wavy', textDecorationColor: 'danger' }
```

A pattern is laid from the paragraph's edge, so two marked runs side by
side continue one pattern. A canvas cannot read a font's underline
metrics, so the line is placed from the font size.

`backgroundRadius` and `backgroundPadding` turn a run's background into
a chip. Padding is one number, or `{ x, y }`; a negative value shrinks
the chip inside a tall line. Padding moves nothing: the run is measured,
broken and hit as before, so leave a space beside a chip or its padding
overlaps the next character. Padding is held to 8 pixels. A run broken
across two lines is two chips, as CSS's `box-decoration-break: clone`
draws it.

## A markdown document

The example is a markdown reader in about sixty lines. Blocks become elements
and inline markers become runs:

<<< @/src/examples/RichTextExample.tsx#blocks

The document is one element per block. A heading differs from a
paragraph only in its role from the type scale:

<<< @/src/examples/RichTextExample.tsx#document

## The line box

A run takes the paragraph's line height as a length. A run smaller than
the paragraph does not change the line, and a run larger than it grows
the line around its own box, as CSS does.

Gesso differs from a browser in one way: **every line of a paragraph
gets the tallest line's box**, so a paragraph is its line count times one
line height. Keep a run's size close to its paragraph's and the two
agree exactly. The fixture `runs/a-taller-run-grows-only-its-own-line`
pins the difference.

## Runs in a field

`<editabletext>` takes `spans` too, with a narrower meaning. A `<text>`
gets its paragraph from its runs. A field's paragraph is what the person
is typing, so its runs only describe that text:

```tsx
<editabletext
  value={formula}
  spans={[{ text: '=' }, { text: 'A1', color: 'primary' }, { text: '+' }, { text: 'B2', color: 'danger' }]}
/>
```

**The runs' texts, joined, must equal `value`.** When they do not, the
field draws its text plainly and ignores them. Every offset a field uses
(the caret, the selection, the hit test) is an offset into `value`, so
runs that describe another string would put glyphs where the caret does
not agree with them. One frame of plain text while the application
catches up is the better failure.

### Hidden runs

A run with `hidden: true` stays in the text and leaves the picture: it
takes no room and neither renderer draws it. Its characters keep their
offsets, so selection, copy, find-in-page and undo still see them. This
is how a markdown editor shows `**bold**` as a bold word while the
asterisks stay in the string.

```tsx
<editabletext
  value="**Fog** bowl"
  spans={[
    { text: '**', hidden: true },
    { text: 'Fog', fontWeight: 700 },
    { text: '**', hidden: true },
    { text: ' bowl' }
  ]}
/>
```

In a field, each stretch of hidden text (runs that touch count as one)
is a unit the caret cannot stop inside, so every key moves something you
can see:

| Input                | What it does near hidden text                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| Left and Right       | Cross one visible character or word and the hidden text in the way, stopping on the near side of it   |
| Backspace and Delete | Remove the visible character or word and keep hidden text at either end; a selection goes as selected |
| A press              | Lands before or after the hidden text by which side of the boundary it hit                            |
| A double click       | Selects the word as drawn, with hidden text inside the word and not round it                          |
| The selection        | Is highlighted without the hidden text; a copy still includes it                                      |
| An offset you set    | Is kept, even inside hidden text; the next move steps out                                             |
| An IME               | Composes at the caret, joins the visible run it is typed into, and is never hidden                    |

The accessibility mirror and the editing proxy still have the whole
text, so a screen reader hears the asterisks. That is a known
limitation.

### Atomic runs

A run with `atomic: true` is drawn like any other, but in a field the
caret treats it as one character. It is for text a person places but
must never break: a tag in a translation, a mention, a cell reference.

```tsx
const chip = {
  atomic: true,
  color: 'controlAccent',
  backgroundColor: 'controlBackground',
  backgroundRadius: 4,
  backgroundPadding: { x: 2, y: -2 }
} as const;

<editabletext
  value={'Order <ref>#4821</ref> has shipped'}
  spans={[
    { text: 'Order ' },
    { text: '<ref>', ...chip },
    { text: '#4821' },
    { text: '</ref>', ...chip },
    { text: ' has shipped' }
  ]}
/>;
```

| Input                       | What it does with an atomic run                                     |
| --------------------------- | ------------------------------------------------------------------- |
| Arrows                      | Cross it in one step, by character and by word                      |
| Backspace and Delete        | Remove it whole, also when a word delete would end inside it        |
| A press, or Up and Down     | Land on its nearer end; a double click beside it takes it whole     |
| Two atomic runs that touch  | Stay two units, with a caret position between them                  |
| An IME                      | Composes beside it, never into it                                   |
| An offset you set           | Is kept as given; the next move steps out                           |
| A selection over part of it | Is deleted as selected; widen to whole runs yourself if you need to |

On a `<text>`, `atomic` does nothing.

## What is not here

Justified text and hyphenation are not built yet. Font features beyond
the table above are out of reach: a canvas font string carries style,
variant, weight, size and family only, so `tnum` and `liga` cannot be
asked for. A variable font's `wght` is reached through a numeric
`fontWeight`, and its `wdth` through `fontStretch`.

## Next

[Using components](/guide/using-components) builds a screen from the
library's ready-made controls instead of from elements.
