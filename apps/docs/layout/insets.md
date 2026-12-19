---
description: Keep content clear of what floats over it, whether that is a bar of your own, the soft keyboard or the screen's safe area.
---

# Insets

Three different things can cover the edge of a screen: a bar the app
floats over its own content, the soft keyboard, and the platform's safe
area (a notch, a home indicator, a window's rounded corner). An inset
registry puts all three on the same four numbers, one per edge. Whatever
covers an edge publishes the room it takes, and a screen keeps clear of
the total without knowing what covers it.

The catalogue below has a cart bar over its bottom edge. The bar
publishes its 56 px, and the list keeps 16 px plus that room clear at
its end, so the last product is never under the bar. Press "Empty cart":
the bar leaves and the list gives the room back. Add a product and it
comes back.

<LiveExample id="insets" height="320" />

<<< @/src/examples/InsetsExample.tsx#bar

## The registry

An app provides one `UiInsetRegistry` on its root, with the `insets`
prop:

```tsx
const insets = new UiInsetRegistry();

<box width={percent(100)} height={percent(100)} insets={insets}>
```

It is one per app rather than one per module, for the same reason the
theme is: an inset says what is over the content in this window, and a
runtime with two windows has a registry for each. The example provides
its own on its screen, which works the same way.

## Publishing

Anything drawn over the content rather than in it says so with
`publishInset`:

```tsx
<row position="absolute" left={0} right={0} bottom={0} height={56} modifiers={[publishInset({ edge: 'bottom' })]}>
```

It publishes its own measured height on a horizontal edge and its width
on a vertical one. Pass `extent` when the node's own box is not the
answer. The contribution is published again whenever the box changes, so
a bar that grows moves the content with it, and it is withdrawn when the
modifier detaches, so a bar that leaves gives its room back.

Hold the modifier list still. A modifier's arguments are compared by
identity, so an inline `[publishInset({ edge: 'bottom' })]` detaches and
attaches again on every render. The example keeps its lists at module
scope.

## Keeping clear

A scrolling page keeps clear of whatever is in the registry with
`insetPadding`:

```tsx
<scrollview modifiers={[insetPadding({ bottom: 16 })]}>
```

That is 16 px plus whatever the bars, the keyboard and the safe area
take at the bottom now, and it follows all three as they change. Only
the edges you name are written, so it works beside a `paddingX` the
element sets itself.

Two more modifiers take the same edges for something that floats itself:

| Modifier       | Writes             | For                                                                    |
| -------------- | ------------------ | ---------------------------------------------------------------------- |
| `insetPadding` | `paddingTop`, …    | A page or a list whose content must stay clear                         |
| `insetMargin`  | `marginTop`, …     | A sheet that floats a little above the home indicator and the keyboard |
| `insetOffset`  | `top`, `bottom`, … | A positioned node, such as a floating button, kept the same gap clear  |

`insetOffset({ bottom: 24 })` is CSS's `calc(24px +
env(safe-area-inset-bottom))`.

The edges are physical, not logical, because these are physical facts: a
soft keyboard is at the bottom of the screen in every language, and a
notch does not move when the reading direction does.

## Two on one edge: the larger wins

Two things over the same edge overlap far more often than they stack. A
bar drawn across the home indicator already covers the safe area under
it, and a keyboard that pushes a bar up covers the bar too. Adding them
would keep the content clear of a strip that nothing covers.

So each edge takes the largest contribution on it. A bar that really
sits on top of another one publishes the total it covers, because only
it knows that.

## The keyboard and the safe area

The safe area and the soft keyboard come from the browser's
`visualViewport` and `env(safe-area-inset-*)`, which only the main
thread can read. The framework reads them for you: on mount, `GessoApp`
and `WorkerApp` call `observeViewportInsets`, which sends four numbers
to the runtime, and the runtime publishes them into the registry on the
root as one more contributor. So an `insetPadding` keeps clear of the
keyboard with no more code.

The same four numbers are on `ShellService`, as a cell, for an app that
provides its registry somewhere other than the root, or wants the
platform's share apart from its own bars:

```ts
const platform = ctx.inject(ShellService).viewportInsets;
```

`observeViewportInsets` reports once at the start as well as on each
change, because a keyboard that is already open and a notch that was
always there send no event. Where there is no `visualViewport`, it
reports zeros once and stops.

The safe area is read from four custom properties on the document
element, because `env()` works only in CSS. Declare them in the page's
stylesheet:

```css
:root {
  --gesso-safe-area-top: env(safe-area-inset-top, 0px);
  --gesso-safe-area-right: env(safe-area-inset-right, 0px);
  --gesso-safe-area-bottom: env(safe-area-inset-bottom, 0px);
  --gesso-safe-area-left: env(safe-area-inset-left, 0px);
}
```

Without them the safe area is zero, not an error.

**Not checked on a device.** Specs drive this path with a fake
`visualViewport`; no one has yet checked that a real notch or keyboard
reports what you expect.

## Next

[Right to left](/layout/right-to-left) covers the edges that are
logical: padding and margin that follow the reading direction.
