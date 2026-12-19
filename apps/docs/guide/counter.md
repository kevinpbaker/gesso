---
description: Write a component, bind a value into a node, and handle a click.
---

# Your first component

A Gesso component is a function. It is called once, and what it returns
is a tree of nodes that stays. When the count changes, nothing runs
again: the caption is bound to a cell, so one property on one node is
written, and the next frame is drawn from it.

<LiveExample id="firstcomponent" height="200" />

The example above runs in a render worker on this page. This is all of
its source, and the test suite imports the same file:

<<< @/src/examples/FirstComponentExample.tsx

## Three values, three tools

- `input(inputs.product, 'Mug')` reads an input from the parent and
  gives it a default. The input stays a cell, so a parent that changes
  the product later still reaches this node.
- `internalState(0)` is state that the component owns. `count.value++`
  writes it, and marks exactly the bindings that read it.
- `computed(() => ...)` is a value made from other cells. The caption
  reads `count.value`, so it follows the count and is written again when
  the count changes.

`function BasketCount(inputs: Inputs<{ product?: string }>): UiChild`
is the whole signature. A component that takes no inputs is
`function Name(): UiChild`.

## No colours and no sizes

The example names no colour: no hex value, and no palette number. A
`Button` reads the theme's control tokens, and `color="textMuted"` is a
theme token, so the example follows this site's light and dark toggle
without knowing that either exists. [Light and dark](/guide/appearance)
shows the root component that arranges it.

It names no font size either. `textStyle="title"` is a role in the
theme's [type scale](/appearance/typography), not a size, a weight and a
line height. A number or a colour written on an element is the
exception, and usually means a role is missing from the scale.

## One label, two jobs

`<Button label="Add one" />` sets the words on the button and the name
that a screen reader reads. On a button with words, those are the same
thing. The [Button page](/components/button) has the rest.

## Next

[Components run once](/guide/components-run-once) explains what "called
once" means for where state and derived values go.
