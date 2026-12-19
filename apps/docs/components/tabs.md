---
description: 'Show one of several views of the same thing with Tabs: a strip of tabs that is one tab stop, a panel named after the tab that shows, and disabled tabs the arrows step over.'
---

# Tabs

`Tabs` is a strip of tabs and the panel under it, for one region of a
screen that shows one of several views of the same thing, such as an
order's items and its customer. The strip is one tab stop, and the
arrows move the selection.

<LiveExample id="tabs" height="320" />

<<< @/src/examples/TabsExample.tsx#tabs

Click Customer, or Tab to the strip and press Right. Tracking is
disabled because the order has not shipped, so the arrows step over it
and a click on it does nothing.

## The panel is yours

`Tabs` draws the strip, frames the panel and names it after the tab
that shows. What the panel holds is its child, written between the
tags, and it is one child rather than a list.

The child is read once, because a component body runs once. So a panel
that changes with the selection is one element whose content is bound,
not a new element per tab. The example puts a `Show` for each view in
one `box`, which is the pattern to copy.

## Owning the selection

Pass `value` with `onChange` to own the selection, as the example does.
`onChange` is a request: the strip moves only when the value is written
back. Or pass `defaultValue` and let the strip own it; it still calls
`onChange`, so you can observe it without state of your own:

```tsx
<Tabs tabs={VIEWS} defaultValue="items" onChange={next => log(next)}>
  {panel}
</Tabs>
```

Passing both throws an error that names the component. With neither,
nothing is selected until the first arrow lands on the first tab that
can be chosen.

## Props

| Prop           | Type                       | Default      | What it does                                                                                        |
| -------------- | -------------------------- | ------------ | --------------------------------------------------------------------------------------------------- |
| `tabs`         | `readonly TabDefinition[]` | required     | The tabs, in the order they are drawn. Declare the array once: a fresh one is a fresh set of tabs.  |
| `value`        | `string`                   | none         | The selected tab's value. Supplying it makes the strip controlled.                                  |
| `defaultValue` | `string`                   | none         | The value to start on, for a strip that owns its own. Supplying both throws, naming the component.  |
| `onChange`     | `(value: string) => void`  | none         | Called with the value the strip would take, on a click and on a bound key.                          |
| `label`        | `string`                   | `'Tabs'`     | The tab list's accessible name. It is not drawn, so give it the name of what the tabs are views of. |
| `children`     | `UiChild`                  | an empty row | What goes inside the panel.                                                                         |

Declare `tabs` once, at module scope: a new array is a new set of tabs.

| Field      | Type      | Default  | What it does                                                                                                       |
| ---------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `value`    | `string`  | required | What `onChange` reports and `value` is compared against. Also the tab's key.                                       |
| `label`    | `string`  | required | Drawn on the tab, and the tab's accessible name.                                                                   |
| `disabled` | `boolean` | `false`  | Draws the label in the disabled foreground token, makes the tab inert to the pointer, and steps every key over it. |

The selected tab is filled with the `controlBackgroundPressed` token,
so a theme moves it without a colour prop.

The [shared layout props](/components/#layout-is-yours) land on the
strip's outer column, and `rootModifiers` on the tab list, which takes
focus. Give the strip a height and the panel takes what the tab list
leaves, with its child stretched to fill it. The full list is in the
[API reference](/reference/api).

## Keyboard

The strip is one tab stop, and the focus ring is drawn around it. The
tabs inside are not focusable; the chosen one is shown by its fill.

| Key   | What it does                                         |
| ----- | ---------------------------------------------------- |
| Right | The next tab that can be chosen, wrapping at the end |
| Left  | The previous one, wrapping at the start              |
| Home  | The first tab that can be chosen                     |
| End   | The last tab that can be chosen                      |

Every key skips a disabled tab. Up and Down are not used, and any key
not in the table goes on to the application, so a strip inside a dialog
still lets Escape close it.

## What a screen reader hears

| What      | Value                                                                          |
| --------- | ------------------------------------------------------------------------------ |
| Tab list  | `tablist`, named by `label`, on the element that takes focus                   |
| Tab       | `tab`, named by the tab's `label`                                              |
| Tab state | `selected` on the chosen tab, and nothing on the others                        |
| Disabled  | `disabled` on the record of a tab marked so, and the subtree under it is inert |
| Panel     | `tabpanel`, named after the tab that is showing                                |

The chosen tab is said by a state, not a number: a tab carries no
`posInSet` or `setSize`, so nothing announces "2 of 3". A tab's own text
is its name and is not read a second time.

## At a small width

A strip with more tabs than room wraps onto more lines rather than
running off the side, so the selected tab is always on screen. Keep the
labels short. For more than five or six views, use a
[Select](/components/select) or a [NavigationRail](/components/navigation-rail).

## When to use something else

- Sections a reader opens one at a time on one long page: [Accordion](/components/accordion).
- Documents the user opens, closes and reorders: [TabBar](/components/tab-bar).
- One choice from a few that sets a value rather than showing a view:
  [SegmentedControl](/components/segmented-control).

## Next

[TabBar](/components/tab-bar) is the strip an editor keeps for open
documents, with close buttons and reordering.
