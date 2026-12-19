---
description: 'Show where a page sits in a hierarchy with Breadcrumb: a trail of links back up, a last crumb that is not a link, and a long trail that folds its middle.'
---

# Breadcrumb

`Breadcrumb` is the trail of where the reader is: the root first, this
page last, each ancestor a link back up. Use it at the top of a page
that sits inside something that sits inside something, such as a
product inside a category inside a catalogue.

<LiveExample id="breadcrumb" height="300" />

<<< @/src/examples/BreadcrumbExample.tsx#breadcrumb

Press Products in the trail and the trail cuts back to it. Press Fog
bowl under the trail to go one level deeper: the trail is now four long,
so its middle folds into one crumb. Press the fold to show it again.
Tab through the trail and count the stops: one fewer than the crumbs.

## The trail is yours

The trail holds no state of its own. `items` is the application's, and
it is bound, because the trail changes each time the reader moves.
Following a crumb calls `onSelect` with its `value`, and the application
decides what that means; the example cuts the trail back to it.

An item may also carry `to`, an in-app url or a route target, as
[Link](/components/link) takes one. `onSelect` runs first, then a plain
press navigates the router in place, and a Cmd-click, Ctrl-click, middle
click or Cmd-Enter opens the destination somewhere new, by the same
rules as `Link`:

```tsx
<Breadcrumb
  items={[
    { value: 'products', label: 'Products', to: '/products' },
    { value: 'bowls', label: 'Bowls', to: '/products/bowls' },
    { value: 'prd-07', label: 'Fog bowl' }
  ]}
/>
```

## The last crumb is not a link

The last crumb is the page the reader is on, and a link to where you
already are does nothing. So the last crumb is not focusable, has no
interactive role, never reaches `onSelect`, and its `to` is ignored.
Someone tabbing through hears "Juniper, link. Products, link. Bowls."
rather than finding a third link that leads nowhere.

The current crumb is set at weight 600 in the same colour as the links,
so it stands out by weight and not by colour alone. A trail of one item
has no links at all, and an empty trail is not drawn.

## A long trail

A trail wider than its strip wraps between crumbs onto another line, so
every crumb stays reachable. For a trail that would wrap more than reads
well, set `maxItems`. A trail longer than that keeps the first crumb and
the last and folds the rest into one:

```tsx
<Breadcrumb items={path} maxItems={3} />
```

The fold is a button named for what it hides, such as "Show 2 hidden
steps". Pressing it unfolds the trail in place and moves focus to the
first crumb it revealed. A new trail starts folded again. `maxItems` is
off by default, and below 3 it folds as far as it can: the folded form
is itself three crumbs.

## Props

| Prop        | Type                        | Default        | What it does                                                                                 |
| ----------- | --------------------------- | -------------- | -------------------------------------------------------------------------------------------- |
| `items`     | `readonly BreadcrumbItem[]` | required       | The trail, root first and this page last. Each is a `value`, a `label` and optionally a `to` |
| `onSelect`  | `(value: string) => void`   | none           | The crumb that was followed, by value. The last crumb never reports                          |
| `label`     | `string`                    | `'Breadcrumb'` | The landmark's accessible name                                                               |
| `separator` | `string`                    | `'/'`          | What is drawn between crumbs, never after the last                                           |
| `maxItems`  | `number`                    | `0`            | Fold the middle once the trail is longer than this. 0 never folds                            |

Every prop takes a plain value or an Observable of one. The layout props
on [the components overview](/components/) apply too, and the full list
is in the [API reference](/reference/api).

## Keyboard

| Key         | What it does                                                      |
| ----------- | ----------------------------------------------------------------- |
| `Tab`       | Moves to the next crumb. The last crumb is not a stop             |
| `Shift+Tab` | Moves to the previous crumb                                       |
| `Enter`     | Follows the focused crumb, or unfolds the trail on the folded one |
| `Space`     | The same. A focused `link` or `button` is pressed by either key   |
| `Cmd-Enter` | Opens a crumb's `to` somewhere new; `Ctrl-Enter` does the same    |

The runtime presses any focused `link` or `button` on Enter or Space,
so a crumb answers both keys through the same click the pointer uses.

## What a screen reader hears

| What          | Role         | Name                              | Also                  |
| ------------- | ------------ | --------------------------------- | --------------------- |
| The strip     | `navigation` | `label`, default `Breadcrumb`     |                       |
| The crumbs    | `list`       | none                              |                       |
| Each crumb    | `listitem`   | none, or the current crumb's text | `posInSet`, `setSize` |
| A crumb       | `link`       | the words it draws                |                       |
| The last one  | none         | it is the text in its listitem    |                       |
| The fold      | `button`     | `Show 3 hidden steps`             | `collapsed`           |
| The separator | `separator`  | empty, on purpose                 |                       |

The trail is a named landmark holding a list, which is the shape a
screen reader's landmark list and its "list, 4 items" summary read. A
crumb is named by its own text, read once. Each list item carries its
real `posInSet` and `setSize`, so the last crumb is "4 of 4" even when
the middle is folded. The separators are named with nothing, so a
reader does not hear "slash" or "greater than" between crumbs.

## At a small width

The trail wraps between crumbs, and a separator never starts a line.
The example fits 340 pixels.

## When to use something else

- A choice between siblings rather than ancestors: [Tabs](/components/tabs).
- A long or filtered list of places: [Menu](/components/menu).
- An application's top-level places: [NavigationRail](/components/navigation-rail).

When every page is one click from every other, leave the trail out: it
is then only more for a screen reader to read before the content.

## Next

[NavigationRail](/components/navigation-rail) holds the places an
application has, down its side.
