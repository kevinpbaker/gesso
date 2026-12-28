---
description: Use a component's context to reach services and channels, act on a changing value with effect, and find where a node is with bounds.
---

# The component context

The second argument to a component function is its context,
`ctx: ComponentContext`: what the body can ask of the framework while it
runs. A component that only binds values into its tree does not need
it, and is written with no second argument. This page assumes
[Components run once](/guide/components-run-once).

Press or drag along the bars to choose a day. `ctx.bounds()` turns the
pointer's position into a day, and `ctx.effect` scrolls the list to
that day's row:

<LiveExample id="componentcontext" height="360" />

The component asks `ctx` for three things: the `ScrollService` with
`inject`, the strip's box with `bounds`, and an `effect` that acts on the
chosen day.

## What `ctx` offers

| On `ctx`             | What it does                                                                   |
| -------------------- | ------------------------------------------------------------------------------ |
| `inject(Service)`    | The runtime service of this class                                              |
| `channel(token)`     | The replica of a channel: `view` keys to read, `send` and `request` to command |
| `onMount(fn)`        | Runs once after the nodes exist and the bindings are connected                 |
| `onUnmount(fn)`      | Runs once when the component leaves the tree                                   |
| `effect(source, fn)` | Follows a stream for as long as the component is in the tree                   |
| `bounds()`           | A cell that holds a node's box, with the modifier that fills it                |
| `environment(key)`   | The value that a node above provides for a key, as the body runs               |

Services are in [State and services](/guide/state-and-services), and
channels in [Channels and the barrier](/structure/channels-and-the-barrier).

## `bounds`: where a node is

A canvas has no `getBoundingClientRect`. To turn a pointer position into
a place on the strip, you need the strip's box, and `bounds()` gives it:

<<< @/src/examples/ComponentContextExample.tsx#bounds

Put `strip.modifier` on the element whose box you want, as the strip's
`modifiers={[strip.modifier]}` does, and the cell holds that box from
the first layout. It is an ordinary cell: read it in a handler, as
`choose` does, bind it, or compute from it. It reports a move and only a
move, so a box that has not changed does not wake everything that reads
it.

## `effect`: act on a value

Most values a component reads are bound into the tree, and a binding
needs no lifecycle: it goes with the node it feeds. `effect` is for the
other kind, a value that the component must act on and not draw.
Scrolling a list to a row is an action, so the chosen day goes through
an effect:

<<< @/src/examples/ComponentContextExample.tsx#effect

The same shape loads a track into an audio element, or asks a channel
for the page that a URL names. The subscription belongs to the host,
and it goes when the component does, after `onUnmount` runs. A
`subscribe` in the body and an `onUnmount` that unsubscribes do the
same, with two places to forget.

## Next

[Cells at scale](/guide/cells-at-scale) keeps cells cheap when a screen
holds thousands of them, with `fanOut` and `batch`.
