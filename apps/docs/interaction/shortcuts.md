---
description: Register keyboard shortcuts that live as long as the element they act on, scope them to a part of the screen, chain them into chords, and list the ones that work now in a palette or help sheet.
---

# Shortcuts

A shortcut is a modifier on the element it acts on. It is registered while that element exists, it can be scoped to the part of the screen that has focus, and one registry knows every live shortcut, so a palette or a help sheet can list them.

The class timetable below has two kinds. `/` and `g g` work anywhere. `j` and `k` work only while the list has focus. The panel under the list shows the keys that work now: Tab into the search field and watch it change.

<LiveExample id="classkeys" height="360" />

<<< @/src/examples/ClassKeysExample.tsx#keys

## The registry and the listener

```tsx
const registry = new UiShortcutRegistry();

<column modifiers={[shortcuts({ registry }), shortcut({ registry, keys: 'Mod+K', label: 'Search', scoped: false, run: openSearch })]}>
```

`shortcuts({ registry })` goes on the app's root, once. It is the only thing that listens for keys. The registry itself listens to nothing: it is a plain object that a spec can drive directly.

`shortcut` registers one command for the life of its element. When a screen is replaced, its shortcuts go with it.

| Option     | What it does                                                                     |
| ---------- | -------------------------------------------------------------------------------- |
| `registry` | The registry to join                                                             |
| `keys`     | The keys: `'Mod+S'`, `'Delete'`, `'?'`, `'g g'`                                  |
| `label`    | What the command does, for a palette and a help sheet                            |
| `run`      | The command                                                                      |
| `scoped`   | `true` (default): live only while focus is inside the element. `false`: app-wide |
| `priority` | Breaks a tie that depth does not settle                                          |
| `when`     | A last check before it runs, for a command that is not always available          |
| `group`    | A heading for a palette or a sheet                                               |

## Where a key is heard

The root listener runs in the **bubble** phase, so a key reaches the registry only after the focused node and every node above it have had it. A text field that handles its own Escape keeps it. A dialog that takes Enter keeps it. A key a shortcut takes is marked `preventDefault()`, so a shortcut on Tab is not also a focus move. [Pointer and keyboard events](/interaction/pointer-and-keyboard#where-a-key-goes) has the full order.

## Scope

A scoped shortcut, the default, is live only while focus is inside its element. "Delete removes the chosen row" is safe on a table, because it stops working when the person tabs into a search field. A route's commands use `scoped: false` and still end with the route.

When two live shortcuts want the same keys, the deeper scope wins. Use `priority` only when that is the wrong answer, such as a route that takes a key the app already had.

## What is never a shortcut

Three rules keep shortcuts from taking keys that belong to something else.

- **Typing.** A shortcut with no modifier is skipped while a text field has focus, so an app with `n` for "new note" still lets you type the letter n. A function key, F1 to F24, is the exception: it types nothing.
- **Pressing.** A bare Enter or Space is skipped while a button or link has focus, unless the shortcut is that control's own. A list's Enter for "open the row" does not fire when the person pressed Enter on a button in the list.
- **Editing.** While a text field has focus it keeps undo and redo, select all, and moving and deleting by word or line. An app-wide `Mod+Z` does not undo the app's last change instead of the typing. Other modified keys, such as `Mod+S`, still reach the registry.

In the example, `j` typed into the search field is a letter, not "Next class".

## Writing keys

| You write | It matches                                                                   |
| --------- | ---------------------------------------------------------------------------- |
| `Mod+S`   | Control or Command with S. Write `Ctrl+S` or `Meta+S` to require one         |
| `Shift+L` | Shift and L. Letters keep their Shift, so `l` is a different shortcut        |
| `?`       | The character `?`, whatever key and Shift produced it on the person's layout |
| `Space`   | The space bar, which cannot be written as itself                             |
| `Mod++`   | Mod and the plus key: the last segment is always the key                     |
| `g g`     | A chord: two presses, separated by a space                                   |

`Mod` matches either Control or Command, because a render worker cannot reliably tell the platform, and a Mac keyboard on a Linux machine would make the answer wrong anyway.

A symbol matches the character the press produced, not the key. `?` is Shift+/ on a US layout and Shift+ß on a German one, so `?` and `Shift+?` are the same shortcut and both work everywhere. A bare symbol typed with AltGr matches too. `[`, `]` and `\` keep their Shift when both forms are registered: `Mod+]` and `Mod+Shift+]` are two shortcuts. A digit written with Shift needs it: `Shift+2` does not run on a bare `2`.

### Chords

In a chord, the first press is taken, so nothing else acts on a `g` that starts a command. The rest of the chord has 1,200 ms to arrive. A `g` pressed and forgotten does not swallow a key a minute later.

## Listing the shortcuts

`registry.active(focusedNode)` returns what would run now, in the order the registry would try them. It is the same check the key handler makes, so a palette cannot show a command that would not fire. The example reads it in a `computed` over `FocusService`'s `focused` cell.

Each binding carries `display`, the keys written for the platform, and the `label` and `group` you gave it. Three functions print keys for people:

| Function                          | Returns                                                               |
| --------------------------------- | --------------------------------------------------------------------- |
| `formatShortcut(binding.steps)`   | `⇧⌘K` on a Mac, `Ctrl+Shift+K` elsewhere                              |
| `shortcutKeyCaps(binding.steps)`  | One string per key and one array per press, to draw each key as a cap |
| `describeShortcut(binding.steps)` | Words for a screen reader: `Question mark`, `g then g`                |

A screen reader skips punctuation at its default setting, so a cap that says `?` is read as nothing. Use `describeShortcut` for a row's accessible name. [`KeyCap`](/components/shortcut-sheet) draws caps for you, and [`ShortcutSheet`](/components/shortcut-sheet) is a whole help sheet built on `active`. [`CommandPalette`](/components/command-palette) runs commands by name.

## Next

[Focus and traps](/interaction/focus-and-traps) decides which node has focus, and so which scoped shortcuts are live.
