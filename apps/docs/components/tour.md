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
pointing at nothing. Given `anchorTimeout`, it waits that long at
most: its card waits in the middle of the dim, saying so, and the step
is skipped if the element is not drawn by then, on to the next step,
or back to the one before when the person was going back.

| Step field      | What it does                                                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `target`        | The element it shows: a `tourAnchor` name or a `tourTarget()`. Without one, the card is centred                                                                                                              |
| `title`         | The card's heading, and its name for a screen reader                                                                                                                                                         |
| `body`          | A sentence or two under the title                                                                                                                                                                            |
| `side`          | `'bottom'` (default), `'top'`, `'start'` or `'end'`: the side of the target the card is on. Or a list, tried in order: `['bottom', 'top', 'end', 'start']` opens the card on the first side it fits on whole |
| `anchorTimeout` | How long to wait for this step's target, in ms, in place of the tour's `anchorTimeout`                                                                                                                       |
| `padding`       | Room around this step's target, in place of the tour's `padding`: `0` for a bar at the window's edge                                                                                                         |
| `radius`        | The corner radius of this step's hole, in place of the tour's `radius`: `999` for a round chip                                                                                                               |
| `blocks`        | What this step's dim takes presses from, in place of the tour's `blocks`                                                                                                                                     |
| `advance`       | `'next'` (default), `'action'` or `'both'`: how the person moves on; see below                                                                                                                               |
| `onEnter`       | Called as the step opens, before its target is looked for: open the sheet it is in                                                                                                                           |
| `onLeave`       | Called as the step closes: close what `onEnter` opened                                                                                                                                                       |

## Props

| Prop            | Default   | What it does                                                                                                                                                                   |
| --------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `steps`         | none      | The steps, in order                                                                                                                                                            |
| `step`          | none      | The step shown, from 0, for an application that owns it; `null` hides it                                                                                                       |
| `defaultStep`   | `0`       | The step it starts at, for a tour that owns its own                                                                                                                            |
| `onStepChange`  | none      | Called with the step it asks for, and `null` when it ends                                                                                                                      |
| `anchorTimeout` | none      | How long a step waits for a target not drawn yet, in ms, before it is skipped; without it, as long as it takes                                                                 |
| `paused`        | `false`   | Draws nothing while true, keeping its step: for an app's own modal that opens mid-tour and must not be under the dim. The tour shows the same step again when it is false      |
| `padding`       | `8`       | Room between the target and the edge of the lit hole, in pixels                                                                                                                |
| `radius`        | theme     | The corner radius of the hole; the theme's sheet radius when not given                                                                                                         |
| `blocks`        | `outside` | What the dim takes presses from: `outside`, `all` or `none`                                                                                                                    |
| `dim`           | `scrim`   | The colour of the dim                                                                                                                                                          |
| `advance`       | `'next'`  | How the person moves on from each step, unless a step says otherwise                                                                                                           |
| `arrow`         | none      | An arrow on the card's edge facing the target: `true`, or a colour                                                                                                             |
| `cardWidth`     | `280`     | The card's width, or `{ min, max }` to fit its words between the two; never more than the tour is drawn in ; it may be a stream, as a phone's width is once the screen has one |
| `cardInset`     | `0`       | Room kept between the card and the screen's edges: the card is never wider than the screen less this each side, and is moved in from an edge it would touch                    |
| `counter`       | `2 of 6`  | The count's words from the step (from 1) and the number of steps                                                                                                               |
| `card`          | Gesso's   | Draws the inside of the card from a `TourCard`; see below                                                                                                                      |
| `doneLabel`     | `'Done'`  | The last step's button                                                                                                                                                         |

Like every stateful control, it is controlled by `step` and
`onStepChange` together, and owns its own step otherwise: a `<Tour
steps={…} />` with neither is shown from its first step and walks
itself.

A screen showing its tour at a later step, beside the screen as
written, wraps the screen in
[`StartingInputs`](/guide/cells-and-bindings#a-screen-at-a-moment)
with `of` set to `{ Tour: { step: 1 } }`.

## Steps done by doing them

A step's `advance` says how the person moves on. `next`, the default,
is the card's Next. `action` is doing what the step asks: a press on
its target moves the tour on, after the target has acted on it, and the
card has no Next (on the last step the press ends the tour). `both` is
either. A step that asks for a press wants `blocks: 'outside'`, so the
target can take it.

A step can need something opened first: a filter in a sheet, a row in
a tray. Its `onEnter` runs as the step opens, before its target is
looked for, and its `onLeave` as it closes, for another step or because
the tour ended. Both are given the step's place and `next`, `back` and
`end`, for a step that completes itself some other way. The target is
waited for, so a sheet that opens over a frame or two is fine. A tour
started at a later step, as a design tool's board draws one, runs that
step's `onEnter`.

```tsx
const filters = internalState(false);
<Tour
  steps={[
    { target: 'quality-filters', title: 'Try one', advance: 'action' },
    {
      target: 'price',
      title: 'Set a price',
      onEnter: () => (filters.value = true),
      onLeave: () => (filters.value = false)
    }
  ]}
/>;
```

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
leaves out the page under the dim. A target that is only layout, such
as a row of filters, is listed by the controls in it.

A step's target is scrolled into view as the step opens, with the
hole's room around it, the way a walkthrough brings a pill half past
the edge of a row of them to where it can be seen. A target already in
view does not move. The hole and the card follow it through the scroll.

## For a design tool

`toursUnder(root)` lists the tours drawn under a node, and `toursChanged` says when one is mounted or unmounted: each one's steps
as plain data (title, body, the anchor name it points at, side and
padding), the step shown, `target(at)`, the element a step points
at now, `card()`, the card as shown, and `node`, where the `Tour` is
drawn. A design tool draws every step of a walkthrough from it, lists
the steps, checks each target is drawn and each card fits, credits
what is wrong inside the card to the line that wrote the `Tour`, or
hands the steps off as an app's walkthrough definition.

## The card

The card is placed beside the hole and travels with it: from one step
to the next it glides on the same motion as the hole, and its words
change as it sets off. `arrow` adds a small arrow on the edge of the
card that faces the target, at the target's middle, on whichever side
the card ended up (a card that would run off the screen flips).

A design whose card is not Gesso's draws its own with `card`. It is
given a `TourCard`: the step's `title` and `body`, `at` and `count`,
`counter` (worded by the tour's `counter`, such as `(step, count) =>
`${step} / ${count}``), `first`, `last`, `canNext` (false on a step
done by doing it), `nextLabel`, `waiting` (true while the step's
target is waited for, for the card's loader), and `next`, `back` and
`end`. The tour
keeps the card's width (`cardWidth`), its place and glide, the arrow,
the keyboard and the card's name for a screen reader; `card` draws
everything inside, its background and corners included, and `arrow`
takes that background's colour.

```tsx
<Tour
  arrow="white"
  cardWidth={320}
  counter={(step, count) => `${step} / ${count}`}
  card={card => (
    <column width={percent(100)} padding={16} gap={8} backgroundColor="white" borderRadius={12}>
      <text text={card.title} textStyle="title" />
      <text text={card.body} />
      <row>
        <text text={card.counter} flex={1} />
        {card.canNext ? <Button label={card.nextLabel} onClick={card.next} /> : null}
      </row>
    </column>
  )}
  steps={steps}
/>
```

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
A fifth set checks that the card glides part way with the hole and
stays beside it, that the arrow sits half out of the card's edge facing
the target, under its middle, moves to the other edge when the card is
above, and is gone for a step with no target, and that a card of the
design's own is drawn at its width with its own count and still answers
to its name and Escape. A fourth set presses an action step's target and sees it act and then
the tour move on, ends a `both` step from its target, leaves a `next`
step where it is when its target is pressed, opens a named target's
sheet in `onEnter` and closes it in `onLeave`, and runs the hook of a
step a tour starts at. A third set presses through each `blocks`, reads a step's radius over
the tour's and the dim's colour, and reads the card's `modal` state and
the target it controls; the outline spec checks that a modal record
leaves what it controls in reach. A second set points steps at `tourAnchor` names inside a component of
their own, draws one screen twice with each copy's tour on its own
copy's elements, waits for a named element drawn later, and reads the
steps back with `toursUnder`. A layout spec checks that `placement: 'over'` lays a node over its
anchor, grown by the offset. The spec beside the example walks it to
the end and starts it again.
