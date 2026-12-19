---
description: 'Make an element on one screen continue as an element on the next with sharedElement(): naming it, how the morph runs, its options, and the cases where it stops.'
---

# Shared elements

Some elements neither enter nor leave. A product's photo in a list and
the large photo on the product page are the same object, so a change of
screen should look like the photo moving, not like one picture
replacing another. Give both elements the same name with
`sharedElement()`, and the arriving one morphs from where the departing
one stood.

<LiveExample id="sharedelement" height="340" />

Choose **View**, then **Back to mugs**. The photo grows into the product
page and shrinks back into the list. Nothing else on either screen knows
that a transition exists.

## Naming an element

`sharedElement` is a modifier from `gesso-core`. Put it on the element
in the list:

<<< @/src/examples/SharedElementExample.tsx#list

Put the same name on the element of the screen it opens into:

<<< @/src/examples/SharedElementExample.tsx#detail

A name is global to the runtime, so it names a **thing**, not a place.
A list of products gives each photo a name that carries the product's
id, `product-photo-<id>`, so that no two photos claim one name.

## What happens on the change

A change of screen is an ordinary change to the tree, so a shared
element needs nothing from the router.

1. **The arriving element claims the name** when its modifier attaches,
   and takes the box that the previous holder was seen in.
2. **On its first layout**, the arriving element is laid out at its own
   size and drawn at the old box, then animated to its own box.
3. **The departing element is hidden at once.** There is never a frame
   with both, or with neither.
4. **On arrival, the override is removed**, and the element is laid out
   by what it declares.

Coming back works the same way: the list's photo claims the name from
the product page's photo. Because both elements are live nodes, the
morph is not a snapshot: it can be interrupted, and everything inside
the element keeps drawing on the way. The box measured is the one the
element is seen in, so a card halfway down a scrolled list morphs from
where it appears.

## Options

| Option     | Type                          | Default       | What it does                                                |
| ---------- | ----------------------------- | ------------- | ----------------------------------------------------------- |
| `name`     | `string`                      | required      | What both elements answer to, across the runtime            |
| `morph`    | `'transform' \| 'geometry'`   | `'transform'` | Translate and scale, or animate the element's own box       |
| `scale`    | `'free' \| 'uniform'`         | `'free'`      | One ratio per axis, or the width's ratio on both            |
| `fadeFrom` | `number`                      | none          | Fade the arriving element up from this opacity as it morphs |
| `lift`     | `boolean`                     | `true`        | Draw the element above its screen and outside every clip    |
| `onMorph`  | `(morphing: boolean) => void` | none          | Told when a morph starts and when it ends                   |

It also takes the timing that every motion takes: `duration`, `easing`,
`spring`, `delay` and `reducedMotion`.

- **A morph is timed, not sprung.** The default is `slow` on the
  `standard` curve. A spring covers the same share of a move in the same
  time at any distance, so a long morph looks like a jump and a slow
  settle; a fixed duration reads as travel. Name a `spring` for a morph
  that follows a gesture.
- **Use `scale: 'uniform'` for text.** A title that is one line in a
  card and two lines on the page has different ratios across and down,
  and free scaling squashes the letters.
- **Use `morph: 'geometry'` for a shape with rounded corners whose
  aspect ratio changes**, such as a card that grows into a page.
  Scaling would stretch its corners. It animates the element's `left`,
  `top`, `width` and `height`, which runs layout each frame, and it
  needs an element with `position: 'absolute'` or `'fixed'` and numeric
  `left` and `top`.

## Where it stops

**The arriving screen must not fade in.** A screen's opacity applies
to everything inside it, the morphing element included. The departing
screen may fade, because nothing morphs out of it. So give `Presence`
an `exit` and no `enter`, as the example does:

<<< @/src/examples/SharedElementExample.tsx#swap

**A name must be unique on the screen, and stable.** The element that
claims a name last owns it, and the previous holder is hidden. Two
elements that stay on screen with one name leave one of them
invisible. A component reads `rootModifiers` once, so a reused
component given a new name keeps the old one: key the component by
whatever the name comes from. When the same item can appear in two
rows, name each card for its place instead, and let the page it opens
take the name of the card that was pressed.

**Lifting.** A morph usually passes over its neighbours and out of
clipping containers. With `lift` on (the default), the element is
drawn in a top layer for the length of the morph: above the rest of its
screen and outside every clip, with its ancestors' transforms, scroll
and opacity kept. It rises only to the top of the screen that holds it,
because `Presence` marks each screen as a boundary. Turn `lift` off for
an element that should stay in its layer, and use `onMorph` to raise an
ancestor yourself while the morph runs.

**A component needs `rootModifiers`.** A component's node has no box,
so a `modifiers` prop on a component is refused. The components in
`gesso-components` take `rootModifiers` instead:

```tsx
<Image src={photo} rootModifiers={[sharedElement({ name: `product-photo-${product.id}` })]} />
```

**A change of parameters morphs nothing.** Going from `/products/2` to
`/products/3` keeps the same screens mounted with new parameters, so
nothing arrives to claim a name.

**Scroll is not restored for you.** A screen that has left is removed
with its scroll offset, so a list you return to starts at the top and
the photo morphs to the wrong place. Record the offset with
`scrollPosition({ onChange })` and bind it back with `scrollY`.

**A one-axis stretch is a layout difference.** When a shared element
seems to inflate on one axis, compare its two boxes. A container that
stretches its children on one screen and hugs them on the other gives
two different boxes for the same content.

## Reduced motion

Under a reduced-motion preference, the arriving element is written
straight onto its own box and the change is a cut.
[Motion](/appearance/motion#reduced-motion) has the rest.

## Next

[Images and the resolver](/media/images-and-the-resolver) explains where
a photo like this one comes from: how an `Image` fetches, decodes and
shares its bitmap.
