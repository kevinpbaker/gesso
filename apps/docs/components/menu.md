---
description: 'Menu: a list of commands anchored to a button or opened at a point, with its props, the keys that walk it, and what it announces.'
---

# Menu

`Menu` is a list of commands that floats above the screen: pack, ship, print, refund. Use it for actions, not values. `Menu` owns the keyboard and the placement; you own the trigger and the open state, because a button, a right-click or a shortcut can open a menu.

<LiveExample id="menu" height="320" />

<<< @/src/examples/MenuExample.tsx#menu

Open "Actions" and use Down, Up, Enter and Escape. "Cancel order" is disabled, so the arrows step over it. "Refund" is a `danger` item after a rule.

## Opening and closing

`open` is yours: the menu never opens itself. `onOpenChange` reports `false` once per close, whatever closed it: a choice, Escape, a press outside, or a write of `false` into `open`. Write it back into your cell, as the example does.

The anchor must be a cell, not a field:

```tsx
// Wrong: the field is null when Menu reads it, and is never read again.
let anchor: UiNode | null = null;

// Right: the prop follows the ref, because a cell is an Observable.
const anchor = internalState<UiNode | null>(null);
```

A component body runs once, and a `ref` fires after it. A plain field hands `Menu` the `null` it held then, and a menu with no anchor opens in the top-left corner of the window.

## A menu at a point

Pass `at` instead of `anchor`, and the menu opens at those viewport coordinates. This is a context menu:

```tsx
onClick={(event: UiPointerEvent) => {
  at.value = { x: event.x, y: event.y };
  open.value = true;
}}
```

Write the point before `open`, since both are read when the menu opens. For a right-click, a long press, the Menu key or Shift+F10, use the `contextMenu` modifier: [ContextMenus](/components/context-menus) covers it.

## Searching a long menu

`searchable` puts a field above the items, which takes focus as the menu opens. Typing narrows the items to what matches, best first, and the arrows walk what is left.

<LiveExample id="menusearch" height="380" />

<<< @/src/examples/MenuSearchExample.tsx#menu-search

Open the assignee and type `luca`, or a role such as `support`, which is a keyword. The owner is disabled, so Enter does not choose her. The match is the same as [CommandPalette](/components/command-palette)'s, where it is explained. A submenu's items are not searched.

## Submenus

An item with `items` of its own opens them as a menu beside its row: on a press, when the pointer rests on it, or on Enter or Right. A choice there is the menu's `onSelect` value and closes both.

## Props

| Prop                | Type                       | Default             | What it does                                                            |
| ------------------- | -------------------------- | ------------------- | ----------------------------------------------------------------------- |
| `items`             | `readonly MenuItem[]`      | required            | The commands, in order. A cell of items is followed                     |
| `open`              | `boolean`                  | none                | Whether the menu is up. The application owns it                         |
| `onOpenChange`      | `(open: boolean) => void`  | none                | Called with `false` when the menu closes; never with `true`             |
| `onSelect`          | `(value: string) => void`  | none                | Called with the chosen item's `value`, just before the menu closes      |
| `anchor`            | `UiNode \| null`           | `null`              | The node the menu sits beside, read when it opens. Pass a cell          |
| `at`                | `{ x: number, y: number }` | none                | Where to open, in viewport pixels, for a menu with no anchor            |
| `placement`         | `OverlayPlacement`         | `'bottom-start'`    | Which side of the anchor to prefer, read when it opens                  |
| `label`             | `string`                   | `'Menu'`            | The menu's accessible name. Not drawn, so name what the commands act on |
| `searchable`        | `boolean`                  | `false`             | A field above the items that narrows them. Read once                    |
| `searchPlaceholder` | `string`                   | `'Search'`          | The search field's placeholder and accessible name                      |
| `emptyText`         | `string`                   | `'Nothing matches'` | Shown in a searchable menu when nothing matches                         |
| `maxHeight`         | `number`                   | none                | The tallest it is, in pixels. A longer list scrolls in it               |

| `MenuItem` field | Type                  | What it does                                                         |
| ---------------- | --------------------- | -------------------------------------------------------------------- |
| `value`          | `string`              | What `onSelect` reports, and the row's key                           |
| `label`          | `string`              | Drawn on the row, and its accessible name                            |
| `disabled`       | `boolean`             | Dims the row, makes it refuse a press, and the keys skip it          |
| `separator`      | `boolean`             | A rule above the item, starting a group. Ignored on the first        |
| `shortcut`       | `string`              | The keys that do the same from anywhere, said at the row's end: `⌘C` |
| `danger`         | `boolean`             | Draws the label in the danger colour, for what cannot be undone      |
| `items`          | `readonly MenuItem[]` | A submenu                                                            |
| `keywords`       | `readonly string[]`   | Other words it answers to in a searchable menu                       |
| `foot`           | `boolean`             | Keeps it at the menu's foot, in sight as the rest scrolls or narrows |

Declare the items once, outside the component body. `Menu` takes no layout props: nothing is drawn where it is declared, and the overlay layer places it.

## Behaviour

| Key      | What it does                                          |
| -------- | ----------------------------------------------------- |
| `Down`   | The next item that can be chosen, wrapping at the end |
| `Up`     | The previous one, wrapping at the start               |
| `Home`   | The first item that can be chosen                     |
| `End`    | The last item that can be chosen                      |
| `Enter`  | Chooses the highlighted item and closes the menu      |
| `Space`  | The same, except in a searchable menu, where it types |
| `Escape` | Closes the menu without choosing                      |
| `Right`  | Opens the highlighted item's submenu                  |
| `Left`   | In a submenu, closes it                               |
| A letter | The next item it starts, except in a searchable menu  |

- **Focus:** the menu takes focus and traps it while open. The arrows move a highlight, not focus. Under `textDirection="rtl"`, Left opens a submenu and Right goes back.
- **Other plain keys:** the menu keeps them, `Delete` and `Backspace` among them, so a shortcut of the page behind it does not run. A key held with Command, Control or Option goes on to the page.
- **Screen reader:** the menu is a `menu` named by `label`, and each row a `menuitem` named by its label. Outside a searchable menu, nothing announces which row the arrows reached; a searchable menu's field names it as its `activeDescendant`.
- **Placement:** the menu takes the side `placement` asks for, flips when it would overflow the viewport, and shifts to stay on screen. A menu taller than the room scrolls inside its frame.
- **Small width:** a menu is at least 160 px wide, and the overlay layer shifts it along the edge to keep it on screen.

## Rows of your own

`controlTokens.menu.row` gives every menu under a theme your application's own rows: their height, their text, where the labels start, and the colors of the highlighted one. Without it, rows are drawn as `compact` says.

```ts
const theme = withThemeExtension(lightTheme, controlTokens, {
  ...controlTokens.defaults,
  menu: {
    background: 'background',
    shadow: 'medium',
    row: {
      height: 30,
      textStyle: 'label',
      fontWeight: 600,
      labelStart: 30,
      highlighted: 'selectionBackground',
      highlightedForeground: 'selectionForeground'
    }
  }
});
```

## When to use something else

- For a value the control keeps showing after the choice, use a [Select](/components/select).
- For a few commands that are always relevant, a row of buttons or a [Toolbar](/components/toolbar) saves a click.
- For every command in the app, searched from a shortcut, use a [CommandPalette](/components/command-palette).

## Next

[MenuBar](/components/menu-bar) puts several menus in a row across the top of a window.
