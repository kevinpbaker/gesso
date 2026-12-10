---
description: 'Tweens, springs and the ticks phase: how a property travels between two values, how a reorder animates itself, and what reduced motion turns all of it into.'
---

# Motion

An animation in Gesso is a value changing over time. It is not a tree
being rebuilt: a component function still runs once, and every movement
on this page writes properties onto nodes that already exist.

Open the card and move a row. Neither control starts an animation:

<LiveExample id="motion" height="360" />

The card's `height` is a bound prop with a `transition` beside it, and
the rows carry a modifier that reads where they were last frame. Take
either away and both still work; they simply jump.

## Four ways to ask for it

| Form                         | Where it lives                | Reach for it when                                                     |
| ---------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| `transition` on an element   | A reserved prop, beside `key` | A property already has the right value and you want it to travel      |
| `animateLayout()`            | A modifier from `gesso-core`  | Layout decides where something moves, so nothing can declare it       |
| `animate(cell, to, options)` | `AnimationService`            | A sequence you are driving yourself, and want to know when it is over |
| `spring(cell, to, options)`  | `AnimationService`            | A movement that follows a gesture and has a real velocity             |

`motion()` and `sharedElement()` are two more, and they get pages of
their own: [enter and exit](/appearance/enter-and-exit) and
[shared elements](/appearance/shared-elements).

## `transition` on a property

`transition` names the properties it animates and says how each one
gets from its old value to its new one. A bare number is a duration in
milliseconds; `tween()` and `spring()` build the longer forms.

<<< @/src/examples/MotionExample.tsx#transition

It interposes where what is drawn is settled, below the override
cascade, so it moves the value whoever changed it: the element, or a
modifier writing over it. A press that `interactive` draws as
`pressed: { opacity: 0.8 }` on an element that declares
`transition={ { opacity: 120 } }` dims and comes back over 120 ms, as a
CSS transition follows a `:hover`. A colour eases the same way, written
as a palette name or not: `transition={ { color: 240 } }` takes `'text'`
to `'controlAccent'` through the colours between them.

Five rules fall out of where it interposes:

- **A frame of another animation is not a change.** A `motion` state or
  an `AnimationService` tween writes a value on every frame; the
  transition lets those through rather than chasing each one.
- **A preview is drawn at once.** What `InspectionService.preview`
  writes, and taking it away, skips the transition, so a design tool's
  preview keeps up with the drag that chooses it.

- **A node's first value is not a change.** The first write lands
  directly, because animating from a value the node never had would
  mean animating from a default nobody asked for.
- **Re-emitting the same target does not restart it.** A spring told
  repeatedly where it is already going would never settle.
- **A colour written as a name is resolved where it is drawn.** A
  palette name (`'controlAccent'`, or one a custom theme adds) and CSS
  colour text (`'#91ffcc'`, `'white'`) are looked up against the theme
  the node is under, on every frame, and the frames between are
  `UiColor`s. A theme that changes while the colour moves moves both
  ends with it, from the next frame. The last frame writes the name
  itself, so the colour at rest still follows the theme. Under reduced
  motion it is written at once, as any transition is.
- **What cannot be blended is written, and says so once.** Numbers,
  colours and transforms interpolate. A typed length does not, because
  `auto` into `fr(1)` means nothing until layout has resolved both; a
  colour that names nothing in the node's theme does not either. Both
  fall back to writing the value with one warning per property, so "my
  transition does nothing" is never silent. `AnimationService.animate`
  drives a cell rather than a node, so it has no theme to look a name
  up in: give it `UiColor` values.

`transition` is not a registered property. Nothing in layout, paint,
input or the environment reads one, so it is reserved beside `key`,
`ref` and `modifiers` rather than registered. Its _keys_ are checked
against the registry, so `transition={ { opacty: 200 } }` throws the way
a misspelled prop does, and fails to compile first.

## Tweens and springs

`AnimationService` is injected the way any service is, and it drives a
_cell_: anything with a `value` getter and setter, which is what
`internalState` gives you.

```ts
const animations = ctx.inject(AnimationService);
const offset = internalState(0);

animations.animate(offset, 240, { duration: 'slow', easing: 'decelerate' });
animations.spring(offset, 240, { spring: 'gentle' });
```

It is a service rather than a free function because the running set has
to be per runtime: a page with two applications on it would otherwise
share one driver, and a disposed runtime's cells would go on ticking.

**One animation per cell.** Starting a second supersedes the first,
which completes without reaching its target. That is what makes a
gesture work, since every retarget while a finger moves is a new
animation on the same cell, and a superseded spring hands its velocity
to its replacement, so a flick that changes direction bends rather than
restarting.

Both return an Observable of the values written. The cell is driven
whether or not anyone subscribes, because driving it is the point, and
the Observable completes when the animation stops driving the cell:
arrived, superseded, or stopped. A caller that needs to know which of
the three reads the cell.

**Springs take numbers only.** A spring integrates a position and a
velocity, and there is no honest velocity for a colour or for a
transform's fields taken together. Two springs on two numbers is what a
layout animation uses, and it is the correct model. The integrator runs
at a fixed 1/240 s sub-step with the remainder carried, so 60 Hz and
30 Hz agree to six decimal places and a spec can assert the values; one
frame may cover at most 64 ms of simulated time, so a stall resumes
rather than jumping.

### The vocabulary

Durations, easings and springs are named the way colours are, because a
library whose components each pick their own 180 or 240 has no feel.

| Duration     |  ms | What it is for                                       |
| ------------ | --: | ---------------------------------------------------- |
| `instant`    |   0 | No motion. What reduced motion turns everything into |
| `fast`       | 120 | A control acknowledging a press                      |
| `normal`     | 200 | The default: something appearing, moving or changing |
| `slow`       | 320 | A panel or a dialog, which travels further           |
| `deliberate` | 500 | A movement meant to be followed by the eye. Rare     |

| Spring   | Stiffness | Damping | Mass |
| -------- | --------: | ------: | ---: |
| `gentle` |       120 |      20 |    1 |
| `snappy` |       220 |      24 |    1 |
| `stiff`  |       400 |      32 |    1 |

Every preset sits a little under critical damping, so a spring settles
with one small overshoot rather than creeping in. The easings are
`linear`, `standard` (the default), `decelerate`, `accelerate` and
`emphasized`, all cubic Bézier curves in CSS's own sense.

This vocabulary is **not** a field on `UiTheme`: a theme is resolved
per node at paint, and a name in an animation is resolved once, when it
starts. An application with a different feel installs its own with
`animations.setMotion(motion)`, for the whole runtime, and a part of the
tree may provide another over it, as a design tool does for the design
it draws. `defineMotion` changes only what it names, and a name of the
design's own is declared as a typography role is:

```tsx
declare module 'gesso-core' {
  interface UiDurationExtensions {
    readonly press: unknown;
  }
}

export const motion = defineMotion({ durations: { fast: 100, press: 90 } });

<box provide={[provided(UiEnvironmentKeys.motion, motion)]}>
  <box opacity={dimmed} transition={{ opacity: 'press' }} />
</box>;
```

A name in a `transition`, a `motion` state or `tween('fast')` resolves
against the motion where it is drawn; `AnimationService` resolves
against the runtime's. A name the vocabulary lacks is said once and
takes `normal`, `standard` or `snappy`.

Two options are worth knowing beyond the timing. `stepMs` samples an
animation no more often than that, so an eight-bladed spinner wakes
eight times a second rather than sixty. `delay` waits before the first
sample without touching the cell, which is where staggering comes from:
`delay: index * 40` is forty milliseconds of offset per row and no
orchestration mechanism at all.

`stepMs` is a **rate, not a gap between samples**, and the difference
is the whole of why a video plays at the speed it was shot at. Frames
arrive on the display's refreshes, so a sample is nearly always served
a little after it was due; measuring the next step from when the last
one was _served_ rounds the period up to a whole refresh and keeps the
rounding. A 24fps clip wants 41.67ms, and on a 60Hz display the
refresh at 33.3ms is too early and the one at 50ms serves it, so the
next step is measured from 50, wants 91.67, and is served at 100. The
period is not 41.67ms but 50ms, which is 20fps: one frame in six
dropped, for ever. Advancing an ideal timeline by exactly `stepMs`
instead lets the served times alternate between 33.3 and 50 and
average out to the rate that was asked for.

A rate that does not divide the refresh cannot have evenly spaced
samples, and no amount of scheduling changes that: 24 frames a second
on a 60Hz display is 33.3ms, 50ms, 33.3ms, which is the same judder
every player has and the reason a rate-matched display exists. What
scheduling decides is whether the average comes out right.

## Several stops: `keyframes`

A two-point tween goes from where a value is to where it is told. A
press that overshoots and settles, a notice that nudges, or a badge
that pulses goes through more than two, and `keyframes` is the state
for that, given to `motion()`:

```ts
motion({
  state: keyframes([
    { at: 0, scale: 1 },
    { at: 0.4, scale: 1.15, easing: 'decelerate' },
    { at: 1, scale: 1 }
  ]),
  duration: 'slow'
});
```

Each stop is a [motion state](/appearance/enter-and-exit) and an `at`
from 0 to 1 of the duration. A channel that a stop leaves out is carried
from the stops either side that name it: with no stop at 0 it starts
where it is, and with no stop at 1 it ends at rest. A stop's `easing` is
the curve to the next stop, as a CSS keyframe's own timing function is;
the motion's `easing` serves the stops that name none.
`keyframes(stops, { repeat: true })` loops while it is the state.

Each channel runs as one `UiKeyframes` animation on the driver, a tween
in every way that matters to it, so it runs on the clock where it is
drawn: a slowed clock shows it stop by stop, a held one scrubs it back
and forth, and a settled one draws where it ends. Keyframes are timed,
so a `spring` given with them is not used. Under reduced motion they
land on the last stop, unless `reducedMotion: 'keep'`.

### Turning in depth: `rotateY` and `perspective`

A state can turn a node about its vertical axis, as CSS's `rotateY`,
and say how far the eye is, as its `perspective()`. HighGuide's spinner
is `perspective(224px) rotateY(…)` in keyframes:

```ts
motion({
  state: keyframes(
    [
      { at: 0, rotateY: 0, perspective: 224 },
      { at: 0.1, rotateY: (-65 * Math.PI) / 180 },
      { at: 0.9, rotateY: 16 * Math.PI },
      { at: 1, rotateY: 16 * Math.PI, perspective: 224 }
    ],
    { repeat: true }
  ),
  duration: 3000
});
```

The turn is about the node's centre, as `rotate` is, and is applied
before the scale and rotation. With no `perspective` it is seen straight
on: a squeeze to the cosine of the turn, mirrored past a quarter turn.
With one, the far edge is drawn smaller and the near edge larger. Name
`perspective` at the last stop as well as the first: a channel a stop
leaves out goes to rest, and an eye at rest is none. The same two
fields are on `transform` (`{ x, y, rotateY, perspective }`, the pivot
in `x` and `y`). Both renderers draw it, and a press lands where the
turned node is drawn. A transform's matrix in either renderer is
affine and a perspective is not, so a node turned with one is drawn in
strips about two device pixels wide, each exact at its middle; its
subtree is drawn once per strip, so keep what turns small, as a
spinner is.

## FLIP on reorder

Nothing declares where a reordered row animates from, because the
layout decides it. `animateLayout()` reads the box the node had last
frame, draws it back there, and springs it home:

<<< @/src/examples/MotionExample.tsx#flip

It springs by default (`snappy`; name another with `spring`). Give it a
`duration` instead and it tweens, timed by the design's names as
`motion()` is: `animateLayout({ duration: 'normal', easing: 'decelerate' })`.
A number is still milliseconds.

Two things about it are worth having in mind before you use it.

**It animates a reorder and follows everything else.** A row that
changed places is drawn back where it was and released; a row that
moved because its neighbour grew simply moves with it. The two look
identical to anything watching boxes and want opposite behaviour, so the
modifier absorbs a move only when its parent's child list actually
changed. A window resize is followed rather than animated for the same
reason.

**It has to survive the render to have a previous box.** A modifier
that has just attached has nothing to animate from, so anything that
re-attaches this one on every emission leaves the list jumping instead
of moving. Its arguments are compared by value, and these are plain
options, so writing `animateLayout({ ... })` inside the list keeps the
modifier attached across the emission. What would not survive is an
argument holding a function or a stream built in the render, since those
are compared as the same only when they are the same one. The example
hoists a single value and shares it across the rows, which says the
timing once and saves building it per row.

The offset is written as the transform's **translation**, which is
paint-only: a reordering list marks Paint and the layout engine does not
run for it. `UiTransform.x` and `.y` are the transform's _pivot_ and
move nothing on their own, so the pair to reach for is `translateX` and
`translateY`. Back at rest the modifier clears the override rather than
writing an identity transform, so a settled node has nothing for the
renderer to multiply by.

## The `ticks` phase

Animations advance in `ticks`, the first phase of a frame, before
patches, the environment and virtualization. It is first because
everything after it reads values a tick may have just written: a tick
that changed a width has to be the width this frame's layout places
from.

An idle application schedules **no frames at all**, which is the strong
reading of a profiler that says `ticks 0.00`. An animation's writes
happen inside a frame and the dirty set is drained immediately after,
so nothing an animation does can arm the next frame on its own. The
driver is asked, after each frame, when it next wants one: never, now,
or at a time, which becomes a single timer rather than sixty wake-ups
that decide they are not ready. [Frames and
phases](/tooling/frames-and-phases) is where to read that strip.

## Reduced motion

The preference is a fact about the person rather than about a region of
the tree, so it does not travel in the environment and there is no
scoped value to override. The shell watches
`prefers-reduced-motion: reduce`, reports it once at start-up as well as
on every change, and the render worker receives it as a protocol
message. Nothing in an application arranges any of that.

What it does by default is **snap**: the cell takes its target in the
caller's own turn and the animation never enters the running set, so a
reduced-motion app runs no animation frames rather than running them and
drawing the same thing sixty times. The end state is identical, so a
screen behaves the same and simply stops moving. Turning the preference
on mid-flight finishes what is already running, rather than leaving a
dialog stuck half-faded.

The exception is an animation where the movement _is_ the information.
`reducedMotion: 'keep'` says so, and a spinner and an indeterminate
progress bar are what it is for: one that stopped turning would not be
calmer, it would be saying that work had stopped.

An author who wants to do more than snap reads the preference and
decides not to draw the movement at all:

<<< @/src/examples/MotionExample.tsx#reduced

`applyReducedMotion(reduced)` is public on the same service, because an
application may legitimately offer a motion setting of its own and a
person who wants less motion in _this_ app should not have to change an
operating system preference to get it. The last caller wins; there is no
priority between the platform's answer and the app's.

## A clock for one part of the tree

Reduced motion is the person's, for the whole app. A `UiClock` is for
one part of it: a node provides one, and every animation started under
that node runs on it.

```tsx
const board = new UiClock({ settled: true });
const player = new UiClock({ speed: 0.25 });

<box provide={[provided(UiEnvironmentKeys.clock, board)]}>{frames}</box>;
<box provide={[provided(UiEnvironmentKeys.clock, player)]}>{screen}</box>;
```

On a `settled` clock every animation lands where it is going the moment
it starts, a spinner included, which is what a frame on a design tool's
board wants: a picture of the screen at rest. On a clock with a `speed`,
time passes at that rate, a quarter of it to watch a press, or none at
`0`; the speed can change while things move, and they go on from where
they stood. Each animation takes all its time from the driver, which
hands it its clock's time and asks for the next frame in real time, so
a slowed clock asks for frames as it needs them and a paused one asks
for none.

A `transition`, a `motion` state, hover and press read the clock from
their node, and an overlay opened under a clock keeps it. An animation
started with `AnimationService` has no node, so it is handed the clock
where it is drawn, `ctx.environment(UiEnvironmentKeys.clock)` in a
component or `clockOf(node)`:

```ts
animations.animate(enter, 1, { duration: 'slow', clock: ctx.environment(UiEnvironmentKeys.clock) });
```

A paused clock can be moved to a time with `seek`, and while it is
`holding`, an animation that reaches its end stays there rather than
finishing, so moving the time back plays it back: a design tool's
scrubber. `clock.now` is where a seek is measured from. Let go (holding
off, speed back above 0), what was held finishes as it would have. A
spring is worked out step by step rather than from the time, so it is
held but does not run back.

## What this page was checked against

The spec beside the example mounts it with `gesso-testing`, which needs
no browser, and drives frames on a manual clock. It asserts what a jump
would fail: that the card's `height` and the detail's `opacity` take
values on the way that nothing ever wrote, that arriving takes more than
a frame or two, that a reordered row is drawn back where it was and ends
with no transform at all, and that a row which did not change places is
not animated. Those numbers come from the deterministic test measurer
rather than from a renderer, so they prove which values were written
rather than what the frames looked like. The canvas above has not been
watched frame by frame in a browser for this page, and nothing here was
checked on WebGPU or on a browser engine other than Chromium.

## Next

[Enter and exit](/appearance/enter-and-exit) is what to reach for when
the element is not there yet, or is on its way out.
