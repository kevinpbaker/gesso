---
description: 'Build a drawing or diagram editor on the canvas editing kit: your app keeps and paints the shapes, and the kit chooses, moves, resizes, snaps, reads out and puts every shape in the semantics tree.'
---

# Canvas editing

A drawing program, a diagram editor and a CAD part editor share one canvas: a click chooses a shape, a drag on empty space draws a marquee, a chosen shape has handles, a drag snaps to what is near, and Undo takes a whole drag back. The **canvas editing kit** in `gesso-components` is that canvas. Your app keeps its shapes, its model and its painting. The kit handles the pointer, the keys, the overlay and the semantics tree.

<LiveExample id="canvasediting" height="420" />

Drag a shape or a handle. Hold Shift to keep a corner's proportions or a line's angle, and hold ⌘ or Ctrl to drag without snapping. Choose Rectangle and drag to draw one. Focus the canvas, then use the arrows to nudge, Alt and an arrow to resize, Tab to walk the shapes and Delete to delete.

<<< @/src/examples/CanvasEditingExample.tsx#editor

## Who does what

- **Your app describes its shapes** as a list of `CanvasShape`: an id, a box in the canvas's pixels, a name, and optionally its own handles, hit test and snap points. Rebuild the list from your model with a `computed`, as for any view.
- **The kit reports edits** as `CanvasEdit`s: a move, a resize, a handle dragged, a shape drawn. Your app changes its model, and the new list moves the shapes.
- **Your app paints its shapes** as the editor's children, with a `paint` node or with ordinary nodes. The kit paints its overlay over them.

## Edits are totals, and each is one undo step

Every edit goes `start`, then any number of `live`, then `end` or `cancel`. Each value is the total since `start`, not a step: a move with `dx: 30` is 30 pixels from where the shapes were when the drag began. Keep the model as it was at `start`, apply each edit to that, and put it back on `cancel`, as the example's `onEdit` does. A drag is then one undo step however many frames it took, and Escape undoes it exactly. Your app can also change shapes the edit did not name, such as a dimension that follows the corner it measures.

A key is an edit too: a `start` and an `end` together, so the arrows go through the same `onEdit`.

| Kind     | Fields                                          | Made by                                       |
| -------- | ----------------------------------------------- | --------------------------------------------- |
| `move`   | `ids`, `dx`, `dy`                               | A drag on a chosen shape, or an arrow key     |
| `resize` | `ids`, `handle` (`'nw'` to `'w'`), `from`, `to` | One of the eight handles, or Alt and an arrow |
| `handle` | `id`, `handle`, `from`, `to`                    | A handle of a shape's own, such as a line end |
| `draw`   | `tool`, `from`, `to`                            | A drag with a tool                            |

Every edit also has `phase`, `snap` (what it snapped to, or `null`) and `modifiers` (Shift and Alt). Several shapes resized together get one `resize` with the box round all of them as `from` and `to`: scale each shape by the change, as the example does.

## The shapes

<<< @/src/examples/CanvasEditingExample.tsx#model

| Field         | What it does                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `id`          | Stable across rebuilds. Selections and edits name the shape by it                                  |
| `bounds`      | Its box in the canvas's pixels, y down                                                             |
| `label`       | Its name to a screen reader and an agent. Say what it is and its size                              |
| `description` | More, said after the name                                                                          |
| `handles`     | `'box'` (eight handles, the default), `'none'`, or a list of its own                               |
| `locked`      | Not chosen by a click or a marquee. Still in the semantics tree, disabled                          |
| `hit`         | Whether a point is on it. Its box when left out; a line needs its own                              |
| `snapPoints`  | What others snap to. Its corners, side middles and centre when left out                            |
| `anchor`      | The point a move snaps to the grid by, so its numbers stay round. Its top left by default          |
| `movesWith`   | The shapes it follows, such as a dimension glued to a corner. It is not snapped to while they move |

A `CanvasHandle` has an `id`, a point `at`, and optionally an `anchor` that Shift holds the angle round (a line end's other end), a `cursor`, `look: 'none'` for a handle you draw yourself, and `snaps: false` for a handle that steps by its own rule, such as a rotation handle in 15° steps.

## CanvasEditor

| Prop                | Default                                   | What it does                                                           |
| ------------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| `shapes`            | required                                  | The shapes in drawing order. The last is on top and is hit first       |
| `selection`         | none                                      | The chosen ids. Leave it out to let the editor keep its own            |
| `defaultSelection`  | `[]`                                      | Chosen at first, when the editor keeps its own selection               |
| `onSelectionChange` | none                                      | The selection changed                                                  |
| `onHoverChange`     | none                                      | The shape under the pointer changed, for a layers list to follow       |
| `tool`              | `null`                                    | A drawing tool. While set, a drag reports `draw` edits                 |
| `onEdit`            | none                                      | A move, a resize, a handle or a drawing                                |
| `onDelete`          | none                                      | Delete or Backspace with shapes chosen                                 |
| `onPress`           | none                                      | A press, first. Return true to keep the editor from choosing           |
| `snap`              | `{}`                                      | Snapping, below. `false` turns it off                                  |
| `readout`           | none                                      | The readout's words. `undefined` for the editor's own, `null` for none |
| `units`             | pixels                                    | `{ scale, unit, yUp? }`, so the readout speaks your units              |
| `marquee`           | `'touch'`                                 | Whether a marquee chooses what it touches or only what it holds whole  |
| `nudge`             | `1`                                       | Canvas pixels an arrow moves. Shift moves ten times as far             |
| `tabSelects`        | `true`                                    | With shapes chosen, Tab and Shift+Tab choose the next and the previous |
| `groupHandles`      | `true`                                    | Several chosen shapes share eight handles on the box round them        |
| `colors`            | theme                                     | The selection, hover, guide and handle colours                         |
| `focusRing`         | the control's ring, for the keyboard only | A ring while the canvas has the keyboard, after a click as well as Tab |
| `clickToDraw`       | `false`                                   | A click begins a shape and the next press ends it, as in CAD programs  |
| `typedValue`        | none                                      | Reads a typed size for the edit in progress. See below                 |
| `label`             | `'Canvas'`                                | The canvas's name to a screen reader                                   |

## Snapping

| Option       | Default | What it does                                                                |
| ------------ | ------- | --------------------------------------------------------------------------- |
| `reach`      | `8`     | Screen pixels a point must come within to snap, at any zoom                 |
| `grid`       | none    | A grid in canvas pixels, for what snaps to nothing else                     |
| `gridOrigin` | `0, 0`  | Where the grid lines cross                                                  |
| `angle`      | `45`    | Shift holds a line or a handle to multiples of this many degrees            |
| `toPoint`    | none    | Your own snaps, tried first: a tangent, a perpendicular, a point on a curve |
| `candidates` | none    | Every snap of yours in reach, best first. Tab steps through them            |

- **A move** puts a snap point of the moving shapes on a point of the others first, then lines up the moving box's edges and centre with theirs on each axis, with a guide, then uses the grid.
- **A handle or a drawn point** snaps to the nearest point in reach, with a mark, else lines up on either axis, else uses the grid.
- **Tab while dragging** steps to the next snap in reach, and Shift+Tab to the one before, when two snaps are close together, such as a hole's centre and a tangent to it.
- **A label** on a snap (`end`, `center`, `tangent`) is written beside the mark, so the person knows where the drag will land. The words are yours.

What a drag can snap to is decided when it begins, and a shape that moves with what is dragged is never a target.

## Drawing to size

With `clickToDraw`, a click with a tool begins a shape, the shape follows the pointer, and the next press ends it. A drag still draws.

With `typedValue`, a digit, `.`, `-`, `<` or `Ø` typed during a drag or a drawing opens the readout as a field. Backspace edits it, Escape clears it and Enter ends the edit at that value. The kit does not read the text, because what `480` means depends on your tool and units: `typedValue(text, edit)` returns the edit made exact, or `null` for text it cannot read. The pointer still sets the direction. With shapes chosen and nothing in progress, a typed value and an arrow move them by that much.

## Keyboard

The canvas is one tab stop.

| Key               | What it does                                               |
| ----------------- | ---------------------------------------------------------- |
| Arrows            | Move the chosen shapes by `nudge`, or ten times with Shift |
| Alt and an arrow  | Resize the chosen box from its right or bottom side        |
| Tab, Shift+Tab    | With shapes chosen, choose the next or the previous shape  |
| ⌘A or Ctrl+A      | Choose every shape that is not locked                      |
| Delete, Backspace | Call `onDelete` with the chosen shapes                     |
| Escape            | Cancel a drag, or else clear the selection                 |

Tab walks the shapes only while something is chosen, so Escape and then Tab leaves the canvas. Every other key passes on, so your own tool letters and shortcuts work as usual. A canvas's keys do things, so pass `focusRing` to show a ring whenever the canvas has the keyboard, not only after Tab as [focus rings](/interaction/focus-and-traps#the-focus-ring) usually do.

## Semantics

Painted shapes are pixels, and pixels are not in the semantics tree. The kit puts a node over each shape: an `option` named by the shape's `label`, `selected` while chosen, and disabled while `locked`. The canvas is a `listbox`, and the first chosen shape is its `activeDescendant`. A screen reader's activate, or an agent's `ui_press`, chooses a shape through its node, and the keys above then move and resize it, so the whole canvas works without a pointer.

## A canvas you already have

`CanvasEditor` is a focusable box with the kit wired in. Under it, `canvasEditing(ctx, options)` returns the pieces for a node you already have: `handlers` to spread on it, `handle` with the same handlers returning whether they did anything, the `overlay`, the `shapeNodes`, `modifiers`, `cursor` and `activeDescendant`. An app with tools of its own calls the kit's handlers from its own and keeps the rest. `show({ guides, snap, snapLabel, readout })` draws the kit's feedback for a drag your own tool runs.

The pure functions under both (`resizeRect`, `snapPoint`, `snapMove`, `holdAngle`, `readoutText`) need no canvas. `paintCanvasOverlay` and `paintReadout` paint the overlay from a state of your own, at the same size on screen at any zoom. See [painting](/rendering/painting).

## Next

The [property inspector](/components/inspector) is the panel beside the canvas, and [Shortcuts](/interaction/shortcuts) gives its tools their keys.
