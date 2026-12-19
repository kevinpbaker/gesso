---
description: 'Chip: a pill that is on or off, for a row of filters, with its variants, props, keyboard map and semantics.'
---

# Chip

A `Chip` is a pill that is on or off. Use a row of them when the options narrow a list below it: the categories above a product list, the filters along a toolbar. A press turns a chip on or off, and the chips that are on say what the list shows.

<LiveExample id="chip" height="340" />

<<< @/src/examples/ChipExample.tsx#chip

Press a category: it turns on, "All" turns off, and the list follows. "Low stock" is a switch of its own, "Clear filters" is never on, and "On sale" is disabled.

## Controlled and uncontrolled

A chip is controlled when you pass `selected`, and uncontrolled when you pass `defaultSelected`.

```tsx
// Controlled: one cell holds the choice, and each chip reads it.
<Chip label="Mugs" selected={computed(() => category.value === 'Mugs')} onPress={() => (category.value = 'Mugs')} />

// Uncontrolled: the chip holds its own value and reports changes.
<Chip label="Low stock" defaultSelected onPress={next => save(next)} />
```

A row of filters wants the controlled form, as the category row in the example uses. One cell holds the choice, so two chips cannot be on at once. `onPress` fires with the value the chip would take, and a controlled chip does not move until you write back.

Pass neither, and the chip is a plain button that is never on, such as "Clear filters". Passing both throws.

## Variants

| Axis      | Values               | Default    | Use it for                                                             |
| --------- | -------------------- | ---------- | ---------------------------------------------------------------------- |
| `variant` | `filled`, `outlined` | `'filled'` | `filled` for a row that filters a whole page; `outlined` for a toolbar |
| `size`    | `small`, `medium`    | `'medium'` | `small` for a dense toolbar row                                        |

The example shows both: filled and medium for the categories, outlined and small for the row under them. A filled chip that is on inverts its colours. An outlined chip that is on fills with the selection colour and takes the accent for its ring. A chip that is off draws its word in `textMuted`, so the chips that are on stand out.

A chip and a [Button](/components/button) of the same size are the same height, so they can share a row. `variant` and `size` are read once; to change one, change the chip's `key`.

## Props

| Prop              | Type                          | Default    | What it does                                                                     |
| ----------------- | ----------------------------- | ---------- | -------------------------------------------------------------------------------- |
| `label`           | `string`                      | `''`       | The word on it, and the accessible name unless `name` says more                  |
| `name`            | `string`                      | the label  | The accessible name, when it should say more than the word                       |
| `description`     | `string`                      | `''`       | Longer help, for a word that cannot say everything                               |
| `selected`        | `boolean`                     | none       | Whether it is on, when the application owns it. Makes the chip controlled        |
| `defaultSelected` | `boolean`                     | none       | The starting value, when the chip owns it. Makes the chip uncontrolled           |
| `onPress`         | `(selected: boolean) => void` | none       | Fired on a click and on Enter or Space, with the value the chip would take       |
| `count`           | `number` or `string`          | none       | A figure after the word, also read after it                                      |
| `icon`            | `string`                      | none       | SVG path data for a glyph before the word, on the usual 24 grid                  |
| `variant`         | `ChipVariant`                 | `'filled'` | `filled` or `outlined`                                                           |
| `size`            | `ChipSize`                    | `'medium'` | `small` or `medium`                                                              |
| `textStyle`       | `UiTypographyRole`            | the size's | The role the word is set in                                                      |
| `disabled`        | `boolean`                     | `false`    | Refuses presses and keys, and draws the word in the disabled foreground token    |
| `ref`             | `UiNodeRef`                   | none       | Receives the node that is the chip, for focusing it or anchoring something to it |

Every prop takes a plain value or an Observable of one. `count` and `icon` can arrive late, for a row drawn before its counts load: the chip draws them when they come, and keeps no gap while they are absent.

Use `name` when the word alone does not say what a press does, for example `name="Show mugs, 6 products"`. Without `name`, the count joins the label: "Mugs, 6".

## Behaviour

| Key     | What it does     |
| ------- | ---------------- |
| `Space` | Toggles the chip |
| `Enter` | Toggles the chip |

- **Focus:** each chip is one tab stop and draws the control focus ring. A disabled chip takes neither key.
- **Screen reader:** the role is `button`, and the `pressed` state follows `selected`, as `aria-pressed` does. The name is `name`, or `label` with `count` after it. Wrap a row in `role="group"` with a `label`, as the example does, so the reader hears what the row filters.
- **Pointer:** a chip hovers and presses with the control tokens. A filled chip that is on dims instead, as a filled button does.
- **Small width:** put the row in `flexWrap="wrap"` with a `rowGap`. At 340 px the example's six categories take three lines.

Colours and metrics come from the theme. [Restyling the controls](/components/restyling) lists the tokens.

## When to use something else

- When the options are exclusive and choose which panel shows, use [Tabs](/components/tabs) or a [SegmentedControl](/components/segmented-control).
- When the choice takes effect on a form's submit, not at once, use a [Checkbox](/components/checkbox).
- For an action with no on or off state, a [Button](/components/button) is clearer than a chip that is never on.

## Next

[Toolbar](/components/toolbar) puts a row of buttons and chips together, and moves what does not fit into a menu.
