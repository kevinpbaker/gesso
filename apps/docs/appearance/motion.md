---
description: 'Make a property travel to its new value with transition, drive a cell with a tween or a spring, animate a reorder, and respect reduced motion.'
---

# Motion

An animation in Gesso is a property that travels to its new value over
several frames instead of jumping there. Nothing is built again: a
component function still runs once, and each frame writes a value onto
a node that already exists. Most of the time you only say how a
property travels, and the state change you already have does the rest.

<LiveExample id="motion" height="400" />

Open the order card, then sort the queue by **Largest**. Neither control
starts an animation. The card's `height` is a bound prop with a
`transition` beside it, and each row carries a modifier that animates a
change of place. Take either away and the screen still works; it jumps.

## Four ways to ask for it

| Form                         | From                          | Use it when                                                     |
| ---------------------------- | ----------------------------- | --------------------------------------------------------------- |
| `transition` on an element   | A reserved prop, beside `key` | A prop already gets the right value, and it should travel there |
| `animateLayout()`            | A modifier from `gesso-core`  | Layout decides where a node moves, so nothing can declare it    |
| `animate(cell, to, options)` | `AnimationService`            | You drive a sequence yourself and want to know when it ends     |
| `spring(cell, to, options)`  | `AnimationService`            | A movement follows a gesture and has a real velocity            |

Two more have their own pages: `motion()` for a node that arrives or
leaves ([Enter and exit](/appearance/enter-and-exit)), and
`sharedElement()` for a node that moves between screens
([Shared elements](/appearance/shared-elements)).

## `transition` on a prop

`transition` names the props it animates and says how each one
travels. A number is a duration in milliseconds, a name such as
`'normal'` is a duration from the vocabulary below, and `spring()` and
`tween()` build the longer forms:

<<< @/src/examples/MotionExample.tsx#transition

A transition moves the value whoever changed it: the element's own
binding, or a modifier that writes over it. An element whose `transition`
is `{ opacity: 120 }` and that dims when it is pressed dims over
120 ms, as a CSS transition follows `:hover`. Numbers, colours and
transforms are blended. A colour can be a palette name: each frame is
resolved against the node's theme, and the last frame writes the name
itself, so the colour at rest still follows the theme.

The rules that decide when it runs:

- **A node's first value is not a change.** It is written at once,
  because there is nothing to travel from.
- **The same target again does not restart it.** A spring told where
  it is already going settles as before.
- **Frames of another animation are let through.** A `motion()` state
  or a tween writes a value each frame, and the transition does not
  chase each one.
- **What cannot be blended is written, with one warning.** A typed
  length such as `fr(1)` has no value until layout resolves it, so
  `auto` to `fr(1)` is written at once, and the console says so once
  for that prop.

The keys of `transition` are checked against the property registry, so
a `transition` of `{ opacty: 200 }` is a compile error, and throws if it
gets past the compiler.

## Tweens and springs

`AnimationService` drives a **cell**: anything with a `value` getter and
setter, such as an `internalState`. Inject it as any service:

```ts
const animations = ctx.inject(AnimationService);
const offset = internalState(0);

animations.animate(offset, 240, { duration: 'slow', easing: 'decelerate' });
animations.spring(offset, 240, { spring: 'gentle' });
```

Each cell has at most one animation. A new one replaces the old one,
which stops where it is. A replaced spring passes its velocity to the
next, so a flick that changes direction bends instead of starting
again. Both calls return an Observable of the values written, which
completes when the animation stops driving the cell: arrived, replaced
or stopped. The cell is driven whether or not anything subscribes.

Springs take numbers only, because a colour has no velocity. The
integrator runs in fixed steps of 1/240 s, so a spring gives the same
values at 30 Hz and at 60 Hz, and a spec can assert them.

Two options help beyond the timing. `delay` waits before the first
value, so `delay: index * 40` staggers a list by 40 ms a row. `stepMs`
caps the rate, so an eight-bladed spinner wakes eight times a second
instead of sixty.

## The vocabulary

Durations, easings and springs have names, so the controls of an
application agree on how fast things move:

| Duration     |  ms | For                                                  |
| ------------ | --: | ---------------------------------------------------- |
| `instant`    |   0 | No motion; what reduced motion turns everything into |
| `fast`       | 120 | A control answering a press                          |
| `normal`     | 200 | The default: something appears, moves or changes     |
| `slow`       | 320 | A panel or a dialog, which travels further           |
| `deliberate` | 500 | A movement that the eye should follow; rare          |

| Spring   | Stiffness | Damping | Mass |
| -------- | --------: | ------: | ---: |
| `gentle` |       120 |      20 |    1 |
| `snappy` |       220 |      24 |    1 |
| `stiff`  |       400 |      32 |    1 |

Each spring is a little under critical damping, so it settles with one
small overshoot. The easings are `linear`, `standard` (the default),
`decelerate`, `accelerate` and `emphasized`, all cubic Bézier curves as
in CSS.

The vocabulary is not part of the theme. Replace it for the whole
runtime with `animations.setMotion(defineMotion({ durations: { fast: 100 } }))`;
`defineMotion` changes only the names you give. A name that the
vocabulary does not have warns once and uses `normal`, `standard` or
`snappy`.

## Animating a reorder

When a list is sorted, layout decides where each row goes, so nothing
can declare where a row moves from. `animateLayout()` remembers the box
that a node had in the last frame, draws the node back there, and
springs it home:

<<< @/src/examples/MotionExample.tsx#flip

It springs with `snappy` unless you name another `spring`. Give it a
`duration` and it tweens instead:
`animateLayout({ duration: 'normal', easing: 'decelerate' })`.

**It animates a change of place, and follows everything else.** A row
that moved because the card above it grew is not animated; only a row
whose parent's list of children changed is. The spec beside the
example checks both cases.

**It needs a previous box.** A modifier that was just attached has
nothing to animate from, so the row must survive the re-render.
`<Each by={...}>` keeps each row's node, and the modifier's options are
compared by value, so the modifier stays attached. An option that holds
a function or a stream made in the render would be new each time.

The offset is written as the transform's `translateY`, which affects
paint only, so a sorting list never runs layout for the animation.
Once home, the modifier removes the transform instead of leaving an
identity one.

## Reduced motion

The shell watches `prefers-reduced-motion: reduce` and tells the render
worker, at start and on every change. By default, every animation then
**snaps**: the cell takes its target at once and no animation frame
runs, so the screen behaves the same and does not move. An animation
already running when the setting turns on finishes at once.

An animation whose movement is the information keeps running with
`reducedMotion: 'keep'`. A spinner is the case: one that stopped would
say that the work had stopped.

To leave out a decorative movement instead of snapping it, read the
setting. `animations.reducedMotion` is a cell:

```tsx
const animations = ctx.inject(AnimationService);
const shimmer = computed(() => !animations.reducedMotion.value);

<Show when={shimmer}>{() => <LoadingShimmer />}</Show>;
```

An application with a motion setting of its own calls
`animations.applyReducedMotion(true)`. The last call wins, from the app
or from the platform.

## Next

[Enter and exit](/appearance/enter-and-exit) animates a node that is
arriving in the tree, or on its way out.
