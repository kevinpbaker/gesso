---
description: Delete a row behind a confirmation dialog, with the keyboard handed back on cancel, moved to Undo on confirm, and a toast that ends the undo window.
---

# A dialog flow

Deleting something people care about takes three steps: ask, delete, and offer a way back. This recipe builds that flow on Juniper Ceramics' product list with [`Dialog`](/components/dialog), [`Toast`](/components/toast) and [`Button`](/components/button). The parts are all in the library; the recipe is about where the keyboard goes between them.

<LiveExample id="recipedialog" height="380" />

Press Tab to reach a mug's Delete button and Enter to open the dialog. Tab stays on the dialog's two buttons. Escape or `Keep it` puts the keyboard back on the row's Delete. `Delete` removes the row and puts the keyboard on `Undo`, so Enter again brings the mug back.

## The flow, as cells

<<< @/src/examples/RecipeDialogExample.tsx#flow

The flow needs no state machine type. Four cells say where it is:

| Cell         | Holds                                                                  |
| ------------ | ---------------------------------------------------------------------- |
| `asking`     | the product the dialog asks about, kept after it closes                |
| `dialogOpen` | whether the dialog is up                                               |
| `deleted`    | the last deletion: the product and the index it had                    |
| `undoOpen`   | whether that deletion can still be undone, which is the toast's `open` |

`asking` is not cleared when the dialog closes, so the dialog's title stays the same while it fades out. `deleted` keeps the index, so Undo puts the mug back where it was and not at the end of the list.

## Delete after the dialog closes

`confirm` does not delete. It notes the answer and closes the dialog, and `closed`, the dialog's `onClose`, does the deletion. The order matters for focus:

1. While a dialog is up, it holds a focus trap. Focus from code cannot land outside the trap, so a button in the page cannot take focus yet.
2. A dialog keeps the trap until it has finished closing, which is after its fade-out. Then it reports `onClose`.
3. By then the trap has given focus back to the row's Delete button. `closed` removes that row, and the Undo button appears in its place.

Delete in `confirm` instead, and the Undo button appears while the trap still holds, so it cannot take focus. Then the trap tries to give focus back to a button that has left the tree, and focus goes nowhere. [Focus and traps](/interaction/focus-and-traps) explains traps in full.

Every close goes through `onClose`: Escape, a press on the backdrop, `Keep it` and `Delete`. That is why `closed` checks `confirmed` and resets it each time.

## The screen

<<< @/src/examples/RecipeDialogExample.tsx#screen

### A name for each Delete

Each row's button shows "Delete", but its `label` is "Delete Speckled mug". Four buttons all named "Delete" are four identical announcements to a screen reader. The button's `children` draw the short word, and `label` stays the accessible name.

### Undo takes the keyboard

The Undo button carries `rootModifiers={[autoFocus()]}`. `autoFocus()` takes focus the first time its node is laid out, and only then. The button sits in an `Each` keyed by the deleted product, so deleting a second mug builds a new button, and that one takes focus too.

The Undo lives in the page and not in the toast. A toast takes no focus, by design: a notice that took the keyboard from the person would interrupt what they are doing. So the toast only announces.

### The toast ends the undo window

The toast's `open` is `undoOpen`, and its `onClose` is `letGo`. When its timer closes it after 5 seconds, `undoOpen` turns false, and the Undo button goes with it. The message and the button always agree about whether the deletion can still be undone.

`dismissible={false}` takes away the toast's close button, which would be one more Tab stop in a place the page does not predict. The toast is a `status`, not an `alert`, so a screen reader finishes what it is saying first.

## Next

[An appearance setting](/recipes/appearance-setting) adds a light, dark and system choice that reaches outside the app to the platform.
