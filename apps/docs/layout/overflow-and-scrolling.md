---
description: Clip content that is bigger than its box, make a container scroll, read and set where it is scrolled to, and bring a node into view.
---

# Overflow and scrolling

When content is bigger than the box it was given, nothing is cut off by
default: a child paints outside its parent, as with CSS's `overflow:
visible`. The `overflow` property clips it, or makes the box a scroll
container that the wheel, a scrollbar, a finger and the keyboard can
move.

The stock list below holds more rows than it shows. Scroll it, and a
"Back to top" button appears; press it, and the list goes back to its
first row.

<LiveExample id="scrolling" height="320" />

<<< @/src/examples/ScrollingExample.tsx#list

## `overflow`, on any container

| Value                   | What the container does                              |
| ----------------------- | ---------------------------------------------------- |
| `visible` (the default) | Children may paint outside the box                   |
| `hidden`                | Children are clipped to it, following `borderRadius` |
| `scroll`                | Clips, and becomes a scroll container                |
| `auto`                  | The same as `scroll`                                 |

One property covers both axes; there is no `overflowX` or `overflowY`.
`auto` and `scroll` are the same because scrollbars are overlays: a bar
shows on an axis whose content overflows, and takes no layout space, so
there is no gutter to reserve.

A clip also stops the pointer. The hit tester rejects a point outside a
clipping node before it tests that node's children, so a child that is
cut off cannot be clicked either.

## Two kinds of scroll container

`<scrollview>` and `overflow="scroll"` both scroll, but they size their
children differently:

| Container                    | How it sizes its children                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| `<scrollview>`               | Measures them with the scrolling axis unbounded, so each keeps the size it asked for                    |
| `<column overflow="scroll">` | Lays them out as flex items, so a child with a fixed size shrinks to fit unless it has `flexShrink={0}` |

So this column has nothing to scroll, because its boxes shrink into its
180 pixels:

```tsx
<column height={180} overflow="scroll">
  <Each of={STOCK} by={level => level.productId}>
    {level => <StockRow level={level} />}
  </Each>
</column>
```

Give each row `flexShrink={0}`, or use a `<scrollview>`, and the rows
keep their height and overflow.

Either way, the container needs a definite size on the axis it scrolls:
a `height`, or `flexGrow={1}` inside a parent that has one, as the
example's list does. A `<scrollview>` with only a `maxHeight` is as tall
as its content until it reaches that height, and scrolls after it, which
is what a list in a popup wants.

A scroll container scrolls its main axis. That is vertical for a
`<scrollview>` unless `direction="row"` says otherwise, and horizontal
for a `<row overflow="scroll">`.

## Where a container is scrolled to

`scrollX` and `scrollY` are properties, in logical pixels from the start
of the content. Bind one to a cell and you have programmatic scrolling:
write the cell, and the container is laid out at the new offset on the
next frame. A list built again after a route change is laid out at its
old offset before it paints, for the same reason.

The engine clamps the offset to the content that is there. An offset
written against content that has since shrunk comes back into range by
itself, so a list is never left scrolled past its last row. The value
you wrote and the value the container uses can therefore differ: a wheel
writes its offset unclamped, and the clamped value is what layout keeps.

A container that reads right to left starts at its right edge, so its
`scrollX` runs from minus the overflow up to `0`. See [right to
left](/layout/right-to-left).

## Hearing that it scrolled

A wheel is not the only thing that moves a list. A scrollbar drag, a
finger and the reveal that brings a focused row into view all write the
offset from inside the runtime. So you ask for the offset, with the
`scrollPosition` modifier, rather than listen for an event:

| Option      | When it is called                                                                |
| ----------- | -------------------------------------------------------------------------------- |
| `onChange`  | With the clamped `{ x, y }`, on every frame it changes, smoothed frames included |
| `onSettled` | Once, when the offset stops changing                                             |

The example binds `scrollY` and reports back through `onChange`, so the
cell always holds where the list is. A route that saves where its list
was wants `onSettled`, so it does not write a value on every frame that
nothing reads.

There is no `onScroll` event. Half the causes above are not input at
all, so an event from the input system would miss them. An
`<editabletext>` reports through `scrollPosition` too, with the offset
of its own text.

### Two containers in step

What `onChange` reports arrives after the frame is laid out, so a second
container bound to it is painted one frame behind. For things that must
line up row for row, such as line numbers beside a field, name the
leader with `scrollWith`:

```tsx
<row>
  <box overflow="hidden" width={40} height={420} scrollWith={field} scrollWithAxis="y">
    {/* one row per line, in the field's font and line height */}
  </box>
  <editabletext ref={node => (field.value = node)} multiline height={420} textWrap="none" />
</row>
```

The follower takes the leader's offset in the same layout pass, so the
two are always painted together. On a followed axis the follower ignores
its own `scrollX` and `scrollY`, shows no scrollbar, and passes a wheel
over it to the leader. Its offset is clamped to its own content, so give
it content as tall as the leader's.

## Keys

A scroll container answers the keys a browser's scrolling box does:

| Key                                               | Moves the container                                  |
| ------------------------------------------------- | ---------------------------------------------------- |
| `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` | 40 px                                                |
| `PageUp`, `PageDown`, `Space`, `Shift+Space`      | The viewport less an eighth, so a line stays in view |
| `Home`, `End`                                     | To the start or the end                              |

The key goes to the nearest container around the focused node that has
room to move that way, so a list at its end hands it to the pane around
it, as a wheel does. With nothing focused, it goes to the largest
container on screen with room. Holding `Ctrl`, `Alt` or `Meta` makes the
key a shortcut instead. Scrolling is the last thing a key does: a
focused field or button, or a component that binds the same keys,
handles it first.

Focus scrolls too. Moving focus to a node that is out of view scrolls
every container above it until the node is inside, eight pixels from
the nearest edge, and does nothing when the node is in view already. A
node taller than its container is brought in by its start. A click does
not reveal what it pressed, because the person can already see it. To
focus a node without scrolling to it, as a page that focuses a section
only to have it read out does, pass `preventScroll`:
`focus(node, { preventScroll: true })` or
`autoFocus({ preventScroll: true })`.

`LazyList` and `DataTable` move their selection with the arrows,
`PageUp`, `PageDown`, `Home` and `End`, and the selection reveals itself
the same way. A highlight that moves without focus has to ask: a
combobox walks its list while the caret stays in its field, so it calls
`ScrollService.scrollIntoView(node)`, which scrolls by the same rule.

```tsx
const scroll = ctx.inject(ScrollService);
ctx.effect(active, index => {
  const row = rows.get(index);
  if (row !== undefined) {
    scroll.scrollIntoView(row);
  }
});
```

## Next

[Scrolling with the wheel and touch](/layout/scroll-input) explains
where a wheel goes when containers are nested, how it is smoothed, and
how a carousel comes to rest on a card. [Keeping your
place](/layout/keeping-place) covers content that moves while it is
being read.
