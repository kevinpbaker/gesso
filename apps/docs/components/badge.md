---
description: 'Badge: a count or a short status word attached to something else, with its tones, props and what a screen reader hears.'
---

# Badge

`Badge` is a count or a short word attached to something else: the
open count beside an inbox title, "Waiting" at the end of a
conversation row, a dot that marks an unsent reply. It takes no press,
no focus and no keys, and holds no state of its own.

<LiveExample id="badge" height="420" />

<<< @/src/examples/BadgeExample.tsx#badge

The open count is the one badge that changes. Press "Resolve" on an
open conversation and the count goes down; a screen reader hears the
new count without focus moving. The tag counts and the status words
are plain badges, read as the text inside them. The red dot marks the
conversation with a reply typed and not sent.

## Tones

| Tone      | Ground              | Text                | Edge            |
| --------- | ------------------- | ------------------- | --------------- |
| `neutral` | `controlBackground` | `controlForeground` | `controlBorder` |
| `accent`  | `controlAccent`     | `controlBackground` | none            |
| `danger`  | `danger`            | `controlBackground` | none            |

`neutral` is for a count that is only a count. It is the only tone
with an edge, because its ground is the colour of a surface and would
have no shape without one. The text on `accent` and `danger` is the
same colour a filled [Button](/components/button) of that tone uses,
so a theme that raises the contrast of one raises the other.

Every value is a palette name, resolved against the theme the badge is
under. To change a badge's colours, put a theme around it; see
[Themes and the environment](/appearance/themes-and-the-environment).

## Counts and `max`

`count` draws a figure, and `max` caps it: a count of 1284 with the
default `max` of 99 draws "99+", so the pill cannot grow past the width
of three characters and a plus.

A count of 0 draws "0". Whether a badge with nothing to count is in the
tree is your decision: an inbox hides it, and a filter count may show
it to say the filter matched nothing. Given both `count` and `label`,
the badge draws the count.

## The props that matter

| Prop    | Type        | Default     | What it does                                                    |
| ------- | ----------- | ----------- | --------------------------------------------------------------- |
| `label` | `string`    | `''`        | The word on it, such as "Open" or "Failed".                     |
| `count` | `number`    | none        | A figure, drawn instead of `label`.                             |
| `max`   | `number`    | `99`        | The largest figure drawn as itself. A larger count draws `99+`. |
| `tone`  | `BadgeTone` | `'neutral'` | `neutral`, `accent` or `danger`.                                |
| `dot`   | `boolean`   | `false`     | Draw an 8 pixel circle with no text.                            |
| `name`  | `string`    | none        | The accessible name, when the text on the badge cannot be it.   |
| `live`  | `boolean`   | `false`     | Announce changes: the badge becomes a polite `status`.          |

`Badge` also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`.

`label`, `count`, `max`, `tone` and the text of `name` follow a bound
value. `dot`, `live` and whether `name` was given are read once, when
the badge is built, because they decide its shape and role. To change
one of those, give the badge a new `key`.

## Behaviour

### What a screen reader hears

| Badge       | Role     | Name                   | Announced     |
| ----------- | -------- | ---------------------- | ------------- |
| Plain       | none     | none; the text is read | No            |
| With `name` | `image`  | `name`                 | No            |
| With `live` | `status` | `name`, else the text  | Yes, `polite` |

A plain badge declares no role. The figure or word inside it is text,
so a reader going through the row reads "Waiting" with the rest of the
row. A `status` on every badge would announce numbers that did not
change.

`live` is for a badge whose changes the reader needs to know about,
such as an open count that goes up while they read something else.
Most badges are not, so it is off by default.

`name` is for when the text cannot say what the badge means: "4" on its
own is not a sentence anyone can act on. With a name, the badge is an
`image`, and the "4" inside it is not read a second time.

A dot has no text, so a dot without `name` tells a screen reader
nothing. The component warns once in the console when it sees one.

```tsx
// Warns: nothing says what the dot means.
<Badge dot tone="danger" />

// Says it.
<Badge dot tone="danger" name="Reply not sent" />
```

### Pointer and keyboard

A badge is not a tab stop and is not hit-testable, so a count drawn
over an icon does not take the press from the icon under it.

### At a small width

A badge does not shrink in a row (`flexShrink: 0`) and its text does not
wrap, because half a count is worse than none. Let the text beside it
shrink instead, as the conversation subjects in the example do with
`maxLines={1}` and an ellipsis.

## When to use something else

- Something the reader can press or toggle: [Chip](/components/chip).
- A message that needs a sentence and may need action:
  [Alert](/components/alert).
- Work in progress: [Spinner](/components/spinner) or
  [ProgressBar](/components/progress-bar).

## Next

[Spinner](/components/spinner) shows that work is going on when there
is no way to say how much is left.
