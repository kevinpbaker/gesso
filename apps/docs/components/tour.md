---
description: 'Tour: a guided walk through a screen that dims everything but one element and explains it in a card beside it, with its props and how a step names what it points at.'
---

# Tour

`Tour` walks a reader through a screen one element at a time.
Everything but the element dims, and a card beside it says what the
element is, with Back, Next and a count. Use it to introduce a screen
the first time someone sees it.

<LiveExample id="tour" height="320" />

<<< @/src/examples/TourExample.tsx#tour

The tour opens on the order summary. Next moves the lit hole to Mark as
packed, then to Print label, and Done ends the tour. Escape, or the
card's ✕, ends it at any step. Take the tour starts it again.

## Naming what a step points at

A step's `target` names its element in one of two ways.

**By name**, from anywhere. Give the element the `tourAnchor` modifier
with a name, and give the step that name, as the order summary does.
Nothing has to be passed down to the component that draws the element.
If several elements hold one name, as when a screen is drawn twice, a
tour takes the one nearest to it in the tree.

**By ref**, for an element the screen draws itself. Give the element a
`tourTarget()` as its `ref`, as the two buttons do. It is a cell,
because a component runs before the refs of what it draws are called.

A step whose element is not drawn yet waits for it. With
`anchorTimeout`, it waits that long at most: the card waits in the
middle of the dim, and then the step is skipped. A step with no
`target` centres its card.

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

| Prop            | Default   | What it does                                                                                                                                                              |
| --------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `steps`         | none      | The steps, in order                                                                                                                                                       |
| `step`          | none      | The step shown, from 0, for an application that owns it; `null` hides it                                                                                                  |
| `defaultStep`   | `0`       | The step it starts at, for a tour that owns its own                                                                                                                       |
| `onStepChange`  | none      | Called with the step it asks for, and `null` when it ends                                                                                                                 |
| `anchorTimeout` | none      | How long a step waits for a target not drawn yet, in ms, before it is skipped; without it, as long as it takes                                                            |
| `paused`        | `false`   | Draws nothing while true, keeping its step: for an app's own modal that opens mid-tour and must not be under the dim. The tour shows the same step again when it is false |
| `padding`       | `8`       | Room between the target and the edge of the lit hole, in pixels                                                                                                           |
| `radius`        | theme     | The corner radius of the hole; the theme's sheet radius when not given                                                                                                    |
| `blocks`        | `outside` | What the dim takes presses from: `outside`, `all` or `none`                                                                                                               |
| `modal`         | `true`    | Whether the card keeps the keyboard. `false` lets the target take it, for a step where the reader types in a field                                                        |
| `dim`           | `scrim`   | The colour of the dim                                                                                                                                                     |
| `advance`       | `'next'`  | How the person moves on from each step, unless a step says otherwise                                                                                                      |
| `arrow`         | none      | An arrow on the card's edge facing the target: `true`, or a colour                                                                                                        |
| `cardWidth`     | `280`     | The card's width, or `{ min, max }` to fit its words between the two. Never wider than where the tour is drawn                                                            |
| `cardInset`     | `0`       | Room kept between the card and the screen's edges: the card is never wider than the screen less this each side, and is moved in from an edge it would touch               |
| `motion`        | Gesso's   | The glide between steps, the dim fading in and the card coming in. Read when the tour mounts                                                                              |
| `counter`       | `2 of 6`  | The count's words from the step (from 1) and the number of steps                                                                                                          |
| `card`          | Gesso's   | Draws the inside of the card from a `TourCard`; see below                                                                                                                 |
| `doneLabel`     | `'Done'`  | The last step's button                                                                                                                                                    |

The tour is controlled by `step` and `onStepChange` together, and owns
its step otherwise: `<Tour steps={…} />` with neither opens on its
first step and walks itself. The full list is in the
[API reference](/reference/api).

## Steps done by doing them

`advance` says how the reader moves on. `next`, the default, is the
card's Next. `action` is doing what the step asks: a press on the
target moves the tour on after the target has acted, and the card has
no Next. `both` allows either. A step that asks for a press needs
`blocks: 'outside'`, so the target can take it.

A step can need something opened first, such as a filter in a sheet.
Its `onEnter` runs as the step opens, before its target is looked for,
and its `onLeave` as it closes. Both get the step's place and `next`,
`back` and `end`. The target is waited for, so a sheet that takes a
frame or two to open is fine.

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

The hole is laid over the target with the overlay layer's
`placement: 'over'`, so it follows the target through scrolling and
layout. Between steps it glides from one target to the next, and a
target out of view is scrolled into view first.

`blocks` says what the dim takes presses from. `outside`, the default,
leaves the target pressable and nothing else. `all` takes presses on
the target too, for a step that only explains it. `none` takes none,
and the dim is only a picture. `dim` is its colour, the theme's `scrim`
by default.

## The card

The card sits beside the hole and glides with it; a card that would run
off the screen flips to the other side. `arrow` adds an arrow on the
edge that faces the target.

`card` draws the inside of the card yourself. It gets a `TourCard`: the
step's `title` and `body`, `counter`, `first`, `last`, `canNext`,
`nextLabel`, `waiting`, and `next`, `back` and `end`. The tour keeps
the card's width, place, glide, arrow, keyboard and name.

## Keyboard

The card has the keyboard while it is open. Escape ends the tour, as
the card's ✕ does, and the arrow keys step through it. With
`modal={false}` the target can take the keyboard from the card, so a
reader can type in a field the step points at. A step whose target
holds the field the reader last typed in gives focus back to that
field, so they can carry on after Next.

## What a screen reader hears

The card is a `dialog` named by the step's `title`. While the dim takes
presses the card is `modal`, and it controls the target when the
target can be pressed. So a screen reader, or an
[AI agent's outline](/structure/agents-and-mcp), reaches the card and
the target and not the page under the dim.

## For a design tool

`toursUnder(root)` lists the tours drawn under a node, with their steps
as plain data, and `toursChanged` says when one mounts or unmounts. A
tour drawn inside an
[`OverlayScope`](/layout/positioning-and-overlays#the-overlay-layer)
dims only that scope. Both are in the [API reference](/reference/api).

## When to use something else

- One label on one control: [Tooltip](/components/tooltip).
- A single notice that needs no walk: [Toast](/components/toast).
- A question the reader must answer: [Dialog](/components/dialog).

## Next

[Card](/components/card) starts the layout components: a surface that
groups related content. [Restyling the controls](/components/restyling)
shows how to change the look of the overlays on these pages.
