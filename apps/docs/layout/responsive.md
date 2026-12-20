---
description: Change a component's properties or its children at the widths that matter, measured on the room its container has rather than on the window.
---

# Layouts that change with the room they have

A screen that differs at 400 px and at 1400 px uses a container query.
When only its properties change, use the `breakpoint` modifier. When its
children differ, use `Responsive`. Both measure the container, not the
window.

Drag the divider below. The order detail on the right puts the customer
beside the items while its content box is at least 360 px wide (a 392
px pane, with its 16 px padding), and above them when it is narrower. The window does not change size; the pane does.

<LiveExample id="responsive" height="300" />

<<< @/src/examples/ResponsiveExample.tsx#detail

## Why the container and not the window

A media query asks about the window. A component in a sidebar, a split
pane or a dialog does not care about the window: it cares how much room
it was given. The runtime also usually runs in a worker, where there is
no window to ask. So the question Gesso answers is "how wide is this
container", and a component that branches on it works the same wherever
it is placed.

## Properties that change: `breakpoint`

```tsx
<column
  paddingX={12}
  gap={8}
  modifiers={[
    breakpoint({
      at: [900],
      props: { 0: { paddingX: 12, gap: 8 }, 900: { paddingX: 32 } }
    })
  ]}>
```

| Argument | What it is                                                                                          |
| -------- | --------------------------------------------------------------------------------------------------- |
| `at`     | The widths, in ascending order, at which the properties change                                      |
| `props`  | What to write in each band, keyed by the width that opens it. The band below the first is keyed `0` |

Bands apply from the narrowest up, so a band names only what it changes.
The column above keeps `gap: 8` at 1000 px because the 900 band does not
set a gap.

The first frame is already right. The modifier writes its band once the
node's box is known, and the runtime lays the node out again before it
paints. A page mounted at 1400 px appears with the 900 band's padding on
its first frame, and a resize that crosses a width is drawn with the new
band on the frame of the resize.

Give the element the narrowest band's values as its declared props, as
the column above does. They are what the first layout measures with, and
what a layout with no runtime around it (a spec that drives layout by
hand) keeps.

## Children that differ: `Responsive`

`Responsive(props, build)` is a container whose children `build`
returns. It takes every prop a `<column>` takes, plus `as: 'row'` or
`as: 'box'` to be a different container, and `at`, the widths at which
`build` runs again.

- **`build` runs once per band.** It gets the container's content size
  as it entered the band. A resize inside a band does no work: dragging
  from 1000 px to 1399 px with `at={[900, 1400]}` calls nothing.
- **`at` is required.** Children rebuilt on every pixel of a resize
  would build a subtree on every frame of a drag. Naming the widths that
  matter is what keeps that to one build per band.
- **The first build sees zero.** It runs before any layout, so it picks
  the narrowest arm. That arm is never painted on a wide screen: the
  first layout reports the real size, `build` runs again with it, and
  the runtime lays the new arm out before the frame paints.
- **A width you branch on belongs in `at`.** `size.width < 600` inside
  `at={[1024]}` is answered at the first measurement and not again until
  the container crosses 1024.

A rebuilt arm is a new subtree, so what lived in the old arm goes with
it: a scroll position, focus, a field's draft, and a dialog declared
there. When the arms only arrange the same parts differently, keep one
tree and change properties instead, with `breakpoint`, or with a [split
pane](/components/split-pane)'s `show`, which hides a pane without
unmounting it.

## What a band costs

Two figures, held by
`packages/core/src/layout/ContainerQuery.budget.spec.ts` and
`packages/framework/src/app/GessoRuntime.layoutListeners.spec.ts`:

| Event                        | Cost                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| A resize that crosses a band | One extra layout pass over the container's subtree, in the same frame. `layoutPasses` is 2 |
| A resize inside a band       | Nothing. The modifier hears the width, writes nothing, and the frame keeps its one pass    |

The second figure is the one to keep in your own code. A container query
that wrote on every width would lay the page out twice on every frame of
a window drag.

### Listeners that change layout

`breakpoint`, `Responsive` and any modifier of your own that listens to
`host.onLayout` hear a box after layout. When one writes a property that
changes layout, the runtime lays out again, only what was written, and
tells the listeners whose boxes changed, as a browser does after a
`ResizeObserver` callback. It repeats until nothing more changes, then
paints.

The loop stops at 8 layout passes in one frame. A real chain needs far
fewer: a `breakpoint` inside a `Responsive` inside a `Responsive` is
four. Listeners that never settle, such as one that widens its node when
it is narrow and narrows it when it is wide, stop at the limit. The
frame paints what it has, the rest waits for the next frame, and the
console shows one warning that names the problem.

## The size as a number

A descendant that needs the width rather than a branch reads it from the
environment. `Responsive` provides `UiEnvironmentKeys.containerSize` to
its subtree:

```tsx
function ProductShelf(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const room = ctx.environment(UiEnvironmentKeys.containerSize);
  const columns = computed(read => Math.max(1, Math.floor(read(room.changes).width / 240)));
  // ...
}
```

What is provided is a source whose identity never changes, not a size.
An environment value is cached by the subtree under it, so a number
there would rebuild that subtree's environment on every pixel of a drag.
The source stays the same; only the code that reads `changes` hears the
new size. The size is the content box, padding excluded, because that is
the room a child has.

With no container above it, `containerSize` reports zero. For a decision
about the whole screen, such as a bottom sheet on a phone, read
`UiEnvironmentKeys.viewportSize`, a source of the same kind that the
runtime provides at its root:

```ts
const viewport = ctx.environment(UiEnvironmentKeys.viewportSize);
const compact = computed(read => read(viewport.changes).width < 600);
```

To make a container of your own, build a `UiContainerSizeSource`, put it
on the node's `containerSize` prop, and attach `sizeContainer` with the
same source. A host that draws a screen inside a frame, as a design
tool's phone frame does, also provides it as the frame's viewport:

```tsx
const frameSize = new UiContainerSizeSource();

<box
  width={390}
  height={844}
  containerSize={frameSize}
  modifiers={[sizeContainer({ source: frameSize })]}
  provide={[provided(UiEnvironmentKeys.viewportSize, frameSize)]}>
  <CheckoutScreen />
</box>;
```

## Next

[Insets](/layout/insets) keeps content clear of what floats over it: a
bar of your own, the soft keyboard and the safe area.
