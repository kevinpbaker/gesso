---
description: 'Write a modifier of your own against gesso-core alone: define its kind, use the host, follow the three ordering rules, and configure it through an argument or a theme extension.'
---

# Writing a modifier

A modifier is a behaviour you attach to any element: it listens on the node, writes its properties, draws on it and runs timers, and the host undoes all of it when the modifier goes. This page writes one, `holdToConfirm()`, against the `gesso-core` entry point and nothing inside it. Read [modifiers](/interaction/modifiers) first for what a modifier is.

Press and hold a "Hold to remove" tile below. It fills from left to right, and the planter is removed only when the fill reaches the end. Let go early and nothing happens.

<LiveExample id="holdtoconfirm" height="200" />

<<< @/src/examples/HoldToConfirmExample.tsx#use

## A kind and a factory

A modifier has two parts. The **kind** is one object per behaviour and holds the lifecycle: `attach`, an optional `update` and an optional `detach`. The **value** is what an element carries in its `modifiers` list: the kind and the arguments for this one use. `defineModifier` takes the kind and returns the factory that makes values:

<<< @/src/examples/HoldToConfirmExample.tsx#kind

- `defineModifier` makes a new `symbol` for each kind, so two modules never share a kind by accident.
- The type parameter is the arguments type. `holdToConfirm({ onConfrim })` is a compile error, not a modifier that never fires.
- The kind is shared by every element that carries it, so it holds no state. Keep per-element state inside `attach`, or in a `WeakMap` keyed by the host, which is one object for the life of the attachment.

The arguments:

<<< @/src/examples/HoldToConfirmExample.tsx#args

## The host

`attach(host, args)` gets a `UiModifierHost`, and the host is all that a modifier may touch. These are the calls you reach for first. The full table is on [modifiers](/interaction/modifiers#what-a-modifier-may-touch).

| You want to                         | Call                                                         |
| ----------------------------------- | ------------------------------------------------------------ |
| React to input on the node          | `host.on(UiEventType.PointerDown, listener)`                 |
| Write a property, then give it back | `host.set('borderColor', fill)`, `host.clear('borderColor')` |
| Read the value in force             | `host.get<number>('opacity')`                                |
| Draw on the node                    | `host.decorate(shapes)`, `host.decorate(null)`               |
| Know where the node is drawn        | `host.layoutBox()`, `host.onLayout(callback)`                |
| Know the size it was laid out at    | `host.flowBox()`                                             |
| Read what the tree provides         | `host.environment(UiEnvironmentKeys.theme)`                  |
| Animate a value with the node       | `host.animate(cell, to, options)`                            |
| Release something of your own       | `host.own(teardown)`                                         |

`layoutBox()` is in canvas coordinates, with every scroll and transform above the node applied, like a pointer event's `x` and `y`. `flowBox()` is the laid-out size, which a zoom does not change, and it is the box a decoration is drawn in.

The host releases listeners, property writes, decorations and animations when the modifier detaches, so `detach` is only for something the host does not know about. `holdToConfirm` has none. There is no canvas context on the host, because both renderers paint from decoration shapes, and there is no way to add children, because a behaviour that needs children is a component.

## The hold itself

<<< @/src/examples/HoldToConfirmExample.tsx#hold

- **Events.** Four listeners on the node. `PointerLeave` is there because a pointer that leaves during a press never sends the up.
- **A property, given back.** `host.set('borderColor', fill)` during the hold and `host.clear` after it. The element's own border comes back, or the write of a modifier earlier in the list. In the example, the hover border returns.
- **A decoration.** A `fill` shape in the node's own coordinates, replaced on each frame and dropped with `decorate(null)`. It is painted before the children, so the label stays readable.
- **The theme, read at the press.** A theme that changes while the element is on screen is seen at the next press, so the modifier needs no `onEnvironment`.
- **An animation as the timer.** `host.animate` drives the progress from 0 to 1, and the host cancels it if the node goes while a finger is on it, which a `setTimeout` would not. The observable completes however the animation stops, so `finish` reads the cell to learn whether it arrived. `reducedMotion: 'keep'` is set because the movement is the information: a hold that jumped to done would be a click.

## Three rules about order

1. **The element's own handler runs first.** An element's `on*` props are registered before any modifier's listeners. A `stopImmediatePropagation()` in the element's handler stops every modifier behind it, and modifiers run in list order after that.
2. **Attach runs after the element's props and before its children.** A modifier sees the declared values and can override them before layout reads them. Detach runs before the node is removed, so a modifier never outlives its node.
3. **Later in the list wins a property.** When two modifiers write one property, the last one wins, and development warns once with both names. When the later one clears or detaches, the earlier write comes back, then the element's own value.

Arguments are compared by value across renders. Equal arguments leave the modifier alone. Different arguments call `update`, or detach and attach again when the kind has no `update`. A callback written in a render is a new argument each time, so a kind with state worth keeping, such as a hold in progress, has an `update`, as `holdToConfirm` does.

## Configuration without a new property

There is no `registerProperty()`. The property registry is closed, so an unknown prop name is an error at the element, and a modifier that writes an unknown name fails for the same reason. A modifier is configured in one of two ways:

- **An argument**, for a value that belongs to one element: `holdToConfirm({ duration: 300, onConfirm })`.
- **A theme extension**, for a value that belongs to a part of the app or all of it. It is a named group of tokens with defaults, added to a theme with `withThemeExtension` and read with `themeExtension`. It travels with the theme every node already inherits.

<<< @/src/examples/HoldToConfirmExample.tsx#tokens

Provide it with a `theme` prop on any element:

```tsx
const QUICK = withThemeExtension(darkTheme, holdToConfirmTokens, { duration: 250, fill: 'controlAccent' });

<column theme={QUICK}>...</column>;
```

Everything inside that column holds for 250 ms and fills with the accent. An extension belongs to one theme, so extend both your light and your dark theme. [Themes and the environment](/appearance/themes-and-the-environment) introduces theme extensions.

## Keep it outside

A modifier package depends on `gesso-core` as a peer and imports only its entry point. Test it through a real runtime with `gesso-testing`, as the example's spec does: press through the hit tester and drive the clock with `ui.frame(time)`. A spec that calls `attach` with a fake host proves only that the file compiles.

## Limits

- **A component takes `rootModifiers`, not `modifiers`.** A component's node has no box, so `modifiers` on a component tag is an error. The controls in `gesso-components` put `rootModifiers` on the element they render.
- **A modifier's errors reach the console, not the error overlay.** `attach`, `update` and `detach` are guarded, and a failure is reported as a binding error.
- **A pointer gesture is not a keyboard path.** `holdToConfirm` listens to the pointer only. Give the same action a key or a confirmation dialog too.

## Next

[Modifiers](/interaction/modifiers) has the full host table and every modifier that ships with Gesso.
