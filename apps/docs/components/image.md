---
description: 'Image: show a photo or other picture, fetched and decoded off the main thread, fitted to its box, with a fallback when it fails.'
---

# Image

`Image` shows a picture that was made somewhere else: a product photo,
a thumbnail, a profile picture. It asks the runtime's image resolver for
its source, which fetches and decodes the file off the main thread, and
draws the bitmap in a box. While it waits, and after a failure, the box
holds a tint.

<LiveExample id="image" height="340" />

<<< @/src/examples/ImageExample.tsx#image

The photos are painted on the spot by a resolver the example supplies,
so the page fetches nothing, and there is no photo of the Moss planter.

## Fitting a picture to its box

The box's size comes from the layout, not from the picture, so give an
`Image` a `width` and a `height`, or a `width` and an `aspectRatio`, or
a parent that stretches it. `objectFit` decides how a picture of another
shape fills it:

| `objectFit` | What it does                                                          |
| ----------- | --------------------------------------------------------------------- |
| `cover`     | Fills the box and crops what does not fit. The default, as the tiles. |
| `contain`   | Shows the whole picture and leaves the rest of the box empty.         |
| `fill`      | Stretches the picture to the box, which changes its shape.            |
| `none`      | Draws the picture at its own size, clipped by the box.                |

The tiles use `cover`, so the square crops the sides of a landscape
photo. The large photo uses `contain`, so the whole bowl shows.

## When a picture will not load

Until the bitmap arrives, the box is filled with `placeholderColor`, so
a grid of tiles keeps its shape while the photos land. A source that
fails keeps that tint, and `Image` draws nothing else: there is no error
slot. `onState` reports `'loading'`, `'loaded'` or `'failed'`, and you
draw the fallback, as the Moss planter tile does with "No photo yet".
[Avatar](/components/avatar) uses the same signal to show initials.

`src` can also be a list of sources for the same picture, such as
mirrors of a file. They are tried in order, and `onState` reports a
failure once all of them have failed.

## The props that matter

| Prop               | Type                                       | Default             | What it does                                                               |
| ------------------ | ------------------------------------------ | ------------------- | -------------------------------------------------------------------------- |
| `src`              | `string \| readonly string[]`              | required            | What the resolver is asked for. Followed: a new value loads a new picture. |
| `alt`              | `string`                                   | none                | What a screen reader reads. Without it, the picture is decorative.         |
| `objectFit`        | `'fill' \| 'cover' \| 'contain' \| 'none'` | `'cover'`           | How the picture fills a box of another shape.                              |
| `borderRadius`     | `number`                                   | `0`                 | Rounds the box and clips the picture to it.                                |
| `placeholderColor` | `UiColorValue`                             | `controlBackground` | The tint before the picture arrives and after a failure. Read once.        |
| `onState`          | `(state, error?) => void`                  | none                | Told when the picture starts loading, arrives or fails.                    |
| `ref`              | `UiNodeRef`                                | none                | Receives the node the picture is drawn on.                                 |

`Image` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`, so a `sharedElement` can go on a picture without a
box around it. When `src` changes, the new picture is loaded and the old
bitmap is released.

Set `placeholderColor` only when the picture sits on something the
theme's `controlBackground` does not suit, such as a photograph or a
panel of its own colour.

## The resolver

The default resolver fetches a source, decodes it with
`createImageBitmap`, and keeps one bitmap per source however many
pictures name it: the Fog bowl tile and the large photo share one
decode. To fetch through your own stack, declare a resolver where the
root is declared, before the first `Image` is built:

```ts
// app.render.worker.ts
renderRoot(AppRoot).useMedia({ resolver: new DefaultImageResolver({ capacity: 128 }) });
```

The example's resolver replaces only the fetch and the decode:

<<< @/src/examples/ImageExample.tsx#resolver

An SVG file is drawn as vectors rather than decoded, so it stays sharp
at any size. [Images and the resolver](/media/images-and-the-resolver)
covers caching, eviction, SVG files and the single-thread setup.

## Keyboard, focus and screen readers

- A picture is not a tab stop and binds no keys. It cannot be selected
  as text, so a drag that starts on it belongs to the list it is in.
- With `alt`, it is an `image` named by `alt`.
- Without `alt`, it has no role and no name, and is not in the
  semantics tree. That suits a picture that only decorates. There is no
  way to get an `image` with no name, because "image" and nothing else
  is worse than silence.
- Loading and failure are not announced. When it matters, say it in
  text beside the picture, as the tile does.

## At a small width

A picture is as large as its box, so size the box from the layout:
`width={percent(100)}` with an `aspectRatio` keeps its shape as the
screen narrows. The example's three tiles fit 340 px at 92 px each.

## When to use something else

- A glyph the interface draws for itself: [Icon](/components/icon).
- A person's picture with initials as the fallback:
  [Avatar](/components/avatar).
- A picture that moves: [Video](/components/video).
- A grey shape while content loads: [Skeleton](/components/skeleton).

## Next

[Avatar](/components/avatar) is a round picture of a person, with
initials when there is no picture.
