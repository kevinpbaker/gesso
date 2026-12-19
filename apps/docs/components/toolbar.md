---
description: 'Toolbar: a bordered row of controls that belong together, announced once as a group; given items, it draws its own tool buttons with shortcut tooltips, one tab stop, and folds what does not fit into a ⋯ menu, or wraps it onto more rows.'
---

# Toolbar

`Toolbar` is a row of controls that belong together: the actions over a list, the formatting buttons above an editor, the tools of a drawing program. It draws a bordered row on the `surface` colour and announces it once, as one `toolbar` with one name, instead of as loose buttons that happen to sit side by side.

<LiveExample id="toolbar" height="240" />

<<< @/src/examples/ToolbarExample.tsx#toolbar

The buttons inside stay ordinary buttons, each with its own name and its own tab stop. The toolbar adds the group and its name.

## Controls as children

Write the controls between the tags, in one `row`. That row decides the spacing between them, and its `flexWrap="wrap"` lets them take a second line at a narrow width.

The children are read once, when the toolbar is built. For a set of controls that changes, put an Observable inside the row, not an Observable that resolves to the row.

The toolbar centres what it holds, so a vertical [Divider](/components/divider) placed directly in it has no height and disappears. Put the rule in a row that stretches.

## Tools that fold into ⋯

Give the toolbar `items` instead of children, and it draws the buttons itself:

- **Folding.** The tools that do not fit fold, from the end, into a ⋯ button, and come back when there is room. The ⋯ menu lists them with their shortcuts, and a tool chosen there calls `onSelect` as one pressed on the bar does.
- **Tooltips.** Each button's tooltip is its label and its shortcut. With `shortcutBadges`, a one- or two-letter shortcut is also drawn in the button's corner.
- **One tab stop.** Tab reaches the toolbar once, on the last button used, and the arrows walk the buttons.
- **Pressed tools.** An item with `pressed` is drawn and announced as pressed, and is a checkbox row in the ⋯ menu.

<LiveExample id="toolbaroverflow" height="200" />

<<< @/src/examples/ToolbarOverflowExample.tsx#items

The palette above is held to 220 px, so its last tools fold into ⋯. Choose "Text" from the menu, and it becomes the pressed tool.

The toolbar's own box decides the width. A toolbar that is free to grow never folds, so give a floating one a `maxWidth`. A folded tool leaves the semantics tree and the tab order; the ⋯ button, which says `collapsed` or `expanded`, is how a screen reader reaches it.

| Item field  | Type            | What it does                                                             |
| ----------- | --------------- | ------------------------------------------------------------------------ |
| `value`     | `string`        | What `onSelect` is called with, and the item's identity across updates   |
| `label`     | `string`        | The button's name, its tooltip and its ⋯ menu row                        |
| `icon`      | `() => UiChild` | Drawn instead of the label. Called once, when the button is built        |
| `shortcut`  | `string`        | Said in the tooltip and the ⋯ menu and, with `shortcutBadges`, drawn     |
| `pressed`   | `boolean`       | On or off, or the chosen one of a set. Left out, the button is an action |
| `disabled`  | `boolean`       | Drawn dim, refuses presses, skipped by the arrows                        |
| `separator` | `boolean`       | A rule before it, and a group in the ⋯ menu. Ignored on the first        |

`items` can be a cell. A change to `pressed` or a label is followed by the button that has it, so focus stays on the button pressed. Only a change to which items there are, or where the rules fall, rebuilds the row.

## Tools that wrap

With `wrap`, the tools that do not fit go onto more rows instead of into ⋯. Use it where the toolbar has a fixed width and room below, such as the top of a side panel.

```tsx
<Toolbar label="Drawing tools" items={tools} wrap keepFocus shortcutBadges onSelect={choose} />
```

It is still one tab stop. Left and Right walk every tool across the rows, and Up and Down go to the nearest tool in the row above or below.

## Props

| Prop             | Type                         | Default      | What it does                                                                     |
| ---------------- | ---------------------------- | ------------ | -------------------------------------------------------------------------------- |
| `label`          | `string`                     | `'Toolbar'`  | The group's accessible name. It is not drawn, so say what these controls act on. |
| `children`       | `UiChild`                    | an empty row | The controls. With `items`, drawn after the tools and never folded.              |
| `items`          | `ToolbarItem[]`              | none         | Tools the toolbar draws, folds and keys itself                                   |
| `onSelect`       | `(value: string) => void`    | none         | A tool pressed, on the bar or in the ⋯ menu                                      |
| `moreLabel`      | `string`                     | `'More'`     | The ⋯ button's name and tooltip                                                  |
| `shortcutBadges` | `boolean`                    | `false`      | Draws a short shortcut in its button's corner                                    |
| `keepFocus`      | `boolean`                    | `false`      | A pointer press leaves keyboard focus where it was                               |
| `wrap`           | `boolean`                    | `false`      | With `items`, the tools wrap onto more rows instead of folding into ⋯            |
| `onFocusChange`  | `(focused: boolean) => void` | none         | Focus came into the toolbar or its ⋯ menu, or left them                          |

Name every toolbar after what it acts on: "Toolbar" is true and unhelpful on a screen with two. `keepFocus` is for a canvas that answers to tool keys (V, L, R): choosing a tool with the mouse leaves the keys with the canvas.

## Behaviour

- **Keyboard with `items`:** one tab stop, on the last button used. Left and Right walk the buttons and then ⋯, wrapping. Home and End go to the first and the last. Enter and Space press the focused button, and open the menu on ⋯, as Down does.
- **Keyboard with children:** the toolbar binds no keys and is not a tab stop, so Tab walks the controls inside it one at a time. This is not ARIA's one-stop toolbar pattern: use `items` when you want that.
- **Screen reader:** the role is `toolbar` and the name is `label`. The controls inside announce themselves as they are.
- **Small width:** with `items`, tools fold into ⋯ or, with `wrap`, take more rows. With children, wrap the inner row, as the first example does.

## When to use something else

- For a menu of commands across the top of a window, use a [MenuBar](/components/menu-bar).
- For a set of options where exactly one is on, use a [SegmentedControl](/components/segmented-control).
- For a surface that holds a toolbar and content, use a [Card](/components/card).

## Next

[Menu](/components/menu) is the list of commands that a ⋯ button or a context click opens.
