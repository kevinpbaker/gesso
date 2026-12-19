---
description: 'SplitPane: put two panes side by side or stacked, with a divider the reader drags or moves with the arrow keys.'
---

# SplitPane

`SplitPane` shows two panes and a divider between them that the reader
can move. Use it when both halves matter and how much room each gets is
the reader's choice: an inbox beside the open conversation, a tree
beside an editor, source beside a preview.

<LiveExample id="splitpane" height="260" />

<<< @/src/examples/SplitPaneExample.tsx#splitpane

Drag the divider, or press `Tab` to reach it and use the arrow keys. It
stops at 25% and 75%. "Hide inbox" gives the whole width to the
conversation.

## Who owns the split

The example is **controlled**: the app holds the fraction in `split`
and writes back what `onSplitChange` reports. The fraction is one
number, so a screen that restores where the reader left the divider
saves that number and hands it back.

```tsx
// Controlled: the app owns the fraction.
<SplitPane split={ratio} onSplitChange={next => (ratio.value = next)} first={list} second={detail} />

// Uncontrolled: the component owns it, starting at 0.3.
<SplitPane defaultSplit={0.3} first={list} second={detail} />
```

With neither, the divider starts at `0.5`. Giving `split` and
`defaultSplit` together throws an error that names the component.

## One pane at a time

`show` puts one pane on the whole area and hides the other with the
divider: a sidebar put away, or a list and its detail one after the
other on a phone. Bind it to a value, as the example binds it to
`listShown`, or to the width the app has.

The hidden pane stays in the tree. It draws nothing, takes no press,
has no tab stop and is not read by a screen reader, but everything in
it is kept: its scroll position, a half typed reply, a dialog it
opened. That is why to use `show` rather than build one pane or the
other.

## The props that matter

| Prop            | Type                            | Default          | What it does                                                           |
| --------------- | ------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| `split`         | `number`                        | none             | Where the divider sits, 0 to 1. Giving it makes the split controlled.  |
| `defaultSplit`  | `number`                        | `0.5`            | Where it starts, when the component owns it.                           |
| `onSplitChange` | `(split: number) => void`       | none             | Called with the new fraction, clamped, on a drag or a key.             |
| `first`         | `UiChild`                       | an empty row     | The left pane, or the top one.                                         |
| `second`        | `UiChild`                       | an empty row     | The right pane, or the bottom one.                                     |
| `direction`     | `'row' \| 'column'`             | `'row'`          | Side by side, or stacked.                                              |
| `min`           | `number`                        | `0.1`            | The smallest the first pane goes.                                      |
| `max`           | `number`                        | `0.9`            | The largest the first pane goes.                                       |
| `label`         | `string`                        | `'Resize panes'` | The divider's accessible name. It is not drawn.                        |
| `show`          | `'both' \| 'first' \| 'second'` | `'both'`         | Both panes, or one alone.                                              |
| `divider`       | `'bar' \| 'line'`               | `'bar'`          | A framed handle, or a one pixel rule for panes that meet edge to edge. |

`direction`, `first`, `second` and `divider` are read once, when the
component is built. The other props can be plain values or bound. It
also takes the [shared layout props](/components/#layout-is-yours).

## Give it a size

A split pane is 100% wide and 100% tall, so it takes the size of what
holds it. The example puts it in a `box` with `flexGrow={1}`. A parent
with no definite size along the split leaves the fraction with nothing
to be a fraction of.

The fraction decides the size, not the content. Both panes clip and can
shrink below their content's width, so a long line in a pane does not
stop the divider partway.

## Keyboard, focus and screen readers

The divider is a tab stop, so a reader who cannot drag can still move
it.

| Key                       | What it does                         |
| ------------------------- | ------------------------------------ |
| `ArrowLeft`, `ArrowRight` | In a row, move the divider by 2%.    |
| `ArrowUp`, `ArrowDown`    | In a column, move the divider by 2%. |
| `Home`                    | Move to `min`.                       |
| `End`                     | Move to `max`.                       |

- The arrows across the split are consumed but move nothing, so they do
  not scroll a container above.
- The divider is a `separator` named by `label`. Its value is a whole
  percentage between `min` and `max`, so the example announces 40 in a
  range of 25 to 75, and the value changes as the divider moves.
- The panes have no role. What is inside them announces itself.

The divider follows the pointer from the first pixel: it listens for a
pan, not a long press then a drag. It shows a `col-resize` cursor in a
row and `row-resize` in a column.

## At a small width

At 340 px, a 40% list is about 130 px wide, which fits a line of a
subject and no more. On a phone, show one pane at a time with `show`
and a button or the width to choose which.

## When to use something else

- A split that is yours to decide, not the reader's: a `row` with
  `flexGrow` on each child. See [Flex](/layout/flex).
- More than two panes, or panes that collapse:
  [PanelGroup](/components/panel-group).
- One view at a time from a strip: [Tabs](/components/tabs).

## Next

[PanelGroup](/components/panel-group) resizes three or more panels
along one axis.
