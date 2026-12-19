---
description: 'MenuBar: titles along a strip, one panel open at a time, arrows that walk between menus, and the keys that reach the bar from anywhere.'
---

# MenuBar

`MenuBar` is the row of menus across the top of a window: titles along a strip, one panel open at a time, and the arrows walking between them. Use it when an application's commands outgrow a toolbar.

<LiveExample id="menubar" height="300" />

<<< @/src/examples/MenuBarExample.tsx#menu-bar

Tab to the bar and press Down: the Order menu opens. Right closes it and opens View. Choose "Mark as packed" and the first order changes; open Order again and the arrows step over it, because it no longer applies. The View menu holds two settings with ticks.

## Why it is not Menu

[Menu](/components/menu) traps focus in its panel. That is right for a popup and wrong for a bar: with focus in the panel, Left and Right have nowhere to go. `MenuBar` keeps focus on the strip and draws the open panel as an overlay that does not take the keyboard.

The bar is one tab stop with a roving highlight inside it, so Tab past it costs one press however many menus it has. While a key put focus there, the title under the highlight draws its own focus ring, so Left and Right visibly move along a closed bar.

## Commands of your own type

`MenuBar` is generic over what a command is, so your own identifiers go in without a cast and come back out of `onChoose`. In JSX, name the type first, as the example does:

```tsx
const OrderBar = MenuBar<Command>;
<OrderBar menus={MENUS} labelOf={command => LABELS[command]} onChoose={run} />;
```

Written inline, `<MenuBar<Command> … />` types the command as `unknown` and every callback that takes a `Command` is refused.

## Settings, shortcuts and submenus

- **A setting gets a tick.** `checkedOf` returns true or false for a command that is switched on and off, and `undefined` for a plain action. The row is a `menuitemcheckbox` with the `checked` state.
- **A shortcut is a string.** `acceleratorOf` returns the shortcut already written as it should be read, such as `Ctrl Z`, because what a key is called depends on the platform. It is drawn only; bind the key yourself.
- **A submenu is an entry.** `{ label, submenu: entries }` draws `›` and opens beside its row. A submenu in which no command is enabled does not open. The command type must not be an object with a `submenu` array of its own.

```ts
const view: MenuBarMenu<Command> = {
  label: 'View',
  mnemonic: 'v',
  entries: ['zoomIn', 'zoomOut', MENU_SEPARATOR, { label: 'Appearance', submenu: ['light', 'dark', 'system'] }]
};
```

`labelOf`, `enabled` and `checkedOf` are read when a menu opens. Choosing a command calls `onChoose` and then `onDismiss`, because a choice also closes the bar and gives the keyboard back. They are two facts; wire them to different places.

## Props

| Prop            | What it is                                                                             |
| --------------- | -------------------------------------------------------------------------------------- |
| `menus`         | The menus, left to right. Each has a `label`, an optional `mnemonic` and its `entries` |
| `labelOf`       | What a command is called, which a row shows and type-ahead matches                     |
| `enabled`       | Whether a command can be chosen now. Omitted means all of them can                     |
| `acceleratorOf` | A command's shortcut, written the way it should be read                                |
| `checkedOf`     | Whether a setting is on. `undefined` for a plain action                                |
| `badgeOf`       | A short tag after a command's label                                                    |
| `onChoose`      | Called with the command that was chosen                                                |
| `onDismiss`     | Called when the bar gives the keyboard back                                            |
| `f10Key`        | Whether F10 reaches the bar from anywhere. Defaults to true                            |
| `altKey`        | Whether Alt alone and Alt with a mnemonic do. Defaults to true, except on macOS        |
| `barRef`        | The bar itself, for an application that focuses it some other way                      |
| `label`         | What a screen reader calls the bar. Defaults to "Main menu"                            |

## Behaviour

| Key             | With nothing open      | With a menu open                     |
| --------------- | ---------------------- | ------------------------------------ |
| `←` `→`         | Move along the bar     | Close this menu and open the next    |
| `↓`             | Open, from the top     | Next entry, wrapping                 |
| `↑`             | Open, from the bottom  | Previous entry, wrapping             |
| `Home` `End`    | First or last menu     | First or last entry                  |
| `Enter` `Space` | Open                   | Choose and close, or open a submenu  |
| `Escape`        | Give the keyboard back | Close a submenu, or close to the bar |
| `F10`, `Alt`    | Give the keyboard back | Close, and give it back              |
| A letter        | Open the menu it names | Jump to the entry it starts          |
| `Tab`           | Leave the bar          | Close, and leave                     |

In a submenu, Right on an entry opens it and Left closes it. Under `textDirection="rtl"` the titles run from the right, so Left is the next menu.

- **From anywhere:** F10, or Alt pressed alone, focuses the bar on the title it was last left on. Alt with a mnemonic opens that menu. Leaving the bar returns focus to the control that had it. Alt counts only when nothing came between its press and release, and these keys are taken only when the page did not use them first. Turn them off with `f10Key={false}` or `altKey={false}`, for example for a debugger that steps with F10.
- **In a render worker:** the browser acts on F10 and Alt before the worker hears them. Pass `interceptKey` to `createApp`, so the main thread cancels the browser's default for those keys:

```ts
createApp({
  renderWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  interceptKey: event => event.key === 'F10' || event.key === 'Alt' || (event.altKey && event.key.length === 1)
});
```

- **Pointer:** hovering a row moves the same highlight the arrows move, and disabled entries are skipped by both. With a menu open, moving along the bar opens the menu under the pointer.
- **Screen reader:** the bar is a `menubar` named by `label`; the panel is a `menu` of `menuitem` and `menuitemcheckbox` rows.
- **Small width:** a panel gets the room under its title and no more. A menu longer than the window scrolls inside its frame, and the keys keep the highlighted row in view.

`menuBarStep` is the keyboard state machine underneath, exported on its own: a state and a key in, the next state out. Use it when you draw a bar of your own.

## When to use something else

- For one menu opened by a button or a right-click, use [Menu](/components/menu).
- For a few actions that should always be visible, use a [Toolbar](/components/toolbar).

## Next

[ContextMenus](/components/context-menus) opens a menu where the reader right-clicks, and puts back the menus a browser opens over fields and text.
