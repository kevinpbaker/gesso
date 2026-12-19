---
description: 'Card: group related content on a bordered surface, with a heading a screen reader also hears.'
---

# Card

`Card` puts related content on one surface: a padded column on the
`surface` colour, with a border, rounded corners and an optional
heading. Use it when a set of things belongs together, such as an order
and its actions, and the screen would otherwise read as one long list.

<LiveExample id="card" height="440" />

<<< @/src/examples/CardExample.tsx#card

## Two ways to give it a heading

- **`title`** draws the heading for you, in the `bodyLarge` role at
  weight 600, and names the card for a screen reader. The order card
  does this.
- **`label`** names the card without drawing anything. Use it when the
  heading is more than text, such as the "Low stock" heading and its
  count in the second card, and draw the heading yourself inside the
  card.

A card with neither is still a `group`, but with no name, so a screen
reader announces a boundary it cannot explain. Give it one or the other.

## The props that matter

| Prop       | Type      | Default      | What it does                                                    |
| ---------- | --------- | ------------ | --------------------------------------------------------------- |
| `title`    | `string`  | `''`         | A heading above the content. Empty draws nothing.               |
| `label`    | `string`  | `''`         | The accessible name. Falls back to `title`.                     |
| `padding`  | `number`  | `16`         | The space between the border and the content.                   |
| `children` | `UiChild` | an empty row | What the card holds. Put several things in a `column` or `row`. |

The card also takes the [shared layout props](/components/#layout-is-yours)
and `rootModifiers`. It sizes itself to its content, so `width` is
usually the one to pass. The gap under the heading is 12, and the fill
and border are the `surface` and `border` tokens, so a
[theme](/appearance/themes-and-the-environment) restyles every card at
once.

The children are followed, so content that changes is drawn as it
changes.

## Keyboard, focus and screen readers

- A card is not a tab stop and binds no keys. What is inside it keeps
  its own keyboard behaviour: `Tab` goes straight to the first button.
- It is a `group`, named by `label`, or by `title` when there is no
  label. Content inside announces itself as it would anywhere else.
- It is not a landmark, so it does not appear in a screen reader's list
  of regions beside the real navigation.
- When `label` is empty, the name is the title at the moment the label
  last changed, and it does not follow later changes to `title`. If the
  title changes, pass a `label` too.

## At a small width

A card is as wide as its layout makes it, and its content wraps or
shrinks inside the padding as it would without the card. At 340 px,
reduce `padding` to 12 to give the content more room, as the second
card does.

## When to use something else

- A line between two parts of one surface: [Divider](/components/divider).
- Sections that open and close: [Accordion](/components/accordion).
- A group of controls that act on the same thing: [Toolbar](/components/toolbar).
- Content that sits above the page and needs a decision:
  [Dialog](/components/dialog).

## Next

[Divider](/components/divider) separates the parts of a card, or of
anything else.
