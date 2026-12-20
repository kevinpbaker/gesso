---
description: 'Animate a node into the tree and out of it with motion() states, Presence and AnimatedList, and stagger a list as it arrives.'
---

# Enter and exit

An entrance says where a node starts before it moves to its place. An
exit is harder, because the node has already left the tree by the time
you want to animate it. `Presence` keeps rendering a child that it is
no longer given until the child's exit has finished, and then removes
it in the ordinary way.

<LiveExample id="presence" height="240" />

<<< @/src/examples/PresenceExample.tsx#presence

Choose **Refund** while the shipped notice shows: one notice leaves
while the other arrives, and both are on screen as they cross. Choose
**Dismiss**: the notice that leaves is the same node as before, still
drawn, and it is removed when its exit ends.

## Motion states

A **motion state** says where a node is relative to its place at rest.
It is plain data with these fields, every one optional:

| Field                       | What it means                                        |
| --------------------------- | ---------------------------------------------------- |
| `opacity`                   | Faded to this                                        |
| `x`, `y`                    | Logical pixels right of, and below, its place        |
| `scale`, `scaleX`, `scaleY` | Scaled about the node's centre                       |
| `rotate`                    | Radians, about the same centre                       |
| `rotateY`, `perspective`    | Turned about the vertical axis, seen from a distance |

All of them affect paint only, so a node that moves through them never
runs layout. A field that a state leaves out stays at rest, so
`{ opacity: 0 }` is a complete fade. To animate a width or a gap, use
[`transition`](/appearance/motion) instead.

`gesso-core` ships presets, named for where a node comes **from**:

| Preset                      | Default | What it is                                    |
| --------------------------- | ------- | --------------------------------------------- |
| `fade`                      |         | `{ opacity: 0 }`                              |
| `slideUp(distance)`         | 16      | Comes up from below                           |
| `slideDown(distance)`       | 16      | Comes down from above                         |
| `slideFrom(edge, distance)` | 24      | Comes from `left`, `right`, `top` or `bottom` |
| `scaleFrom(scale)`          | 0.92    | Grows into place                              |
| `rotateFrom(radians)`       |         | Turns into place                              |
| `pop(scale)`                | 0.9     | Small and invisible: a dialog or a toast      |

An array combines states, so `[fade, slideUp(12)]` fades in while it
rises. Translations and rotations add; scales and opacities multiply.

## The `motion()` modifier

`motion()` from `gesso-core` puts a state on one node:

- **`motion({ initial })`** is an entrance. The state is applied when
  the modifier attaches, before the first frame lays the node out, and
  then released. So the node is never seen at rest first.
- **`motion({ state })`** takes a state, or a cell or stream of states,
  and animates to each new one. `null` means rest:
  `state={computed(() => (pressed.value ? scaleFrom(0.97) : null))}`.

Both take a `duration`, an `easing` or a `spring`, with the names from
[the motion vocabulary](/appearance/motion#the-vocabulary), and a
`delay`. Each field animates on its own, so a node can finish its slide
while its fade is aimed somewhere new. For more than two stops, give
`state` a `keyframes([...])` of states with an `at` from 0 to 1.

## Presence

`Presence` from `gesso-framework` holds keyed children in a stack:

| Prop               | Type                   | Default      | What it does                                                      |
| ------------------ | ---------------------- | ------------ | ----------------------------------------------------------------- |
| `children`         | `UiChild \| UiChild[]` | none         | Keyed children; one that stops appearing is animated out          |
| `enter`            | `MotionStateInput`     | none         | Where a child starts; without it, a child just appears            |
| `exit`             | `MotionStateInput`     | none         | Where a child goes; without it, a child just goes                 |
| `timing`           | `MotionTiming`         | none         | One timing for both directions                                    |
| `mode`             | `'together' \| 'wait'` | `'together'` | Whether the arriving child waits for the departing one            |
| `holdUntilEntered` | `boolean`              | `false`      | `true`: the departing child stays still until the arrivals are in |
| `initial`          | `boolean`              | `true`       | `false`: the first children are shown without their `enter`       |
| `exitTimeout`      | `number`               | `2000`       | The longest a child may take to leave, in ms                      |

The key is the child's identity. A new key is one child leaving and
another arriving. A child that comes back before it has finished
leaving keeps its node, and with it its state and scroll position.

- **`mode: 'wait'`** builds the arriving child only after the departing
  one has gone. Do not use it with
  [shared elements](/appearance/shared-elements), which measure the
  element that is still there.
- **`holdUntilEntered: true`** keeps the departing child still, with no
  `exit`, until every arriving child has finished its `enter`; then it
  goes. Use it for a crossfade: an `enter` of `fade` over a child that
  stays opaque. Fading both at once lets what is behind them show
  through halfway.
- **`initial: false`** suits a screen that opens with its sheet already
  up: the first children are on show, not arriving.
- **`exitTimeout`** removes a child whose exit never ends, so a broken
  animation cannot keep a screen mounted.

Each child is laid out absolutely inside the `Presence`, so a child that
is leaving holds no space and the arriving one does not wait for it.
That is right for a notice, a dialog or a screen. It is wrong for a row
leaving a list, where the rows below must close the gap.

`RouterOutlet` takes a `transition` and then renders its screens through
`Presence`; [Routing](/structure/routing) shows it.

## A list: `AnimatedList`

`AnimatedList` keeps the same keyed children in the flow instead of a
stack. A row that stops appearing keeps its slot while its `exit` runs,
then the slot closes and the rows below move up. A row that arrives
pushes its neighbours aside and enters from `enter`.

```tsx
const rows = computed(() => orders.value.map(order => <OrderRow key={order.id} order={order} />));

<AnimatedList enter={[fade, slideUp(8)]} exit={fade} stagger={{ each: 'fast' }} gap={8}>
  {rows}
</AnimatedList>;
```

| Prop          | Type                            | Default    | What it does                                                     |
| ------------- | ------------------------------- | ---------- | ---------------------------------------------------------------- |
| `enter`       | `MotionStateInput`              | none       | Where a row starts                                               |
| `exit`        | `MotionStateInput`              | none       | Where a row goes in its slot; without it, the gap closes at once |
| `timing`      | `MotionTiming`                  | none       | One timing for both                                              |
| `stagger`     | `{ each, start?, limit? }`      | none       | Rows that arrive together enter one after another                |
| `layout`      | `AnimateLayoutOptions \| false` | a spring   | How rows move and a slot closes; `false` snaps the gap           |
| `direction`   | `'column' \| 'row'`             | `'column'` | Down the page, or across it                                      |
| `gap`         | `number`                        | none       | Space between rows                                               |
| `exitTimeout` | `number`                        | `2000`     | The longest a row may take to leave, in ms                       |

Rows must be keyed. Without a key, a row is its position, and removing
one looks like the last row leaving. A row that is leaving takes no
presses.

## Staggering

`stagger(index, { each, start, limit })` gives the delay for the row at
`index`: `start + min(index, limit) × each`. `each` and `start` take a
duration name or milliseconds. Rows past `limit` start with the last one
that waited, so a long list does not end with a long wait:

```ts
motion({ initial: [fade, slideUp(8)], delay: stagger(index, { each: 'fast', limit: 8 }) });
```

`AnimatedList` applies the same rule through its `stagger` prop, to the
rows that arrive in one change.

## Motion plays on the page's frame

Anything that moves with `motion` or `sharedElement`, or fades with a
`transition` of its `opacity`, can be played by the page itself. A
dialog, a drawer, a menu, a toast, a screen pushed in by `Presence`: the
worker draws it once at rest and sends the picture with the motion as
data. The page moves and fades it on every frame the display draws, so
a busy worker does not stall it. When the motion settles, the worker
draws it again. You write nothing for this.

The page plays opacity, `x`, `y`, scale and `rotate`, eased by a named
curve, a `cubic-bezier` or a spring, on a slowed or sped-up clock too.
Clips that cut it are applied on the page, rounded corners and all, and
so is a turn or a mirror of what it lies in. Something that moves inside
another moving node moves with it, however that one moves or fades.
Inside a [`pageScroll`](/layout/page-scroll) view, it moves with the
view as the page scrolls it, in a `surfaceLive` subtree too.

Pixels the renderer keeps from frame to frame leave it out while it
moves: a scroll view's scrolled content, a surface's tiles and a
`rasterize` node's kept pixels. On the frame it starts, what holds it is
drawn again without it, and once it lands, with it.

Some motion stays with the worker:

- it, or a node it is in, has `pageMotion={false}`;
- something the worker paints later covers the path it moves along;
- it is inside an opacity group;
- it moves inside a moving node that lies under a turn, or with an opacity group, a scroll layer or a turn between them;
- it is inside a `pageScroll` view and holds a picture kept with `keepPicture`;
- it is stuck with `position: sticky`;
- it turns in depth (`rotateY`), or its curve is only a function;
- it shows a playing video, or something in it moves of its own accord;
- its picture would be over 4096 × 4096 device pixels.

Give a node `pageMotion={false}` when the worker must draw its motion
itself, frame by frame: an editor that draws over the moving node, or a
check that reads its pixels mid-motion. It holds for everything in the
node too.

A text caret is held as it is while the node moves. The same idea for
long lists is [`pageScroll`](/layout/page-scroll).

### Finding what stays with the worker

`InspectionService.takeLiftRefusals()` counts each time the renderer
drew a moving node that the page could have played, by reason, and
starts the count again. An empty object means every motion since the
last call went to the page.

```tsx
function Refusals(_inputs: unknown, ctx: ComponentContext): UiChild {
  const inspection = ctx.inject(InspectionService);
  return (
    <box role="button" label="Log refusals" onClick={() => console.log(inspection.takeLiftRefusals())}>
      <text text="Log refusals" />
    </box>
  );
}
```

The reasons are the `MotionLiftRefusal` type: `group` for an opacity
group, `nested` for a moving node inside another that the page cannot
move it with, `sticky`, `turned` for a scale of zero, `tooLarge`, `volatile`
for pixels that change of their own accord, and others for what a
renderer keeps. Gesso's own browser check, `pnpm check:motion-lifts`,
fails on any of them.

## Reduced motion

When the reader asks for reduced motion, an enter and an exit each
write their target at once. A notice appears and goes without moving,
and `Presence` removes a dismissed child on the next frame.
[Motion](/appearance/motion#reduced-motion) has the rest.

## Next

[Shared elements](/appearance/shared-elements) is for an element that
neither enters nor leaves: it continues from one screen to the next.
