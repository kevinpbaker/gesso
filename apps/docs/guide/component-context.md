---
description: What a component body can ask the framework for through its context, from services and channels to effects and its own bounds.
---

# The component context

The second argument to a component function is its context, `ctx`: what
the body can ask of the framework while it runs. A component that only
binds values into its tree does not need it, and is written with no
second argument. Read [Components run once](/guide/components-run-once)
first.

```ts
function Player(inputs: Inputs<{ trackId: string }>, ctx: ComponentContext): UiChild {
  // ...
}
```

## What `ctx` offers

| On `ctx`             | What it does                                                     |
| -------------------- | ---------------------------------------------------------------- |
| `inject(Service)`    | The runtime service of this class                                |
| `channel(token)`     | The replica of a channel: `view` keys to read, `send` to command |
| `onMount(fn)`        | Runs once after the nodes exist and the bindings are connected   |
| `onUnmount(fn)`      | Runs once when the component leaves the tree                     |
| `effect(source, fn)` | Follows a stream for as long as the component is in the tree     |
| `bounds()`           | A cell that holds a node's box, with the modifier that fills it  |
| `environment(key)`   | The value that a node above provides for a key, as the body runs |

Services are in [State and services](/guide/state-and-services), and
channels in [Channels and the barrier](/structure/channels-and-the-barrier).

## `effect`: act on a value

Most values a component reads are bound into the tree, and a binding
needs no lifecycle: it goes with the node it feeds. `effect` is for the
other kind, a value that the component must act on rather than draw:
tell the audio element to load a track, or ask a channel for the page
that a URL names.

```ts
ctx.effect(queue.view.current, track => audio.load(track.stream));
```

The subscription belongs to the host, and it goes when the component
does, after `onUnmount` runs. A `subscribe` in the body and an
`onUnmount` that unsubscribes do the same, with two places to forget.

## `bounds`: where a node is

A canvas has no `getBoundingClientRect`. To turn a pointer position into
a fraction of a track, you need the track's box, and `bounds()` gives
it:

```tsx
const track = ctx.bounds();
<box modifiers={[track.modifier]} onPanMove={e => seek((e.x - track.value.x) / track.value.width)} />;
```

It is an ordinary cell: read it in a handler, bind it, or compute from
it. It reports a move and only a move, so a box that has not changed
does not wake everything that reads it.

## Next

[Cells and bindings](/guide/cells-and-bindings) covers the values a body
holds, which most components need before they need `ctx`.
