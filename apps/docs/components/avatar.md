---
description: 'Avatar: show a person or an organisation as a small picture, with initials or a glyph when there is no picture.'
---

# Avatar

`Avatar` shows a person or an organisation as a small picture: beside a
name in a list, in a header, or in a row of the people on a task. When
there is no picture, or the picture fails to load, it draws initials
from the name, and when there is no name either, a generic glyph.

<LiveExample id="avatar" height="460" />

<<< @/src/examples/AvatarExample.tsx#avatar

Marisol and Kenji have photos. Ruth's photo link is broken and Sam never
uploaded one, so both show initials. The empty slot in the support rota
has no name, so it shows the glyph. The photos are painted by a resolver
the example supplies; see [Image](/components/image).

## The fallback chain

```tsx
<Avatar src={account.photo} name={account.name} />
```

That one line covers every case:

1. A `src` that loads draws the picture.
2. No `src`, an empty string, or a picture that fails to load draws the
   initials from `name`.
3. No name draws the glyph.

An empty `src` counts as no picture, because data often holds `''`
rather than nothing. `src` can be a list of sources for the same
picture, tried in order. When a picture fails, a new `src` is tried
again rather than written off. Every layer stands on the theme's
`placeholder` colour, so a list does not change colour as the pictures
arrive.

## Initials

| Name           | Initials | Why                                                      |
| -------------- | -------- | -------------------------------------------------------- |
| `Marisol Vega` | `MV`     | The first part and the last                              |
| `Kenji`        | `K`      | One part, one letter                                     |
| `Mei Lin Chen` | `MC`     | The first part and the last, so a middle name is skipped |
| `박 서연`      | `박서`   | A script with no case is left as it is                   |
| `''` (empty)   | none     | Nothing to take initials from, so the glyph is next      |

The first letter of each part is taken by grapheme, so a letter with
combining marks, an emoji or a flag is never cut in half. Case is raised
with `toLocaleUpperCase`. Pass `initials` when the rule reads a name
wrongly: an organisation that goes by its letters, as "FC" does for
Fern and Clay Café, or a name with the family name first.

## Sizes and shapes

| `size`   | Side  | Where it fits                        |
| -------- | ----- | ------------------------------------ |
| `small`  | 24 px | Beside a word, or in a row of people |
| `medium` | 40 px | A row in a list. The default         |
| `large`  | 64 px | A card, or a person's own page       |

`size` also takes a number, such as `128` for a profile header. The
initials are 40% of the side and the glyph 60%, so a number is drawn as
well as a step. `shape="square"` rounds the corners by a sixth of the
side; use it for organisations, as the wholesale account does, and
`circle` for people. `size` and `shape` are followed, so an avatar that
grows does not need a new `key`.

## The props that matter

| Prop       | Type                          | Default     | What it does                                                 |
| ---------- | ----------------------------- | ----------- | ------------------------------------------------------------ |
| `src`      | `string \| readonly string[]` | none        | The picture, or several sources for it tried in order.       |
| `name`     | `string`                      | none        | The person or organisation. Gives the initials and the name. |
| `initials` | `string`                      | from `name` | The initials to draw instead of the derived ones.            |
| `icon`     | `string`                      | a person    | SVG path data for the glyph, on a 24 grid.                   |
| `size`     | `AvatarSize \| number`        | `'medium'`  | `small`, `medium`, `large`, or a side in pixels.             |
| `shape`    | `'circle' \| 'square'`        | `'circle'`  | A circle, or a square with rounded corners.                  |
| `label`    | `string`                      | `name`      | The accessible name. `''` makes the avatar decorative.       |
| `ref`      | `UiNodeRef`                   | none        | Receives the avatar's node, to anchor a menu to it.          |

`Avatar` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. There is no colour prop: the ground is
`placeholder`, the initials are `text` and the glyph is `textMuted`, so
a [theme](/appearance/themes-and-the-environment) restyles them.

## Keyboard, focus and screen readers

An avatar is not a tab stop and binds no keys. What a screen reader
hears depends on where it sits:

- **Beside the name it shows**, as in the team list, pass `label=""`.
  The avatar is still drawn but is not in the semantics tree, so the
  reader hears "Marisol Vega" once, not twice.
- **Standing alone**, as in the support rota, leave `label` out. The
  avatar is an `image` named by `name`, because it is the only thing
  that names the person.
- An avatar with no name and no label is decorative, like the empty
  slot.

The picture inside never has a record of its own, so the person is not
announced twice.

## At a small width

An avatar keeps its side and does not shrink in a row, so the text
beside it is what gives way: give that text `maxLines` and
`textOverflow="ellipsis"` when names can be long. A row of `small`
avatars with an 8 px gap fits nine across at 340 px.

## When to use something else

- A photo that is content, not a person: [Image](/components/image).
- A count or a status on top of an avatar: [Badge](/components/badge).
- A glyph for an action or a thing: [Icon](/components/icon).

## Next

[Video](/components/video) plays a clip in the same kind of box an
image fills.
