---
description: 'PanelGroup: lay out three or more resizable panels, with sizes in pixels, panels that fold away, and sizes you can save.'
---

# PanelGroup

`PanelGroup` lays out panels side by side, or one above another, with a
divider between each two that the reader moves. Use it for an app's
working layout: an order list, the open order and the customer, or an
editor's sidebar, text and terminal.

Every panel but one has a size in pixels, which a wider or narrower
window leaves alone, and the panel that fills takes the rest. Groups
nest, so the order and the activity log under it are a second group
inside the first.

<LiveExample id="panelgroup" height="420" />

<<< @/src/examples/PanelGroupExample.tsx#panel-group

Drag a divider, or press `Tab` to reach it and use the arrow keys. Drag
the order list's divider most of the way left and the list folds away;
`Enter` on its divider, or "Show orders", brings it back. A double click
on a divider puts its panel back to its starting size.

## The props that matter

| Prop                | Type                                                | Default  | What it does                                                                |
| ------------------- | --------------------------------------------------- | -------- | --------------------------------------------------------------------------- |
| `panels`            | `readonly PanelGroupPanel[]`                        | required | The panels, in order. Read once, when the group mounts.                     |
| `direction`         | `'row' \| 'column'`                                 | `'row'`  | Side by side, or one above another. Read once.                              |
| `sizes`             | `Readonly<Record<string, number>>`                  | none     | Each sized panel's size in pixels, by key, when the application owns them.  |
| `defaultSizes`      | `Readonly<Record<string, number>>`                  | none     | The sizes to start at, when the group owns them.                            |
| `onSizesChange`     | `(sizes: Readonly<Record<string, number>>) => void` | none     | Called with every size, by key, as a divider moves.                         |
| `collapsed`         | `readonly string[]`                                 | none     | The collapsed panels, by key, when the application owns them.               |
| `defaultCollapsed`  | `readonly string[]`                                 | none     | The panels to start collapsed, when the group owns them.                    |
| `onCollapsedChange` | `(collapsed: readonly string[]) => void`            | none     | Called when a panel collapses or comes back.                                |
| `divider`           | `'line' \| 'bar'`                                   | `'line'` | A one-pixel rule in a grab area, or `SplitPane`'s framed handle. Read once. |

A `PanelGroupPanel` is a `key` and its `content`, plus:

- `label`, its name, which names its divider: "Resize Orders". It
  defaults to the key.
- `defaultSize`, its size in pixels before anyone moves it, and what a
  double click on its divider puts back. Default 240.
- `minSize` and `maxSize`, in pixels. The least defaults to 80; on the
  panel that fills it is the least that panel is given.
- `collapsible`, whether it can fold away to nothing.
- `fill`, the panel that takes what the others leave. One panel fills:
  the first marked so, else the first without a `defaultSize`, else the
  last.

## Which panel a divider moves

A divider resizes the panel beside it that has a size, and the panel
that fills gives or takes the difference. Between two panels that both
have sizes, it trades one for the other, and the panel that fills is
left alone. A panel is never made smaller than its least or larger than
its most, and the panel that fills is never squeezed below its least: a
sidebar dragged toward it stops there.

## Collapsing

A `collapsible` panel dragged past half its least size folds away to
nothing, and dragged back out returns. Enter on its divider folds it and
brings it back, and Home folds it. An arrow toward the panel that fills
opens it at its least size.

A collapsed panel keeps its content mounted, hidden, and keeps its size,
so it comes back as it was. Its divider stays, so it can be dragged or
pressed back open. For a command such as "Hide orders", own
`collapsed` and write the key in and out of it, as the example's button
does.

## Keeping the sizes

`sizes` and `collapsed` are keyed by panel rather than ordered, so an
application that saves them gets them back however its panels have
changed since: a panel added in a later version takes its
`defaultSize`, and the saved size of one taken out is ignored.

```tsx
const sizes = persisted<Record<string, number>>(new IndexedDbStorage(), 'layout.sizes', { initial: {} });
const collapsed = persisted<readonly string[]>(new IndexedDbStorage(), 'layout.collapsed', { initial: [] });

<PanelGroup
  panels={panels}
  sizes={sizes.value}
  onSizesChange={next => sizes.set(next)}
  collapsed={collapsed.value}
  onCollapsedChange={next => collapsed.set(next)}
/>;
```

## Keyboard, focus and screen readers

Each divider is a tab stop.

| Key                | What it does                                                  |
| ------------------ | ------------------------------------------------------------- |
| Arrows             | Move the divider ten pixels along the group                   |
| `Shift` and arrows | Fifty pixels                                                  |
| `Home`             | Its panel to its least size, or folded away when it collapses |
| `End`              | Its panel to its most, or to all the room there is            |
| `Enter`            | Fold its panel away, or bring it back, when it collapses      |

- Each divider is a `separator` named "Resize" and its panel's label,
  such as "Resize Orders".
- Its value is the panel's size in pixels, from its least (0 for a
  panel that collapses) to its most when it has one.
- A collapsible panel's divider is `expanded` or `collapsed`.
- The panels add nothing: what is in them announces itself.

## At a small width

When the group is narrower than the sum of the sizes, the sized panels
shrink to their least, and grow back when there is room. At 340 px, the
example's three panels sit at their least sizes. On a phone, fold the
side panels away and offer a button for each, or show one panel at a
time with [SplitPane](/components/split-pane)'s `show`.

## When to use something else

- Two panes and a fraction, sized as a share rather than in pixels:
  [SplitPane](/components/split-pane).
- Panels the reader drags to where they want them:
  [DockLayout](/components/dock-layout).
- Sections the reader opens and closes in one column:
  [Accordion](/components/accordion).

## Next

[DockLayout](/components/dock-layout) lets the reader arrange the
panels.
