---
description: 'Tour: a guided walk through a screen that dims everything but one element and explains it in a card beside it, with its props, how targets are named, and how it behaves in an OverlayScope.'
---

# Tour

A guided walk through a screen, one element at a time. Everything but
the element dims, and a card beside it says what it is, with Back,
Next and a count. Reach for it to introduce a screen the first time a
person sees it, or to show a design's walkthrough as it would run.

<LiveExample id="tour" height="320" />

<<< @/src/examples/TourExample.tsx#tour

## Naming what a step points at

A step points at an element in one of two ways.

**By name**, from anywhere. Give the element the `tourAnchor` modifier
with a name, and give the step that name as its `target`:

```tsx
// Inside the component that draws the filters, however deep.
<row modifiers={[tourAnchor('quality-filters')]}>…</row>

// On the screen.
<Tour steps={[{ target: 'quality-filters', title: 'Quality filters' }]} />
```

Nothing is passed down from the screen to the component that draws
the element, which is how an app's walkthrough anchors work: the
anchor sits in the template, and the walkthrough names it. Several
elements may hold one name, as a screen drawn twice holds each of its
names twice. A tour takes the holder nearest to it in the tree, the one
in its own copy of the screen, and between two as near, the one that
took the name first.

**By ref**, for an element the screen draws itself. A `tourTarget()`,
given to the element as its `ref`, is a cell rather than the element
because a component runs before the refs of what it draws are called.

Either way, the step learns where its element is once it is drawn, and
a step whose element is not drawn yet waits for it rather than
pointing at nothing.

| Step field | What it does                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| `target`   | The element it shows: a `tourAnchor` name or a `tourTarget()`. Without one, the card is centred      |
| `title`    | The card's heading, and its name for a screen reader                                                 |
| `body`     | A sentence or two under the title                                                                    |
| `side`     | `'bottom'` (default), `'top'`, `'start'` or `'end'`: the side of the target the card is on           |
| `padding`  | Room around this step's target, in place of the tour's `padding`: `0` for a bar at the window's edge |
| `radius`   | The corner radius of this step's hole, in place of the tour's `radius`: `999` for a round chip       |
| `blocks`   | What this step's dim takes presses from, in place of the tour's `blocks`                             |

## Props

| Prop           | Default   | What it does                                                             |
| -------------- | --------- | ------------------------------------------------------------------------ |
| `steps`        | none      | The steps, in order                                                      |
| `step`         | none      | The step shown, from 0, for an application that owns it; `null` hides it |
| `defaultStep`  | `0`       | The step it starts at, for a tour that owns its own                      |
| `onStepChange` | none      | Called with the step it asks for, and `null` when it ends                |
| `padding`      | `8`       | Room between the target and the edge of the lit hole, in pixels          |
| `radius`       | theme     | The corner radius of the hole; the theme's sheet radius when not given   |
| `blocks`       | `outside` | What the dim takes presses from: `outside`, `all` or `none`              |
| `dim`          | `scrim`   | The colour of the dim                                                    |
| `doneLabel`    | `'Done'`  | The last step's button                                                   |

Like every stateful control, it is controlled by `step` and
`onStepChange` together, and owns its own step otherwise: a `<Tour
steps={…} />` with neither is shown from its first step and walks
itself.

A screen showing its tour at a later step, beside the screen as
written, wraps the screen in
[`StartingInputs`](/guide/cells-and-bindings#a-screen-at-a-moment)
with `of` set to `{ Tour: { step: 1 } }`.

## The dim and the hole

The dim is the shadow of a rounded box laid over the target with
`placement: 'over'`, the overlay placement that lays an entry over its
anchor at the anchor's size, grown by the offset. So the hole follows
the target through scrolling and layout, as a tooltip follows its
anchor. From one step to the next the hole glides, over the design's
`normal` motion, from where it was to the new target; a step with no
target shrinks it to a point in the middle of the last one, and the
target after grows out of one. On a settled clock, a design tool's
board, it is there at once. Around the hole, boxes reaching past the screen take every
press and wheel, so the page under the dim stays as the tour left it;
the target itself, in the hole, can still be pressed. The card has the
keyboard while it is open: Escape ends the tour, as its ✕ (End tour) does for the pointer, and the arrow keys
step through it.

`blocks` says what the dim takes presses from, for the tour or for one
step. `outside`, the default, is the above: the target can be pressed,
nothing else. `all` takes presses on the target too, for a step that
only explains it. `none` takes none, and the dim is only a picture. The
hole's corners take the step's `radius`, else the tour's, else the
theme's sheet radius, and glide from one step's to the next with the
hole. `dim` is its colour, the theme's `scrim` by default.

While the dim takes presses, the card is modal, as a dialog is, and it
controls the target when the target can be pressed. So an agent's
outline of what a person can reach lists the card and the target, and
leaves out the page under the dim.

## For a design tool

`toursUnder(root)` lists the tours drawn under a node, and `toursChanged` says when one is mounted or unmounted: each one's steps
as plain data (title, body, the anchor name it points at, side and
padding), the step shown, and `target(at)`, the element a step points
at now. A design tool draws every step of a walkthrough from it, lists
the steps, or hands them off as an app's walkthrough definition.

## Inside an OverlayScope

A tour drawn inside an [`OverlayScope`](/layout/positioning-and-overlays#the-overlay-layer)
dims that scope and nothing else, which is how a design tool plays a
screen with a tour on it: the dim covers the played screen, scaled and
clipped with it, and the tool around it stays usable. On a settled
clock, a design tool's board, the dim and the card are drawn at rest.

## What this page was checked against

`Tour.spec.ts` mounts a tour of three steps and asserts that the hole
is the first target grown by the padding, with the card under it; that
a press on the dim reaches nothing while one in the hole reaches the
target; that Next glides the hole, the same dim, part way and then
onto the next target, Back moves it back, a step with no target
centres its card and shrinks the hole to a point in the middle of the
last target, and Done ends the tour, reporting each step asked for; that Escape ends it; and that a `null` step shows nothing.
A third set presses through each `blocks`, reads a step's radius over
the tour's and the dim's colour, and reads the card's `modal` state and
the target it controls; the outline spec checks that a modal record
leaves what it controls in reach. A second set points steps at `tourAnchor` names inside a component of
their own, draws one screen twice with each copy's tour on its own
copy's elements, waits for a named element drawn later, and reads the
steps back with `toursUnder`. A layout spec checks that `placement: 'over'` lays a node over its
anchor, grown by the offset. The spec beside the example walks it to
the end and starts it again.
