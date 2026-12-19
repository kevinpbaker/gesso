---
description: 'Tooltip: a label that appears beside a control after a pause, as a modifier on the element or a component around it.'
---

# Tooltip

A tooltip is a short label that appears beside something after a pause.
Use it to name a control whose face does not, such as an icon button or
a status badge. It is always a second way of saying something, never
the only one, because it shows only for a reader who hovers or tabs
onto the trigger.

<LiveExample id="tooltip" height="220" />

<<< @/src/examples/TooltipExample.tsx#tooltip

Hover an icon and wait, or tab onto one: the tooltip says what the icon
does. Refund order puts its tooltip below. Hover the Packed badge: it
is not a control, so the `Tooltip` component around it does the
listening.

## Two forms, one tooltip

The modifier, `tooltip()`, listens to the element it is attached to and
adds nothing to the tree. On a library component, such as `Button`,
pass it in `rootModifiers`. The `Tooltip` component wraps its child in
a box instead, because a component cannot listen on a node it did not
draw, and that box takes part in layout. Use the modifier, and use the
component when the trigger is a child you were handed.

Both open the same box, `tooltipContent(text)`, which is exported too.

## The modifier

```tsx
const printTip = tooltip(ctx, { text: 'Print shipping label' });

<Button label="Print shipping label" variant="plain" rootModifiers={[printTip]}>
  <Icon path={PRINTER} style="stroke" size={20} />
</Button>;
```

| Option      | Type               | Default | What it does                                          |
| ----------- | ------------------ | ------- | ----------------------------------------------------- |
| `text`      | `string`           | none    | What the tooltip says. An empty string opens nothing. |
| `placement` | `OverlayPlacement` | `'top'` | Which side of the trigger it sits on.                 |
| `delay`     | `number`           | `400`   | Milliseconds the pointer must rest before it opens.   |

The first argument is the component's context, because a modifier has
no component of its own to get the overlay layer from. That context is
also what closes the tooltip when the component unmounts.

Build the modifier once, in the component body. Each call to
`tooltip()` takes an overlay entry of its own, and the body runs once,
so a `const` there is right. The options are plain values: a tooltip
whose text changes while it is open opens again with the new text.

## The component

| Prop        | Type               | Default       | What it does                                             |
| ----------- | ------------------ | ------------- | -------------------------------------------------------- |
| `text`      | `string`           | `''`          | What the tooltip says. Empty opens nothing.              |
| `placement` | `OverlayPlacement` | `'top'`       | Which side of the wrapper it sits on.                    |
| `delay`     | `number`           | `400`         | Milliseconds the pointer must rest before it opens.      |
| `children`  | `UiChild`          | an empty text | The trigger, wrapped in the box that does the listening. |

`text`, `placement` and `delay` may each be a plain value or a cell,
and are read when the tooltip opens. The child is read once. `Tooltip`
takes none of the shared layout props, so its box sizes itself to the
child, and the tooltip is placed against that box.

## Placement

`placement` takes a side: `top`, `bottom`, `left`, `right`, `start` or
`end`. Each also takes a `-start` or `-end` suffix that lines the
tooltip up with one edge of the anchor instead of centring it. The
tooltip sits 6 pixels off the anchor, and the layout engine follows the
anchor through a scroll and flips the tooltip at the edge of the
window.

`start` and `end` are the reading edges. In right-to-left text `start`
is the anchor's right. `left` and `right` stay where they say, for a
tooltip that must be on one side whatever the language.

## Behaviour

| Event          | What happens                                              |
| -------------- | --------------------------------------------------------- |
| Pointer enter  | Opens after `delay`                                       |
| Pointer leave  | Closes, and cancels a pending open that had not fired yet |
| Pointer down   | Closes                                                    |
| Keyboard focus | Opens at once, with no delay, so a keyboard reaches it    |
| Blur           | Closes                                                    |
| Escape         | Closes, wherever focus is, until pointer or focus returns |

Escape closes a tooltip without moving the pointer or the focus, which
[WCAG 1.4.13](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus)
asks of anything that appears on hover. It is heard before the page's
own keys, so an Escape that closes a tooltip inside a dialog does not
close the dialog too. With no tooltip open, Escape goes on to the page.

A tooltip opens on keyboard focus, so give it a trigger that Tab can
reach. Only focus that draws a ring opens it: a press also focuses the
control it lands on, and a tooltip opened then would cover whatever the
press opened. A key pressed afterwards makes that focus visible, and
the tooltip opens then. The component form follows focus anywhere
inside its box.

Neither the tooltip nor its box is a tab stop.

## What a screen reader hears

| What    | Value                                                                   |
| ------- | ----------------------------------------------------------------------- |
| Role    | `tooltip`, on the box that opens                                        |
| Name    | `text`                                                                  |
| States  | None                                                                    |
| Focus   | Never taken. The tooltip is read, not visited                           |
| Pointer | `pointerEvents: 'none'`, so it never intercepts a press meant for below |

The tooltip is its own record in the semantics tree, not the trigger's
description, so give the trigger its own `label`, as the icon buttons
in the example do.

The tooltip draws in the
[overlay layer](/layout/positioning-and-overlays#the-overlay-layer), so
opening one moves nothing on the page. Its colours are the palette's
`tooltipBackground` and `tooltipForeground`; set those two in a
[theme](/appearance/themes-and-the-environment) to restyle every tooltip.

## When to use something else

- Content with something to press, or a note to read at length:
  [Popover](/components/popover).
- A message the reader did not ask for: [Toast](/components/toast).
- A name that must always be visible: put it in the control's text.

## Next

[Toast](/components/toast) is what to raise when the application has
something to say without being asked.
