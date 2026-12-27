---
description: 'ContextMenus: the menus a browser opens on a right-click or the Menu key, put back over the canvas, and how a node offers a menu of its own.'
---

# ContextMenus

A browser opens a menu on a right-click: Cut, Copy and Paste over a field, Copy over selected text, Copy Link over a link. Over a canvas it would offer to save an image of the page instead, so Gesso holds the browser's menu back. `ContextMenus` puts the useful ones back: wrap your application's root in it once.

<LiveExample id="contextmenus" height="400" />

<<< @/src/examples/ContextMenusExample.tsx#context-menus

Right-click the reply field, a few selected words of the message, the order link, and the conversation row. Then Tab to each and press the Menu key or Shift+F10: the same menu opens. The row's menu is its own, and changes the conversation's status.

## What it offers

| Over                          | The menu                                                               |
| ----------------------------- | ---------------------------------------------------------------------- |
| A text field                  | Cut, Copy, Paste, Select All. Cut and Copy need a selection            |
| A read-only field             | The same, with Cut and Paste disabled                                  |
| A secret field (a password)   | The same, with Cut and Copy disabled, so nothing copies the secret out |
| Selected text, outside fields | Copy                                                                   |
| A link with an address        | Open Link in New Tab, Copy Link                                        |
| A link to a route             | Open Link in New Tab                                                   |
| A field inside a link         | The link's items, then the field's, below a rule                       |
| Anything else                 | Nothing opens                                                          |

A field asked for its menu takes the focus first, as a browser's does, so the command acts on that field and its selection. The commands go through `EditingService`, the same calls a shortcut makes, so Paste asks the shell for the clipboard. Over selected text that is not in a field, Copy takes what was selected when the menu was asked for.

## A node with a menu of its own

The `contextMenu` modifier turns a request on one node into a callback with the point to open at. Pass that point to a [Menu](/components/menu)'s `at` prop:

```tsx
<row
  focusable
  label="Chip on the rim of my Serving bowl"
  modifiers={[
    contextMenu({
      onOpen: point => {
        at.value = point;
        open.value = true;
      }
    })
  ]}>
```

The request stops at the node by default, so a row in a list gets its own menu and `ContextMenus` never hears it. Pass `stopPropagation: false` to let the request go on as well.

Make the node `focusable`. The keyboard asks whatever has the focus, so a node no key can reach has no menu from the keyboard.

## Props

| Prop       | Type      | Default | What it does                                                  |
| ---------- | --------- | ------- | ------------------------------------------------------------- |
| `children` | `UiChild` | none    | The screen. The menus answer requests from anywhere inside it |

It also takes the shared layout props, and fills its parent unless it is given a size.

## Behaviour

Every way of asking dispatches the same `ContextMenu` event, so neither `ContextMenus` nor a node's `contextMenu` asks which one it was.

| Input                      | Where the event goes | The point                                              |
| -------------------------- | -------------------- | ------------------------------------------------------ |
| The secondary mouse button | The node under it    | Where the pointer was                                  |
| A finger held down         | The node under it    | Where the finger was                                   |
| The Menu key               | The focused node     | Under the caret in a field, else the node's lower left |
| Shift+F10                  | The focused node     | The same                                               |
| A screen reader's command  | The element it is on | The same                                               |

- **Touch:** a finger that lands on selected text keeps it selected while it holds, so double tap a word, hold it, and choose Copy.
- **Keyboard:** with nothing focused, a key asks the text the selection ends in, so selected words can be copied from the keyboard. A `KeyDown` listener that calls `preventDefault()` on the key takes it, and no menu opens. Shift+F10 with Ctrl, Alt or Meta held is not a request.
- **Screen reader:** a reader's own command, such as VoiceOver's VO+Shift+M, reaches the [semantics mirror](/access/the-mirror), which asks the runtime for the same menu without moving focus. The menu is a `Menu` named "Context menu", which takes the focus and traps it while open. Escape, a choice or a press outside closes it and hands focus back.
- **Browser menus:** the render worker cannot answer in time to stop the browser's own menu, so the shell cancels the Menu key and Shift+F10 on the main thread.
- **Small width:** a key's point is kept inside the canvas, and the menu flips or shifts to stay on screen, as every `Menu` does.

The keys have been tried in Chrome on macOS, sent through the DevTools protocol. They have not been tried on a real keyboard on Windows or Linux, or with a screen reader running.

## When to use something else

- For a menu opened by a button, use [Menu](/components/menu) with an `anchor`.
- For a key bound to a command of your own, use [shortcuts](/interaction/shortcuts).

## Next

[CommandPalette](/components/command-palette) searches every command in the app from one shortcut.
