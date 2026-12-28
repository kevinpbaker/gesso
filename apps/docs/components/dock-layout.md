---
description: 'DockLayout: panels the reader drags beside one another, stacks as tabs and resizes, with a layout you can save and give back.'
---

# DockLayout

`DockLayout` holds panels that the reader arranges: dragged by their
tabs to sit side by side, stacked as tabs in one place, and resized. Use
it where people work all day and each wants their own desk, as in an
editor or a trading app.

Drag the Note tab to the right of Packing, then reload this page: the
desk comes back as you left it.

<LiveExample id="docklayout" height="440" />

<<< @/src/examples/DockLayoutExample.tsx#dock

A panel keeps what is in it wherever it goes. Type in the note and move
it: the text, and any scroll or state, is still there.

## The layout is a value

Where the panels are is plain data, a `DockNode`: splits, down to groups
of tabs. Three functions write one:

| Function                     | What it makes                                    |
| ---------------------------- | ------------------------------------------------ |
| `dockRow(parts, shares?)`    | Parts side by side                               |
| `dockColumn(parts, shares?)` | Parts one above another                          |
| `dockTabs(panels, active?)`  | Panels in one place, `active` or the first shown |

A part is a panel's key, for a group of its own, or another of these.
The shares say how the room is divided, in any numbers: `[2, 3]` is two
fifths and three fifths.

These change one, and return the new one:

| Function                             | What it does                                                          |
| ------------------------------------ | --------------------------------------------------------------------- |
| `showDockPanel(layout, key, place?)` | Brings a panel to the front, or opens it at `place` when it is closed |
| `closeDockPanel(layout, key)`        | Takes a panel out                                                     |
| `moveDockPanel(layout, key, place)`  | Puts a panel somewhere else                                           |
| `openDockPanels(layout)`             | The keys of the panels that are open                                  |

A place is `{ kind: 'edge', side: 'bottom' }` for a whole side of the
layout. In a group it is `{ kind: 'beside', group, side }` or
`{ kind: 'tabs', group, index? }`, where `group` is the `id` that each
group has in the layout `onLayoutChange` gives you.

## The props that matter

| Prop             | Type                                 | Default          | What it does                                                     |
| ---------------- | ------------------------------------ | ---------------- | ---------------------------------------------------------------- |
| `panels`         | `readonly DockPanel[]`               | required         | The panels there are, open or closed                             |
| `layout`         | `DockNode \| null`                   | none             | Where they are, when the application owns it                     |
| `defaultLayout`  | `DockNode \| null`                   | all in one group | Where they start, when the component owns it                     |
| `onLayoutChange` | `(layout: DockNode \| null) => void` | none             | Called with the whole layout after every move, resize and choice |
| `label`          | `string`                             | `'Panels'`       | The name of each group's tabs to a screen reader                 |

A `DockPanel` is a `key`, a `title` for its tab and its `content`, plus:

- `closable`, whether the reader can close it. Default false. Give them
  a way to open it again, as the example's button does.
- `icon`, a glyph before the title, and `dirty`, a dot on the tab for
  unsaved work.

A panel's content is built the first time it is shown, so a tab nobody
opens costs nothing.

## Saving the layout

Give `persisted` the layout and `reviveDock`, which reads a saved one
back and refuses what is not one. The example does this with
[IndexedDbStorage](/structure/persistence#which-store).

A saved layout can be older than your panels. A panel you have since
removed is left out of it. A new one that can't be closed joins the
first group's tabs, behind the one that is shown. A new one that can be
closed stays closed, since the layout can't tell it from one the reader
closed.

## Where a tab can be dropped

- **On another group's tabs:** it joins them, at that place.
- **In the middle of a group:** it joins that group's tabs, at the end.
- **Near a side of a group:** the group is split, and it takes that half.
- **At the left, right or bottom edge of the layout:** it takes a quarter
  of the whole, along that side.

The room it would take is tinted while the tab is held there. Escape
puts the tab back.

## Keyboard, focus and screen readers

Each group's tabs are a [TabBar](/components/tab-bar), one tab stop.

| Key                       | What it does                                               |
| ------------------------- | ---------------------------------------------------------- |
| `Left`, `Right`           | Shows the previous or next panel of the group              |
| `Mod+Shift+Left`, `Right` | Moves the tab one place                                    |
| `Menu`, `Shift+F10`       | Opens the tab's menu: split, join other tabs, take an edge |
| `Delete`                  | Closes the panel, when it can be closed                    |
| Arrows on a divider       | Resize by ten pixels, or fifty with `Shift`                |
| `Home`, `End`             | The divider as far as it goes                              |

The menu can put a panel everywhere a drag can, and focus goes with the
panel. A right click opens it too. A panel is a `tabpanel` named by its
title, and a divider is a `separator` named "Resize" and the panel
before it. A double click on a divider makes the two sides even.

## At a small width

Groups shrink with the window and keep their shares, and tabs that no
longer fit go into a list at the end of their strip. On a phone, give it
a `layout` of one group: `dockTabs(keys)`.

## Limits

- **A panel stays in the layout.** It can't be torn off to float over it
  or into a window of its own.
- **The top edge has no drop of its own,** because the tabs are there.
  Use "Move to the edge" in the tab's menu.

## When to use something else

- You decide where the panels are and the reader only resizes them:
  [PanelGroup](/components/panel-group).
- Open documents in one place: [TabBar](/components/tab-bar).

## Next

[ScrollArea](/components/scroll-area) scrolls what is too long for a
panel.
