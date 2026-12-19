---
description: 'Give an application undo and redo with UndoStack: named entries, coalesced runs, groups, and the one keyboard path that shares Mod+Z with a text field.'
---

# Undo and redo

`UndoStack` is the application's undo: a stack of named entries, each
the two functions that make and unmake one change. A component pushes
an entry when it changes something, and a button, a menu item or Mod+Z
drives the stack.

The example is a stocktake at Juniper. Step a count up a few times,
remove a product, then press Undo, Redo, or Ctrl+Z (Cmd+Z on a Mac)
with focus outside the fields:

<LiveExample id="undo" height="260" />

<<< @/src/examples/UndoExample.tsx#stock

The stack knows nothing about your state and listens to nothing. The
two functions are the whole coupling, so it works with internal state,
a service or a channel's commands alike.

## Registering it

The stack is a service, so an application registers one and every
screen injects the same one:

<<< @/src/examples/UndoExampleWorker.ts#register

For a stack per document, make one with `new UndoStack()` and pass it
down. It keeps 100 entries and drops the oldest first;
`new UndoStack({ limit })` changes that.

## Write an entry as a position, not a step

Each `undo` and `redo` should put its subject somewhere absolute: "set
the Fog bowl count to 39", "put Moss planter back at row 3". A position
is still right after other changes; "one less" or "back by one" is not.
In the example, `remove` records the row's index and `putBack` inserts
at it.

A push made while the stack is running an `undo` or a `redo` is
ignored, so an undo that calls the same function the screen calls does
not record a new entry.

## Coalescing

A typed name reports a keystroke and a drag reports every row it
crosses, but a person means each as one change. Entries pushed one
after another with the same `coalesce` key become one entry: the first
one's `undo`, the last one's `redo` and label, and the steps between
are released. That is why three steps up on one count are one Undo, and
why a long drag does not keep a closure for every row it crossed.

`endRun()` closes the run, so the next push starts a new entry whatever
its key. Call it when a gesture ends:

```ts
reorderable({
  list: 'queue',
  index,
  onMove: commit,
  onDragChange: dragging => {
    if (!dragging) {
      undo.endRun();
    }
  }
});
```

An `undo()`, a `redo()` and a `transact` also end the run. A push with
a different key, as when you move to another count, starts its own
entry anyway.

## Groups

`transact` puts several pushes under one entry, for a change the
application makes as several calls and a person made as one press:

```ts
undo.transact('Mark all packed', () => {
  for (const id of selected) {
    setPacked(id, true);
  }
});
```

Undoing runs the group's undos in reverse, and redoing runs its redos
in order. Unlike a coalesced run, a group keeps every step.

## Reading the stack

`canUndo`, `canRedo`, `undoLabel` and `redoLabel` are computed cells,
so the example's buttons bind them:

```tsx
<Button
  label={computed(() => (undo.undoLabel.value === null ? 'Undo' : `Undo ${undo.undoLabel.value}`))}
  disabled={computed(() => !undo.canUndo.value)}
  onClick={() => undo.undo()}
/>
```

The labels change only when the words change, so a menu bound to them
does not redraw on every step of a drag. A [Menu](/components/menu)
item takes the same cells.

## Mod+Z, and the field's own undo

`registerUndoShortcuts` puts Mod+Z, Mod+Shift+Z and Mod+Y on a shortcut
registry, the same registry a command palette lists, and the root's
`shortcuts({ registry })` modifier listens for them. See
[Shortcuts](/interaction/shortcuts).

<<< @/src/examples/UndoExample.tsx#keys

A `TextInput` or a `NumberInput` keeps its own undo over its own text,
because only the field knows the caret and which keystrokes belong
together. `UndoStack` cannot see inside a field. Give
`registerUndoShortcuts` the focused node through `focused`, and the
shortcut steps aside while focus is in something being typed into: in
a field Mod+Z undoes typing, and anywhere else it undoes the
application's last change. Without `focused`, the root shortcut would
take Mod+Z before the field saw it. With nothing to undo, the shortcut
is not offered, so the key falls through to whatever else wants it.

## Optimistic writes

An undo of an optimistic change is another optimistic change, so
`undoable` wraps a [`mutate`](/recipes/loading-and-saving) instead of
setting the cell behind it:

```ts
const like = mutate(liked, toggled, id => api.favourite(id));
const toggleLike = undoable(undo, like, id => id, { label: id => `Like ${id}` });
```

The third argument returns the argument that undoes this one; for a
toggle that is the same one. A write the server refuses records
nothing, because `mutate` has already put the cell back.

## What does not belong on the stack

A change whose subject is gone. After a queue is emptied, a document
closed or an account signed out, every entry names something the
person can no longer see. Call `clear()`, which empties both
directions, as a text field does when its whole text is replaced.

## Next

[Remembering state](/structure/persistence): keeping state across a
reload, which the undo stack does not.
