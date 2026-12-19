---
description: Move focus from code, keep the keyboard inside a dialog, choose where the caret lands when a panel opens, and show a focus ring only when the keyboard put focus there.
---

# Focus and traps

At most one node holds keyboard focus, and the runtime keeps track of which. A component moves focus, confines it to a dialog or asks where it is through `FocusService`. Two modifiers do the rest: `autoFocus()` places the caret when a panel opens, and `focusRing()` shows where focus is.

Press Refund below. The caret lands in the reason field, Tab cycles inside the panel, and Print label cannot be reached until the panel closes. Cancel gives focus back to Refund.

<LiveExample id="focustrap" height="300" />

<<< @/src/examples/FocusTrapExample.tsx#trap

What is focusable and the Tab order are on [pointer and keyboard events](/interaction/pointer-and-keyboard#where-a-key-goes): a `<button>`, an `<editabletext>` and any node with `focusable` can hold focus, and Tab walks the tree in document order. There is no `tabIndex`, so to change the order you change the tree.

## Focus is a service

```tsx
const focus = ctx.inject(FocusService);
```

| Member                 | What it does                                                            |
| ---------------------- | ----------------------------------------------------------------------- |
| `focus(node, options)` | Moves focus to the node. A node that cannot take focus is ignored       |
| `blur()`               | Drops focus                                                             |
| `focusNext()`          | Moves to the next focusable node, wrapping                              |
| `focusPrevious()`      | Moves to the previous one, wrapping                                     |
| `trap(node)`           | Confines focus to the node's subtree until the trap is released         |
| `releaseTrap(node?)`   | Ends the innermost trap, or the one on `node`, and refocuses its opener |
| `focused`              | The node that holds focus, or `null`, as a cell                         |
| `trapped`              | Whether a trap is open, as a cell                                       |

`focus(node)` scrolls the node into view, as `element.focus()` does in a browser. Pass `{ preventScroll: true }` to leave every scroll container where it is. A call made before the runtime is ready, such as from a `ref` on the first frame, is queued and replayed, not dropped.

A node comes from a `ref` prop. `focused` holds the node itself, so a control compares it with its own:

```tsx
const self = internalState<UiNode | null>(null);
const isFocused = computed(() => self.value !== null && focus.focused.value === self.value);

<row ref={node => (self.value = node)} focusable>
  ...
</row>;
```

Every control in `gesso-components` forwards its `ref` to the node that is the control, not to its outer box, so you can focus a `TextInput` or a `Button` from outside. A [form](/guide/forms) uses this to take the caret to the first field that failed.

## Traps

`trap(node)` limits the Tab cycle to that subtree and makes `focus()` refuse any node outside it. Both halves of "modal" come from that one rule, so nothing in the example listens for Tab.

- **Traps nest.** A confirmation opened over a dialog takes a second trap, and each release refocuses its own opener.
- **Unmounting releases.** A trap whose subtree has left the tree ends and refocuses its opener. A dialog that just unmounts gives the keyboard back. Pass the node to `releaseTrap(node)` when another trap may have opened over yours, because a bare `releaseTrap()` ends the innermost one.
- **Focus enters once per frame.** A `ref` runs before the node's children exist, so a trap taken from a `ref` sees an empty box. The runtime moves focus into the innermost trap after the frame's tree is built, so the caret is inside the dialog on the frame that mounts it.
- **An empty trap falls back to its root.** A dialog that holds only a sentence still has focus, so it can still answer Escape.

Escape needs no stack. Every overlay that takes the keyboard traps focus, so a dialog binds Escape on its own content, and the key cannot reach a dialog below it.

[`Dialog`](/components/dialog) is a trap with an entrance, a backdrop and the semantics already attached. Use it first, and take a trap yourself only for something the library does not have.

## Tab stops

`focusable` says a node may hold focus. `tabStop` says whether Tab lands on it:

```tsx
<column focusable tabStop={false}>
  ...
</column>
```

That pair is the browser's `tabindex="-1"`: a press and `focus()` reach the node, and Tab skips it. A dialog body that must hold focus without being a place to tab to uses it, and `Dialog` sets it for you. `tabStop` does nothing on a node that is not focusable, and it does not change the order.

A hidden (`visible={false}`) or disabled subtree has no tab stops and cannot take focus from code, as `display: none` and a disabled fieldset behave in a page. The fields of an [editing group](/interaction/building-an-editor) are one tab stop.

## Autofocus

`autoFocus()` goes on the node that should take the caret. It needs no ref, no service and no lifecycle hook. On a component, pass it in `rootModifiers`, which puts it on the control itself, as the example does for the reason field.

- It fires on the node's **first layout**, when the node is in the tree and on screen.
- It fires once, so a panel laid out again does not take focus back from where the person moved it.
- It decides where focus lands inside a trap. Without it, a trap starts on its first tab stop.
- `autoFocus({ preventScroll: true })` takes focus without scrolling, for a region that is focused so a screen reader reads it.

## One stop for a group

A group whose items are all tab stops makes a person press Tab once per item to get past it. Like ARIA, the pattern here is one tab stop for the group, with the arrow keys moving the choice inside it. Focus stays on the container, which handles the arrows, and the chosen item shows its own selection colour. [RadioGroup](/components/radio-group), [Tabs](/components/tabs), [Tree](/components/tree) and [DataTable](/components/data-table) work this way. The bowl shelf on [pointer and keyboard events](/interaction/pointer-and-keyboard) is a small one.

## The focus ring

`focusRing()` draws a ring around the node that holds focus, when that focus is worth showing. Like the browser's `:focus-visible`, it shows for focus the keyboard moved or code placed, and stays hidden after a pointer press until the next key. A modifier can ask the same question with `host.isFocusVisible()`.

| Option   | Default               | What it is                                    |
| -------- | --------------------- | --------------------------------------------- |
| `color`  | the `focusRing` token | A palette name or a colour                    |
| `width`  | 2                     | The thickness of the ring                     |
| `offset` | 2                     | The space between the node's box and the ring |
| `radius` | the node's, grown     | The corner radius                             |
| `after`  | unset                 | `'children'` paints the ring over the content |

The ring is painted with the node, so a scroll container clips it at the same edge as the row it marks. It sits `offset` pixels outside the box, so it never covers a border, and its radius follows the node's corners. Every control in `gesso-components` already has one. Declare yours once at module scope, `const RING = focusRing()`, and add it to an element's `modifiers`.

Focus moved by the keyboard or by code scrolls the node into view. Focus moved by a press does not, because the person can already see what they pressed.

## Next

[Text editing and IME](/interaction/text-editing-and-ime) is what happens once a field holds focus.
