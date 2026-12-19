---
description: 'Working with the caret: hear where the caret moves in a text field, and put a popup or a selection at a character on screen.'
---

# Working with the caret

A [TextInput](/components/text-input) reports its text through `onChange`. An autocomplete, a mention list or a formula bar also needs the caret: where it is in the text, and where that is on screen. This page covers the three calls that answer those questions.

## Following the caret

`onInput` says the text changed. It says nothing about the caret,
which moves without the text on every arrow key, every click into the
text and every select-all. `onSelectionChange` is the other half:

```tsx
<editabletext
  value={formula}
  onInput={event => setFormula(event.value)}
  onSelectionChange={event => setCaret(event.focus)}
/>
```

It carries the text as well as the offsets, because every use of it
is "what is under the caret" and reading the text back afterwards is
a second source of truth that can disagree by a frame. `start` and
`end` are ordered; `anchor` and `focus` say which end was begun at
and which the caret is on. It is skipped when the selection did not
actually move, so holding a key against the end of the text is
silent, and skipped entirely when nothing is listening.

When both happen, `onInput` fires first, so a listener reading the
value sees the new one.

## Putting something at the caret

A popup under the word being typed needs to know where the caret is
on screen, and an application cannot work that out: the geometry
depends on the paragraph as it was laid out, so re-measuring the text
would be a second measurer that must never disagree with the
engine's. Ask instead.

```tsx
const editing = ctx.inject(EditingService);
const caret = editing.caretRectOf(fieldNode);
```

The rectangle is in the field's own coordinates, with the field's
scroll already applied. It is null for a node that is not a field
and for one that has not been laid out yet. Both happen in the frame
a field first appears, and both mean ask again next frame.

A second argument asks about another character than the one the caret
is on. A list of names opened by `@` belongs under the `@`, not under
the caret, which moves on as the name is typed:

```tsx
const at = editing.caretRectOf(fieldNode, start); // where the @ is
list.show(content, {
  anchor: fieldNode,
  anchorRect: { x: at.x, y: at.y, width: 0, height: at.height },
  placement: 'bottom-start'
});
```

Given as the overlay's `anchorRect`, with the field as its anchor, the
list follows the field through scrolling like any anchored overlay. A
point would stay where it was put. `anchorRect` can be an Observable
too, so the list moves with its word when the word wraps onto the next
line, without opening again.

The other way round, `offsetNear` says which character a point is
nearest, as a press there would put the caret. A field opened over
text the person pointed at, to change it in place, starts its caret
where they pointed: ask once the field is laid out, then select there.

```tsx
const offset = editing.offsetNear(fieldNode, pointer.x, pointer.y);
if (offset !== null) {
  editing.select({ node: fieldNode, offset }, { node: fieldNode, offset });
}
```

The point is given as a pointer event gives it. Like `caretRectOf`, it
answers null until the field is laid out.

## Next

[Text editing and IME](/interaction/text-editing-and-ime) is the editable node underneath every field, and [Combobox](/components/combobox) is a field with a list under it, already built.
