---
description: 'Attach behaviour to an element without wrapping it: the modifiers prop, the override cascade, what survives a rebuild, what a modifier may touch, and the modifiers Gesso ships.'
---

# Modifiers

A modifier attaches behaviour to an element. Hover and press state, a focus ring, a border on one edge, a tooltip, a drag: each is a value in the element's `modifiers` array, not a component wrapped around it. A wrapper is one more node in layout and in the inspector; two modifiers on one element stay one element.

Pick who takes a support conversation below. Each row lights under the pointer, shows a ring when you Tab to it, and has a line under it, all from one set of modifiers. A press outside the list lets the choice go.

<LiveExample id="modifiers" height="420" />

<<< @/src/examples/ModifiersExample.tsx#rows

The prop takes an array, and only elements take it. A component's node is a fragment with no box and no paint, so passing `modifiers` to a component throws. Components that expect a modifier from outside take `rootModifiers` instead, which puts it on the element the component renders. The controls in `gesso-components` take it.

## Naming a set

The rows share one set, named once at module level:

<<< @/src/examples/ModifiersExample.tsx#bundle

`bundle` flattens what it is given, other bundles included, keeps the order, and freezes the result. Pass it as `modifiers` itself. It is built once, where `modifiers={[INTERACTION, ...RING]}` allocates a new array on every render.

A bundle carries behaviour, not paint. The colours a hovered row takes are palette names inside `interactive()`'s options, so one bundle is right in light and dark. The colours a row has at rest stay on the element.

## What `interactive()` does

`interactive()` publishes `hovered` and `pressed` as the node's `visualState`, and writes the `hovered` and `pressed` property maps while those states last, the pressed map over the hovered one. Hover and press are one modifier because both write `visualState`, and two modifiers writing one property conflict. `hoverable()` and `pressable()` are the same kind with one half off.

The state alone paints nothing: the property maps say what a hovered control looks like.

Under a node that provides `ShownAsKey` as `'hovered'`, `'pressed'` or `'focused'`, every `interactive()` and `focusRing()` shows that look without a pointer, for a design tool.

## The override cascade

A modifier does not write onto the node. It writes into a cascade:

```text
effective(property) = the last override in modifier order,
                      else what the element declared
```

- **Giving up a write restores the declared value**, not a default. In the example the declared background is a `computed` that says `surface`, or `selectionBackground` for the chosen row. Click a row and move off it: it goes back to the selection colour, because that is what the element now declares.
- **A binding that emits during an override updates the declared value**, and the override still wins until it ends. That is what the click above did.
- **Later in the list wins.** Two modifiers that write one property are allowed, warn once per node and property, and the later one wins. A component therefore lists its own modifiers before a caller's `rootModifiers`.

A restore carries the property's dirty flags, so a restored `width` lays out again and a restored colour repaints. A write to a property name the registry does not know throws, because an unknown name is a typo.

## What survives a rebuild

When an element is built again, its modifiers are matched to the previous ones by kind and position, and their arguments are compared by value. Plain objects and arrays are compared key by key and item by item, up to eight levels deep. Anything else, a function, an Observable or a class instance, is compared by identity, because a new callback or a new stream is a new argument.

- **Equal arguments:** nothing happens. The modifier stays attached and keeps its state. `interactive({ hovered: { opacity: 0.9 } })` written inline is the same modifier on the next render.
- **Different arguments:** a kind with an `update` is told and stays attached. A kind without one, which is most, detaches and attaches again: a hover highlight blinks off, `autoFocus()` fires again, a drag in progress is dropped.

So watch callbacks. An arrow function written inside a render is a new function every time:

```tsx
// Attached again on every render: the arrow is new each time.
<box modifiers={[clickOutside({ onOutside: () => close() })]} />;

// Attached once: the handler is made once, in the component body.
const closeOnOutside = clickOutside({ onOutside: close });
<box modifiers={[closeOnOutside]} />;
```

Module scope and a component body, which [runs once](/guide/components-run-once), are the natural homes for a modifier value.

The list itself is fixed per element: arguments vary, and a different set of behaviours is a re-render of the parent.

## What a modifier may touch

Everything a modifier does goes through its host, and the host offers only this:

| Capability         | Host API                                                     |
| ------------------ | ------------------------------------------------------------ |
| The node           | `node`                                                       |
| Read a property    | `get(name)`, the effective value including inheritance       |
| Write, and stop    | `set(name, value or Observable)`, `clear(name)`              |
| Listen on the node | `on(type, listener, options?)`                               |
| Listen at the root | `onRoot(type, listener, options?)`, capture by default       |
| Where the node is  | `layoutBox()`, `flowBox()`, `scrollOffset()`, `onLayout(cb)` |
| The environment    | `environment(key, of?)`, `onEnvironment(cb, of?)`            |
| Focus              | `focus()`, `isFocused()`, `onFocusChange(cb)`                |
| Draw               | `decorate(shapes or null)`                                   |
| Animate a cell     | `animate(cell, to, options)`, `spring(...)`, `stopAnimation` |
| Shared elements    | `shared`                                                     |
| Own a teardown     | `own(teardown)`, released in reverse order on detach         |
| Ask for a frame    | `requestFrame()`                                             |

A modifier cannot reach a renderer or a canvas context: drawing goes through decoration shapes, painted in the node's own pass under its transform and its ancestors' clips. It cannot add or remove children either. A behaviour that needs children is a component.

`onRoot` is for the event that never reaches the node, such as a press somewhere else, which is how `clickOutside()` works. Every attached instance is one more listener on every event in the application, so listen on the node when you can.

The element's own `on*` handler is registered before any modifier's, so at the target it runs first, and its `stopImmediatePropagation()` stops the modifiers. A modifier attaches after the element's props are written and before its children, and detaches before the node is removed, so a teardown still sees an intact node.

## The modifiers Gesso ships

| Modifier                                      | Package            | What it does                                                     | More                                                                               |
| --------------------------------------------- | ------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `interactive()`, `hoverable()`, `pressable()` | `gesso-core`       | Hover and press state, and the writes that follow                | This page                                                                          |
| `focusRing(options?)`, `autoFocus(options?)`  | `gesso-core`       | A ring while focused; focus on first layout, once                | [Focus and traps](/interaction/focus-and-traps)                                    |
| `borders(options)`                            | `gesso-core`       | A width, colour and style per edge, as paint, no extra nodes     | Below                                                                              |
| `decorated(shapes)`                           | `gesso-core`       | Draws shapes on the node while attached                          | [Writing a modifier](/interaction/writing-a-modifier)                              |
| `ripple(options?)`                            | `gesso-core`       | A ripple from the click point, cut to the node                   | Below                                                                              |
| `clickOutside(options)`                       | `gesso-core`       | Calls back when a press lands outside the node                   | This page                                                                          |
| `measure(subject)`, `measureFlow(subject)`    | `gesso-core`       | Reports the node's visible box, or its place in the layout       | Below                                                                              |
| `draggable(options)`                          | `gesso-core`       | Moves the node with the pointer, as a transform                  | [Touch and gestures](/interaction/touch-and-gestures)                              |
| `pinchable(options?)`                         | `gesso-core`       | Zooms and pans with two fingers, the point under them held still | [Touch and gestures](/interaction/touch-and-gestures#two-fingers-pinch-and-rotate) |
| `swipeToDismiss(options)`                     | `gesso-core`       | Swipes a row away                                                | [Touch and gestures](/interaction/touch-and-gestures#swipe-to-dismiss)             |
| `dragSource`, `dropTarget`, `reorderable`     | `gesso-core`       | Drag and drop, and reordering a list                             | [Drag and drop](/interaction/drag-and-drop)                                        |
| `dragOut(options)`                            | `gesso-core`       | Lets the element be dragged into another application or a folder | [Drag and drop](/interaction/drag-and-drop#out-of-the-application)                 |
| `shortcut`, `shortcuts`, `contextMenu`        | `gesso-core`       | Keys and a context menu scoped to the node                       | [Shortcuts](/interaction/shortcuts)                                                |
| `scrollPosition(args)`                        | `gesso-core`       | Reports a scroll container's offset, and when it settles         | [Overflow and scrolling](/layout/overflow-and-scrolling)                           |
| `breakpoint(args)`, `sizeContainer(args)`     | `gesso-core`       | Layout that follows the space a node has                         | [Responsive layout](/layout/responsive)                                            |
| `insetPadding`, `insetMargin`, `insetOffset`  | `gesso-core`       | Keeps content clear of notches and system bars                   | [Insets](/layout/insets)                                                           |
| `animateLayout(options?)`                     | `gesso-core`       | Animates a node from where it was to where layout puts it        | [Motion](/appearance/motion)                                                       |
| `motion(args)`, `sharedElement(args)`         | `gesso-core`       | Entrances and exits; an element that continues across a change   | [Shared elements](/appearance/shared-elements)                                     |
| `imageSource`, `iconSource`, `videoSource`    | `gesso-core`       | Resolve media for a node that paints it                          | [Images](/media/images-and-the-resolver)                                           |
| `tooltip(ctx, options)`                       | `gesso-components` | A tooltip with no wrapper node                                   | [Tooltip](/components/tooltip)                                                     |

**`borders()`** gives a node edges that `borderWidth` cannot: `borderWidth` is one number and `borderColor` one colour. Each edge takes a width, or a `{ width, color, style }` with `style` of `solid`, `dashed` or `dotted`. The edges lie inside the box, so they move nothing, and their corners are square: a rounded box wants the single `borderWidth`.

```ts
borders({ bottom: 2, right: 1, color: 'border' });
borders({ bottom: { width: 1, color: 'border', style: 'dashed' } });
```

**`ripple()`** grows a circle from the click point and fades it over 750 ms, painted over the background and under the children, cut to the node's box and corners. `over: true` paints it over the children. A disabled node draws none.

**`clickOutside()` takes an `except`.** Without it, pressing the button that opened a popover closes the popover and opens it again in one press, because the opener is outside it.

**`measure()`** reports the box where the node is seen, after any scrolling above it, which is the one to compare a pointer with. **`measureFlow()`** reports where the node sits in its content, which a scroll does not move: scroll by that one. Both are the `ResizeObserver` a canvas does not have.

## When one goes wrong

`attach`, `update` and `detach` are each guarded. A modifier that throws is reported to the console and dropped, with its overrides taken off the node. The modifiers beside it are not affected, and the tree goes on rendering. A write to an unknown property name is the one error rethrown, because it is a typo.

The [inspector](/tooling/inspecting-a-node) names the kinds on a node and which one set a value.

## Limits

- **Errors do not reach the error overlay.** Watch the console.
- **The element's handler runs first by contract, not by test.** The dispatcher's order has a spec, but no spec checks that the element's own handler is always registered first.

## Next

[Writing a modifier](/interaction/writing-a-modifier) builds a kind of your own with `defineModifier`, through the host above.
