---
description: 'Container queries: a box that branches on the room it has rather than on the size of the window, and what a band costs.'
---

# Layouts that change with the room they have

A screen that differs at 400 px and at 1400 px asks one of two
questions. Either its properties change, in which case use
`breakpoint`, or its children genuinely differ, in which case use
`Responsive`. Both measure **the container**, not the window.

That distinction is the whole reason neither of these is a media query.
`observeMediaQuery` needs a window, the runtime that would branch on it
is usually in a worker, and the question a component actually has is
"how much room do I have", which is not the window's width in any layout
with a sidebar in it.

## Properties that change: `breakpoint`

```tsx
<column
  modifiers={[
    breakpoint({
      at: [900],
      props: { 0: { paddingX: 12, gap: 8 }, 900: { paddingX: 32 } }
    })
  ]}>
```

`at` is the widths, ascending, at which the properties change. `props`
is what to write in each band, keyed by the width that opens it; the
band below the first breakpoint is keyed `0`.

Bands are applied cumulatively from the narrowest up, so a band names
only what it changes: the column above keeps `gap: 8` at 1000 px because
the 900 band did not say otherwise.

The first frame is already right. The band is written when the node's
box is first known, which is after the frame's layout has run, and the
runtime lays the node out again before it paints, so a page mounted at
1400 px is drawn with the 900 band's padding on the frame it appears,
not with its declared padding and then again a frame later. The same
holds when a resize crosses a width: the frame the new size is drawn on
has the new band.

The element's own values are still what the first layout pass measures
with. Give it the narrowest band's values as its declared props, so a
container laid out where no runtime settles it (a headless layout, a
spec driving layout by hand) starts from the right band.

## Children that differ: `Responsive`

```tsx
Responsive({ at: [900], width: percent(100) }, size =>
  size.width >= 900 ? [<Sidebar key="side" />, <List key="list" />] : [<List key="list" />]
);
```

`build` is called once per band entered, with the size the container had
when it entered that band, and its result replaces the children.
`Responsive` takes every prop a `<column>` takes, plus `as` to be a row
or a box instead.

`at` is required, and that is deliberate. Children rebuilt on every
pixel of a resize would allocate a subtree per frame of a drag. Naming
the widths that matter is what makes the rebuild happen once per band:
dragging a window edge from 1000 px to 1399 px does no work at all.

The first build happens before any layout, when the size is zero, so
`build` has to return something sensible for a container whose room is
not yet known. Zero picks the narrowest arm, which is the right guess
and also what a phone gets. It is not what gets drawn: the first layout
reports the real size, `build` is called again with it, even when it is
in the same band as zero, and that arm is laid out before the frame
paints. So the narrow arm is never on screen at 1400 px, and a `build`
that reads `size.width` is never left with the zero.

Within a band, `size` is the size the container had when it entered it,
not its size now, so a width `build` branches on belongs in `at`:
`size.width < 600` inside `at={[1024]}` is answered once, at the first
measurement, and not again as the container narrows past 600.

A rebuilt arm is a new subtree, so whatever lived in the old one goes
with it: a scroll position, focus, a field's draft, and a dialog
declared there, which closes as its component unmounts. When the arms
differ only in how the same parts are arranged (a sidebar beside the
page or in place of it), keep one tree and change properties: a
`breakpoint`, or a [split pane](/components/split-pane)'s `show`, which
hides a pane without unmounting it.

## What a band costs

Two numbers, both pinned by
`packages/core/src/layout/ContainerQuery.budget.spec.ts`:

- **Crossing a band costs one extra layout pass**, over the container's
  own subtree, in the same frame. The modifier hears the new box,
  writes its properties, and the node is laid out again before anything
  paints. There is no way around that and no reason to want one. The
  frame's metrics count it: `layoutPasses` is 2 on that frame.
- **A resize inside a band costs nothing at all.** The modifier hears
  every width and writes on none of them, so nothing is dirtied and the
  frame's pass is the only pass.

That second number is the one worth watching in your own code: a
container query that recomputed on every width would lay the page out
twice per frame of a window drag, and nobody would notice until the drag
felt heavy.

## Listeners that change layout

`breakpoint`, `sizeContainer` (which `Responsive` attaches) and any
modifier of your own on `host.onLayout` hear a box after layout, so
anything they write that changes layout makes the frame's boxes stale.
The runtime does what a browser does after a `ResizeObserver` callback:
it lays out again, only what was written, tells the listeners whose
boxes then changed, and repeats until they write nothing more that lays
out. Only then does the frame paint. A frame whose listeners wrote
nothing that lays out, which is nearly every frame, runs one pass and
pays one look at what is dirty.

The loop is bounded at **8 layout passes a frame**. A browser bounds the
same loop by tree depth; a count is simpler to reason about and far more
than a real chain needs (a breakpoint inside a `Responsive` inside a
`Responsive` is four). Listeners that never settle, such as one that
widens its node whenever it is narrow and narrows it whenever it is
wide, stop at the bound: the frame paints what it has, the rest waits
for the next frame, and a warning naming the problem appears once in
the console.

## The size, for anything else

A container that declares itself one publishes its content size to its
subtree through `UiEnvironmentKeys.containerSize`, so a descendant that
wants the number rather than a branch can read it without a prop
threaded down:

```ts
const room = ctx.environment(UiEnvironmentKeys.containerSize);
const columns = room.changes.pipe(map(size => Math.max(1, Math.floor(size.width / 240))));
```

What is provided is a **source** whose identity never changes, not a
size. An environment value is a snapshot that a subtree caches, so
putting a number in one would rebuild the environment of everything
under the container on every pixel of a drag. The source is set once;
what changes is what it reports, and only the code that asked to hear
about it does any work.

`Responsive` provides one for you. To provide one by hand, build a
`UiContainerSizeSource`, put it on the node's `containerSize` prop, and
attach `sizeContainer` with the same object.

The size reported is the **content** box, padding excluded, because the
room a child has is the room inside the padding.

With no container above it, `containerSize` reports zero. The size of
the whole surface is a key of its own, `UiEnvironmentKeys.viewportSize`,
a source of the same kind that the runtime provides at its root and
reports to on every resize. Use it for a decision about the screen,
such as a bottom sheet on a phone-sized viewport, and `containerSize`
for a decision about the room a component was given:

```ts
const viewport = ctx.environment(UiEnvironmentKeys.viewportSize);
const compact = viewport.changes.pipe(map(size => size.width < 600));
```

A host that draws a screen inside a frame, as a design tool's phone
frame does, provides its own source for the frame's subtree and
reports the frame's size to it:

```tsx
const frameSize = new UiContainerSizeSource();

<box
  width={390}
  height={844}
  containerSize={frameSize}
  modifiers={[sizeContainer({ source: frameSize })]}
  provide={[provided(UiEnvironmentKeys.viewportSize, frameSize)]}>
  <Screen />
</box>;
```

## In an application

Tidepool's home screen shows four shelves under 720 px, six under 1180, and
all eight above it. A shelf is a row that scrolls sideways, so eight of
them stacked in a window the width of a phone is a wall to scroll past
rather than a page to take in.

```tsx
const SHELF_BREAKPOINTS = [720, 1180];

Responsive({ width: percent(100), gap: 4, at: SHELF_BREAKPOINTS }, size => [
  <GenreChips key="genres" />,
  ...shelvesFor(size.width).map(id => <ShelfRow key={id} id={id} />)
]);
```

The playground's **Layout** example has the same thing at a smaller
scale, with a panel that splits and rejoins at 820 px of its own content
box, which is not 820 px of window.
