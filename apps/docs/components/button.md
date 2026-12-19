---
description: 'Button: the themed action control, with variant, tone and size, one label that is both the words and the name, and hover, press and focus already on it.'
---

# Button

`Button` is the control a person presses to do something: save, pack an order, refund it. It draws its padding, radius, colours, hover, press, focus ring and pointer cursor from the theme, and its `label` is both the words on it and the name a screen reader reads.

<LiveExample id="button" height="240" />

<<< @/src/examples/ButtonExample.tsx#button

Press "Mark as packed": the status changes and the button turns disabled, because the order is no longer waiting to be packed.

## Variant and tone

Two props say what a button is for. `variant` is how much of the surface it claims, and `tone` is what the action means. The example uses four of the twelve pairs.

| Axis      | Values                                 | Default     |
| --------- | -------------------------------------- | ----------- |
| `variant` | `filled`, `tonal`, `outlined`, `plain` | `'filled'`  |
| `tone`    | `neutral`, `accent`, `danger`          | `'neutral'` |
| `size`    | `small`, `medium`, `large`             | `'medium'`  |

- `filled` is for the one action the screen is about. Give a screen one.
- `tonal` is for a secondary action beside it.
- `outlined` is for an action that a filled button would make too loud, such as a refund in the `danger` tone.
- `plain` is for an action that reads as a link.

Each pair is a pair of palette names, so a button follows the light and dark appearance with no code of yours. `size` changes the padding, the radius and the type role together.

The three are read once, when the button is built, because the variant decides how it answers the pointer. To change a button's variant, change its `key`, which builds a new one.

## An icon instead of words

When the face of a button is a glyph, pass the glyph as the child and keep `label` as the name:

```tsx
<Button label="Print label" variant="plain">
  <Icon path={PRINTER} size={20} />
</Button>
```

A button centres its children both ways. For an icon beside a label, put a `<row>` inside it. A lone Observable child is read as the button's text, so put an Observable icon in an array (`{[icon$]}`) or a `<box>`.

## Props

| Prop            | Type                         | Default     | What it does                                                           |
| --------------- | ---------------------------- | ----------- | ---------------------------------------------------------------------- |
| `label`         | `string`                     | `''`        | The words on it, and the accessible name                               |
| `description`   | `string`                     | `''`        | Longer help, for a label that cannot say everything                    |
| `variant`       | `ButtonVariant`              | `'filled'`  | How much of the surface it claims                                      |
| `tone`          | `ButtonTone`                 | `'neutral'` | What the action means                                                  |
| `size`          | `ButtonSize`                 | `'medium'`  | How big it is                                                          |
| `disabled`      | `boolean`                    | `false`     | Refuses presses and draws the label in the disabled foreground token   |
| `busy`          | `boolean`                    | `false`     | Refuses presses and announces `busy`, without looking disabled         |
| `tabStop`       | `boolean`                    | `true`      | Whether Tab stops on it; false leaves it pressable and focusable       |
| `expanded`      | `boolean`                    | none        | Whether the popup it opens is open; announced as expanded or collapsed |
| `controls`      | `UiNode \| null`             | none        | The node it shows or changes, usually that popup while it is open      |
| `onClick`       | `() => void`                 | none        | Fired on a press, and on Enter or Space                                |
| `onFocusChange` | `(focused: boolean) => void` | none        | Told when the button itself takes or loses focus                       |
| `children`      | `UiChild`                    | the label   | Content instead of the words; `label` stays the name                   |
| `ref`           | `UiNodeRef`                  | none        | Receives the button's node, for focus and for anchoring a popup        |

Every prop takes a plain value or an Observable of one, except `variant`, `tone` and `size`, which are read once. Layout props such as `width` and `margin` go on the button itself, as the [Overview](/components/) describes.

Use `busy` while the action runs, not `disabled`. A saving button is not one you may not press: it is already doing what you would press it for, and it keeps its place in the Tab order.

Use `tabStop={false}` for a button that is the pointer's way to something with its own key, such as a Next button beside a `j` shortcut. A click, a screen reader and `focus()` still reach it.

## A button that opens something

A button that opens a [popover](/components/popover) or a panel says so with two props. `expanded` is whether the popup is open. `controls` is the popup's node, which a screen reader offers to move to.

```tsx
<Button ref={node => (anchor.value = node)} label="Filters" expanded={open} controls={panel} />
```

Leave `expanded` out on a button that opens nothing. It is not the same as `false`: "collapsed" tells a screen reader that there is something behind the button.

## Behaviour

- **Keyboard:** Tab reaches the button, and Enter or Space presses it. A disabled or busy button ignores both.
- **Focus:** the button draws the same focus ring as every other control in the library, and the cursor is a pointer.
- **Screen reader:** the role is `button` and the name is `label`. It announces `busy`, `disabled`, and `expanded` or `collapsed` once you give `expanded`.
- **Pointer:** `outlined` and `plain` buttons, and `tonal` ones in the neutral and danger tones, move to the hovered and pressed control tokens. A `filled` button, and a `tonal` one in the accent tone, has no lighter ground to move to, so it dims instead.
- **Small width:** a button is as wide as its label. Put a row of buttons in `flexWrap="wrap"`, as the example does, so they move to a new line at 340 px instead of overflowing.

Colours, padding, radius and the dim of a filled button are theme tokens, not props. [Restyling the controls](/components/restyling) lists them.

## When to use something else

- To go to another page, use a [Link](/components/link). A link navigates; a button acts.
- For an option that stays on or off, use a [Chip](/components/chip) or a [Switch](/components/switch).
- For a row of actions that can overflow, use a [Toolbar](/components/toolbar).

## Next

[Link](/components/link) is the control for navigation, and the next page in Actions.
