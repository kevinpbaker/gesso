---
description: "Put an application's destinations down its side with NavigationRail: the current page marked, icons and badges, groups that open and close, an icons-only form, and one tab stop for the keyboard."
---

# NavigationRail

`NavigationRail` is the column of destinations an application keeps down
its side, such as a shop admin's Orders, Products and Inbox. One
destination is the current page. Rows can carry an icon and a badge,
groups of rows open and close, and the whole rail can collapse to icons.

<LiveExample id="navigationrail" height="340" />

<<< @/src/examples/NavigationRailExample.tsx#rail

Click a destination: the url changes, and the rail follows the url.
Tab into the rail and use the arrows: focus moves from row to row, and
nothing navigates until Enter or Space. Left closes Studio and Right
opens it. Hide labels collapses the rail to icons, and each label then
shows as a tooltip.

## Driving it from the router

The router owns where the application is, so the rail is controlled.
Its `value` comes from the router, and a press asks the router to go
somewhere. Because the rail follows the url, Back, Forward and a typed
address move it with no code of their own. [Routing](/structure/routing)
explains routes and `to`.

<<< @/src/examples/NavigationRailExample.tsx#routes

Give each destination a `to`, as [Link](/components/link) takes one: a
url, or `to(route, params)`, which is typed from the route. A press
calls `onChange` with the key, then the router navigates.

`router.isActive(route)` is a cell that is true while a route is in the
current chain. The example reads one per destination in a `computed` and
takes the first that is true. A layout route is active while any of its
children shows, so list the leaves before their layouts.

Without `to`, route from `onChange` instead:
`onChange={key => router.navigate(URLS[key])}`. Do not give both `to`
and an `onChange` that routes, or a press navigates twice.

## Opening a destination somewhere new

A Cmd-click (Ctrl-click off a Mac), a middle click, or Cmd-Enter on a
focused row asks for the destination in another tab or window. The page
the reader is on stays, so the value does not move and `onChange` is not
called.

| How it is activated                                     | A destination with `to`                                           | Without `to`                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------- |
| Click, Enter or Space                                   | `onChange`, then the router navigates in place                    | `onChange`                                                        |
| Cmd-click, Ctrl-click, middle click, Cmd- or Ctrl-Enter | `onOpenElsewhere`, then `ShellService.openRoute`; the value stays | `onOpenElsewhere` when given; otherwise the same as a plain press |

Without `to` and `onOpenElsewhere`, a modified press works as a plain
one. A group only opens or closes. What the shell opens is its own
choice; [Link](/components/link#opening-somewhere-new)
lists each shell's answer.

## Props

| Prop               | Type                                    | Default  | What it does                                                                                                                               |
| ------------------ | --------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `items`            | `readonly NavigationItem[]`             | required | The destinations and groups, in the order they are drawn. Declare the array once: a new array builds new rows.                             |
| `value`            | `string \| null`                        | none     | The active destination's key, `null` for none. Supplying it makes the rail controlled.                                                     |
| `defaultValue`     | `string \| null`                        | none     | The destination to start on, for a rail that owns its value. Supplying both throws, naming the component.                                  |
| `onChange`         | `(key: string) => void`                 | none     | Called with the key a click, Enter or Space asked for, the active one included, so a second press can mean "back to the top of this page". |
| `onOpenElsewhere`  | `(key: string) => void`                 | none     | Called with the key a Cmd-click, Ctrl-click, middle click or Cmd-Enter asked to open somewhere new. The value does not move.               |
| `expanded`         | `readonly string[]`                     | none     | The open groups, by key. Supplying it makes the open set controlled.                                                                       |
| `defaultExpanded`  | `readonly string[]`                     | none     | The groups to start open. Without it, the groups marked `defaultExpanded` start open.                                                      |
| `onExpandedChange` | `(expanded: readonly string[]) => void` | none     | Called with the whole new open set whenever a group opens or closes.                                                                       |
| `collapsed`        | `boolean`                               | `false`  | Icons only, 56 wide. Each label is shown as a tooltip and is still the row's accessible name. Bound, so a toggle narrows it in place.      |
| `width`            | `UiLength`                              | `240`    | The width while expanded.                                                                                                                  |
| `label`            | `string`                                | `'Main'` | The landmark's accessible name, and the tree's inside it. Name it for what it navigates: `Mail`, `Settings`.                               |

The [shared layout props](/components/#layout-is-yours) land on the
rail's outer column, except `width`, which is the expanded width. Give
the rail a height, with `flexGrow` in a column, and it scrolls when its
rows are taller. The full list is in the [API reference](/reference/api).

`value` and `expanded` work as every controlled prop does: pass the
value and its `on...Change` to own it, or a `default...` to let the rail
own it. A controlled rail whose `onChange` does not write the key back
does not move on a press.

### `NavigationItem`

An item is a destination, or a group: anything with `items` is a group.
A group is never the `value`.

| Field             | On          | Type                        | What it does                                                                                                                                          |
| ----------------- | ----------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`             | both        | `string`                    | The identity: what `value` and the open set hold. Unique across the whole rail, groups included.                                                      |
| `label`           | both        | `string`                    | The row's text and its accessible name, also when collapsed.                                                                                          |
| `icon`            | both        | `NavigationIcon`            | SVG path data on a 24 grid, filled in the row's text colour, or an outline icon (below). Collapsed, a row without one shows its label's first letter. |
| `badge`           | destination | `number \| string`          | Drawn at the row's end through [Badge](/components/badge), so 120 is `99+`. Collapsed, it is a dot on the icon.                                       |
| `badgeLabel`      | destination | `string`                    | What the badge means, said after the label: `12 unread`. Without it, the badge's own text.                                                            |
| `to`              | destination | `string \| RouteTarget`     | Where it is in this application. A press navigates there after `onChange`; a Cmd-click opens it somewhere new. See above.                             |
| `disabled`        | both        | `boolean`                   | Greyed, inert to the pointer, skipped by every key, and announced as unavailable. On a group, its heading and every row under it, at any depth.       |
| `items`           | group       | `readonly NavigationItem[]` | What the group holds, groups included.                                                                                                                |
| `defaultExpanded` | group       | `boolean`                   | Open when the rail is built, for a rail that owns its open set. Read once, from the first `items`.                                                    |

### Icons

`icon` is a path string, which is filled, or an object for an outline
icon, drawn as [Icon](/components/icon) draws one on a 24 grid:

```ts
{ key: 'settings', label: 'Settings', icon: { path: [GEAR_OUTER, GEAR_HOLE], style: 'stroke', strokeWidth: 1.5 } }
```

| Field         | Type                     | Default     | What it does                                                                                     |
| ------------- | ------------------------ | ----------- | ------------------------------------------------------------------------------------------------ |
| `path`        | `string \| string[]`     | required    | SVG path data. Several are each drawn as their own `Icon`, in the same square.                   |
| `style`       | `'fill' \| 'stroke'`     | `'fill'`    | Filled, or drawn as a line, which is what an outline set such as Heroicons' outline icons wants. |
| `strokeWidth` | `number`                 | `2`         | The line's width, in grid units, when stroked.                                                   |
| `fillRule`    | `'nonzero' \| 'evenodd'` | `'nonzero'` | How a filled path decides what is inside it. Heroicons' solid set wants `'evenodd'`.             |

## Keyboard

The rail is one tab stop. The arrows move focus from row to row and
never navigate, so walking past six rows does not load six screens.
Enter and Space navigate. Tab lands on the row focus was last on, else
the current page.

| Key          | What it does                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------ |
| Down, Up     | The next or previous row, stepping over disabled ones. Clamped at the ends, never wrapped.       |
| Home, End    | The first or last row that can take focus                                                        |
| Right        | On a shut group, opens it; on an open one, moves into it. Left instead, reading right to left.   |
| Left         | On an open group, closes it; on anything else, moves to its group. Right instead, right to left. |
| Enter, Space | On a destination, `onChange` with its key; on a group, opens or closes it                        |
| Cmd-Enter    | On a destination, opens it somewhere new (also Ctrl-Enter); the value stays. See above.          |
| A letter     | The next row whose label starts with it, wrapping                                                |

Right and Left follow the reading direction: under right to left, Left
opens a group. A letter that no row starts with is not used, so an
application's single-key shortcuts still reach it.

## What a screen reader hears

| What        | Value                                                                                   |
| ----------- | --------------------------------------------------------------------------------------- |
| Landmark    | `navigation`, named by `label`                                                          |
| List        | `tree`, named by `label`, inside the landmark                                           |
| Row         | `treeitem`, named by the item's `label`, also when collapsed and the label is not drawn |
| Depth       | `level`, from 1, with `posInSet` and `setSize` among its siblings                       |
| Active      | the `current` state on the active destination                                           |
| Group       | `expanded` while open, `collapsed` while shut                                           |
| Badge       | the row's `description`: `badgeLabel`, or the badge's own text                          |
| Unavailable | `disabled` on a row marked so, and on every row inside a disabled group                 |

The rows are ARIA's navigation tree. A tree can say that a group is
open, and tells a screen reader to give the arrow keys to the rail. The
current page carries `current`, not `selected`.

The rail never opens a group on its own. When the current page is inside
a closed group, the group's label is drawn heavier.

## At a small width

Set `collapsed` to show icons only, 56 pixels wide. Each label is then a
tooltip and is still the row's accessible name, a badge becomes a dot,
and a row without an icon shows its label's first letter. The example
fits 340 pixels with the labels shown, and more of the page when they
are hidden.

## When to use something else

- Where the reader is in a hierarchy: [Breadcrumb](/components/breadcrumb).
- A few peer views of one screen: [Tabs](/components/tabs).
- A data hierarchy to browse rather than places to go: [Tree](/components/tree).

## Next

[Pagination](/components/pagination) moves through pages of one list
rather than between the parts of an application.
