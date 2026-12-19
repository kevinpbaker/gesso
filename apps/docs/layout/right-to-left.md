---
description: Logical padding and margin, and what mirrors when a subtree reads right to left.
---

# Right to left

Under `textDirection="rtl"`, everything the box model decides mirrors:
rows run right to left, `start` is the right edge, and `paddingStart`
and `marginStart` land on the right. Write a screen once with logical
edges, and it reads correctly in Arabic and Hebrew with no second copy.

Choose العربية below. The same card, written once, mirrors whole: the
round swatch moves to the right, 16 px in because that is its
`paddingStart`, the status moves to the left, and the product names stay
in Latin script inside the Arabic.

<LiveExample id="righttoleft" height="300" />

<<< @/src/examples/RightToLeftExample.tsx#card

## Logical edges

```tsx
<row paddingStart={16} paddingEnd={12}>
```

`paddingStart` is the edge the reading starts at: the left under
`textDirection="ltr"`, the right under `"rtl"`. `marginStart` and
`marginEnd` are the same outside the box.

This is the pair the documentation teaches for a single horizontal edge.
`paddingLeft` and `paddingRight` stay, and are still the answer for an
edge that is genuinely physical: a gutter kept clear of an overlay
scrollbar sits on the same side in both directions.

Resolution is most specific wins, as everywhere else in the box model:
**side, then logical side, then axis, then the shorthand.** A physical
name beats the logical one that landed on the same edge, because it is
the more specific statement of the two. So

```tsx
<row padding={8} paddingStart={20} paddingLeft={4}>
```

is four on the left whichever way it reads. See
[layout basics](/guide/layout-basics) for `paddingX` and the rest of the
box model for why `padding` is a single number.

There is no `paddingBlockStart`. The vertical axis does not reverse in
any writing mode Gesso supports, so `paddingTop` says what it means.

## Putting a subtree into right to left

The direction is a field of a text style, and a text style is what the
theme's typography is made of. So one value at the root mirrors
everything under it:

```ts
function readingRightToLeft(theme: UiTheme): UiTheme {
  const typography = Object.fromEntries(
    Object.entries(theme.typography).map(([role, style]) => [role, { ...style, textDirection: 'rtl' }])
  );
  return { ...theme, typography };
}
```

Every role, not only the one the root provides. An element that names a
role takes that role's style whole, direction included, so a theme whose
body reads one way and whose headings read the other would mirror a page
in pieces.

`textDirection` on an element mirrors that element and what is under
it, and it outlasts a type role named below it. A role is a size, a
weight and a line, not a reading direction, as `font` in CSS leaves
`direction` alone, so a label that names `bodySmall` inside a box set to
read right to left keeps reading right to left. A role brings its own
direction only where nothing above set one, which is what lets a theme
whose roles all read right to left mirror a page from its root.

## What mirrors

Everything the box model decides:

| Under `rtl`                    | What happens                                                              |
| ------------------------------ | ------------------------------------------------------------------------- |
| A `<row>`'s main axis          | Runs right to left. Order, alignment and auto margins all mirror.         |
| A `<column>`'s `x` / `selfX`   | `start` is the right edge, `end` the left.                                |
| A wrapping `<column>`'s lines  | Stack right to left, and `wrap-reverse` cancels it.                       |
| A `<box>`'s `x` / `selfX`      | Same as a column's: a stack's start edge is the right one.                |
| A `<grid>`'s columns           | The first track is the right-hand one, and cell alignment goes with it.   |
| `paddingStart` / `marginStart` | Resolve to the right edge.                                                |
| A custom layout's `place`      | Its `start` coordinate is measured from the right.                        |
| An overlay scrollbar           | The vertical bar hangs on the left, and so does the band that reveals it. |
| A scroll container             | Starts at its right edge, and scrolls left with a negative `scrollX`.     |

A scroll container's offset follows CSS, where `scrollLeft` is never
positive in a right-to-left box. Its content starts at the right edge
and overflows to the left, so `scrollX` runs from minus the overflow up
to `0`: `0` shows the start edge, which is where a container nobody has
scrolled sits, and `-200` is 200 pixels toward the end. A wheel, a
swipe, a dragged thumb and a row revealed by the keyboard all move in
that range, and the horizontal thumb starts at the right end of its
track. Text fields are the exception: a field scrolls its own text to
follow the caret, from `0` up, in either direction.

Two things do not, and should not:

- **`left`, `right`, `top`, `bottom` and `inset`** are physical, as they
  are in CSS. A node pinned to `left={0}` is on the left in both
  directions.
- **A stretched child is symmetric**, except when its own maximum cuts
  it short of the box; the leftover is then at the start edge, which
  moves with the reading.

All twenty of the box-model cases are graded against Chrome, case by
case, by `packages/core/src/layout/conformance`. Scrolling is not a
box-model case there; its right-to-left behaviour is pinned by
`packages/core/src/layout/LayoutEngine.scrollRtl.spec.ts`.

## Text in both directions

`textDirection` is the paragraph's base direction, and the text inside
it is laid out by the Unicode Bidirectional Algorithm (UAX #9). A Latin
product name inside a Hebrew sentence reads left to right, the sentence
around it right to left, and a number inside Arabic sits where an Arabic
reader expects it. The same holds in a left-to-right paragraph with a
Hebrew or Arabic name in it.

Each line is cut where its direction changes, and where its runs change,
and the pieces are placed in visual order. Canvas2D and WebGPU draw the
same pieces at the same x, each in its own direction, and the caret, a
click and a selection are measured on them. So a run's color,
background and underline follow the text they were given to, wherever
it lands, and a phrase cut by a tag chip stays in one piece of reading
order. Explicit controls work as the algorithm says: an isolate
(U+2066 to U+2069) keeps a name of either direction from changing the
text around it.

The pieces are checked against Chrome's own placement of every
right-to-left text fixture, word by word, with the caret after each
word, by `WebGPUGlyphShaper.bidi.spec.ts`. What is left out is listed
under [text editing](/interaction/text-editing-and-ime#limits).

## What does not mirror yet

This is the box half of internationalisation. Message formatting with
plurals, a locale cell, and `Intl` dates and numbers are not here yet,
and neither is an icon that knows it should be flipped.

## Next

[Overflow and scrolling](/layout/overflow-and-scrolling) covers content
bigger than its box, including a scroll container that starts at its
right edge.
