---
'gesso-core': minor
'gesso-framework': minor
'gesso-components': minor
---

`swipeToDismiss` lets a person swipe an element away, and `Drawer` and `Toast` take it as a prop.

- `swipeToDismiss({ direction, onDismiss })` is built on `draggable`. Past `distance` (half the element's size) or flicked faster than `velocity` (500 px/s), the element leaves by its edge on the clock where it is drawn and `onDismiss` is told; returning `false` keeps it, and it springs back. Short of both, a `spring` brings it back from the release velocity. `fade` fades it as it goes; `onSwipe` hears the distance. It moves the element through a motion layer of its own, so it composes with `motion`.
- `Drawer`'s `swipeToDismiss` closes it with a swipe towards its edge, the dim following, as Escape would. `Toast`'s flicks it away towards the side it is pinned to, fading. Both are off by default and only while `dismissible`.
- The inspection report gives a `swipeToDismiss` modifier as `{ kind: 'swipeToDismiss', direction, distance?, velocity?, fade? }` and its timing.
