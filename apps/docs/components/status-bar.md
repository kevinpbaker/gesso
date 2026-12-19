---
description: 'StatusBar: show counts, progress and a zoom control in a line along the bottom of an app window.'
---

# StatusBar

`StatusBar` is the line along the bottom of an app window: how many
things there are, what is running, and the zoom. Items sit at its start
or its end. Each is a piece of text with an optional icon, spinner, tone
and tooltip, and an item with `onClick` is a button.

<LiveExample id="statusbar" height="320" />

<<< @/src/examples/StatusBarExample.tsx#status-bar

The example is the shop's product library. Press the low-stock count to
show only those products, and "Show all" to go back. "Sync" shows a
spinner and "Syncing stock…" until the sync is done. The zoom control
at the end sets the size of the tiles.

## The props that matter

| Prop           | Type                       | Default        | What it does                                                                |
| -------------- | -------------------------- | -------------- | --------------------------------------------------------------------------- |
| `items`        | `readonly StatusBarItem[]` | required       | What the bar says, in order at each end.                                    |
| `zoom`         | `number`                   | none           | The zoom, 1 for 100%, when the application owns it. Draws the zoom control. |
| `defaultZoom`  | `number`                   | none           | The zoom to start at, when the bar owns it. Draws the zoom control.         |
| `onZoomChange` | `(zoom: number) => void`   | none           | Called with the zoom − , + or the percentage asked for.                     |
| `zoomSteps`    | `readonly number[]`        | 25% to 500%    | The zooms − and + step through, in order.                                   |
| `label`        | `string`                   | `'Status bar'` | The bar's name.                                                             |

A `StatusBarItem` is a `key` and its `text`, plus:

- `side`, `'start'` (the default) or `'end'`.
- `label`, its name to a screen reader where the text is terse:
  "Encoding, UTF-8" for `UTF-8`.
- `icon`, in the form [NavigationRail](/components/navigation-rail)
  takes one.
- `tone`: `'muted'` (the default), `'default'`, `'primary'` or
  `'danger'`.
- `tooltip`, said when the pointer rests on it.
- `busy`, a spinner before the text while something is going on.
- `live`, its changes announced, politely: "Saving…", "Saved".
- `onClick`, which makes it a button.

## Text that changes

`text`, `label`, `tone` and `busy` each take a cell as well as a value.
Pass a `computed` for text that changes, such as a count or a caret
position, and the bar draws the new text without being built again. So
the items are declared once, as the example's are:

```tsx
{ key: 'count', text: computed(() => `${shown.value.length} products`) }
```

## Zoom

Given `zoom` or `defaultZoom`, the bar ends with a zoom control: −, the
zoom as a percentage, and +. − and + step to the next zoom in
`zoomSteps` (25%, 33%, 50% and so on to 500%, as a browser has them),
stopping at the ends, and the percentage puts the zoom back to 100%.
The bar only reports the zoom: apply it yourself, as the example sizes
its tiles from it.
`zoomStep(zoom, 1)` and `zoomStep(zoom, -1)` are the same steps, for a
keyboard shortcut that zooms the same way.

## Keyboard, focus and screen readers

A status bar is the last thing on a screen and the least often needed,
so all its buttons share one tab stop, as a [Toolbar](/components/toolbar)'s
do. Text that only says something is not a stop at all.

| Key              | What it does                                     |
| ---------------- | ------------------------------------------------ |
| `Right`, `Left`  | The next or previous button, the zoom's included |
| `Home`, `End`    | The first or last button                         |
| `Enter`, `Space` | Press the button                                 |

The button last focused keeps the stop, so `Tab` comes back to it.
Under `textDirection="rtl"`, `Left` and `Right` trade places.

- The bar is a `toolbar` named by `label`.
- An item with `onClick` is a `button` named by its `label` or its text.
- An item with an icon or a spinner is a `group` named the same way,
  with the state `busy` while it is busy. Plain text is read as text.
- The text of a `live` item is a polite live region, so a change such
  as "Stock up to date" is announced without moving focus.
- The zoom control is a `group` named "Zoom". Its percentage is a
  button named for the zoom and what it does: "Zoom 125%, reset to
  100%".

## At a small width

Items do not wrap or shrink: each keeps its text on one line. At 340 px
a bar with four items and the zoom control is full, so keep the text
short and give the detail to `label` and `tooltip`, as "Sync" does.

## When to use something else

- Actions the reader looks for, such as Save or Share:
  [Toolbar](/components/toolbar), at the top.
- A message that needs the reader's attention: [Alert](/components/alert)
  or a [Toast](/components/toast).
- Progress the reader waits for: [ProgressBar](/components/progress-bar).

## Next

[Image](/components/image) starts the media components: a picture,
fetched and decoded off the main thread.
