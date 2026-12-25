---
description: Mount a component with no browser, query it the way an assistive technology does, and read back why a box came out the size it did.
---

# Testing

`gesso-testing` mounts the real runtime over a recording canvas and
gives you queries, events and layout answers. A Gesso tree is not the
DOM, so there is no jsdom, no canvas double to write and no browser to
start: specs run in vitest's default node environment.

This is the order line that every spec on this page tests. Try it, then
read the spec that proves what it does:

<LiveExample id="testing" height="200" />

<<< @/src/examples/TestingExample.tsx#row

## Mounting

Four imports and one call. Everything below is quoted from
`TestingExample.spec.ts`, which runs in this repository's suite.

<<< @/src/examples/TestingExample.spec.ts#imports

<<< @/src/examples/TestingExample.spec.ts#mount

`renderTest` takes the runtime's options, plus `autoFrame`,
`allowFrameErrors` and an `onCreate` hook. It decides four things
itself, because getting any of them wrong makes a test pass for the
wrong reason:

- **The clock is manual.** Frames happen when the spec says so, so an
  assertion never races a scheduler.
- **Text is measured by `CharacterCountTextMeasurer`.** Every glyph is
  0.6 em wide and a line is 1.2 em, so a 14 px label is 16.8 px tall on
  every machine. Pass `textMeasurer` for other metrics.
- **A first frame has already run** when the call returns, so the tree
  is built and laid out before the first query. Pass `autoFrame: false`
  to hold the result before it.
- **A frame that throws fails the test.** An application drops such a
  frame and keeps drawing, but a test that did the same would pass on a
  frame that never ran. Pass `allowFrameErrors: true` for a test about
  that recovery.

`gesso-testing` imports no test runner, so `renderTest` works under
vitest, `node:test` or a plain script. The matchers extend a global
`expect`, so they have their own entry, `gesso-testing/matchers`.

## Frames are yours

Nothing repaints on its own. `ui.frame()` runs the pending frame and
moves the clock 16 ms; `ui.frame(200)` sets the time instead. The
pattern is always the same: send an event, run a frame, assert.

For anything that arrives later, such as a channel patch or a resolved
image, `await ui.settle()`. It runs a macrotask and a frame in a loop
until nothing is pending, and throws if the tree keeps asking for more.
The `findBy…` queries are the same loop with a query in it. Both count
frames, not milliseconds, because the clock is manual.

## Queries read the semantics tree

`getByRole` and `getByLabel` read `runtime.semanticsTree()`, the same
records the accessibility mirror writes for a screen reader. So a
component that is hard to find in a spec is hard to find with an
assistive technology too.

<<< @/src/examples/TestingExample.spec.ts#roles

`getByText` reads the text a node draws, which can differ. The `<text>`
inside a button is the button's accessible name and has no record of its
own, so `getByLabel('Save')` finds the button and `getByText('Save')`
finds the node that draws.

| Query                    | Finds                                                      |
| ------------------------ | ---------------------------------------------------------- |
| `getByRole(role, opts)`  | By role, with `name`, `states` and `disabled` to narrow it |
| `getByLabel(name)`       | By accessible name, whatever the role                      |
| `getByText(text)`        | By the text a node actually draws                          |
| `allNodes()`, `textOf()` | The escape hatch: every node, or every string, in order    |

| Variant     | No match            | One match | Many matches |
| ----------- | ------------------- | --------- | ------------ |
| `getBy…`    | throws              | the node  | throws       |
| `queryBy…`  | `null`              | the node  | throws       |
| `getAllBy…` | throws              | `[node]`  | every match  |
| `findBy…`   | frames, then throws | the node  | throws       |

`getBy…` throws on two matches on purpose: a query that returned the
first of several would one day assert about the wrong node. A string
matches exactly, after runs of whitespace collapse. A regular expression
is tested against the same string.

## Pointer and keyboard

`fireEvent` belongs to the render, because two runtimes can be mounted
in one file. Every event goes through the controllers a real pointer and
keyboard use, so a spec cannot pass while the component is unreachable.

<<< @/src/examples/TestingExample.spec.ts#click

`click(node)` dispatches to a node without a hit test. Use
`pointerDown`, `pointerMove` and `pointerUp` when the coordinate path is
what you are testing. Keys go to whatever has focus, so a keyboard test
focuses first:

<<< @/src/examples/TestingExample.spec.ts#keyboard

| Call                                           | What it sends                                 |
| ---------------------------------------------- | --------------------------------------------- |
| `click(node)`, `pressDown`, `pressUp`          | A click, or a press without the release       |
| `pan(node, x, y)`                              | A press and move: grabbing a thumb or divider |
| `pointerDown/Move/Up(x, y)`, `wheel(…)`        | The coordinate path, through the hit tester   |
| `press(key)`, `keyDown`, `keyUp`               | A key at whatever has focus                   |
| `focus(node)`, `blur()`, `tab()`, `shiftTab()` | Focus, and the tab order                      |
| `type(text)`, `paste(text)`                    | An insertion into the focused editable        |
| `beforeInput(type, data)`, `composition*`      | An edit or a composition, as the proxy sends  |
| `copy()`, `cut()`                              | What a copy or a cut would take               |

Each takes modifiers where a real event carries them:
`ui.fireEvent.press('a', { meta: true })`.

A disabled node and its subtree take no pointer event and no key. Assert
it instead of assuming it:

<<< @/src/examples/TestingExample.spec.ts#disabled

## Layout, and why a number is wrong

`ui.getLayout(node)` gives a node's border box. `toHaveBox` asserts only
the fields you name, so a test does not break because a sibling grew by
a pixel:

<<< @/src/examples/TestingExample.spec.ts#layout

The matchers exist for what they print. Change that `36` to `24` and the
failure carries the layout engine's own explanation of the box:

```text
Expected 'root:0:0:0:2' to have width 24, but its box is
{"x":328.8,"y":18,"width":36,"height":20}.

Why:
text 'root:0:0:0:2' · 36 × 20 at (328.8, 18)
width  36      width: 36 (explicit) → 36; flex item of row 'root:0:0:0':
               kept its base 36 (flexGrow 0, so free space goes to others)
height 20      text needs 20 → 20
constraints from row 'root:0:0:0': width [0, ∞) · height [0, ∞)
after own size props: width 36 (tight) · height [0, ∞)
padding 0 · margin 0 · content box 36 × 20
relayout: not a boundary · content matters to the parent · a change here
          is laid out from column 'root:0:0' (2 levels up)
state: measured · placed · position static
```

Long lines are wrapped here; the explanation prints one line per fact.
It is the answer the [node inspector](/tooling/inspecting-a-node) gives
on a canvas. `ui.explainText(node)` prints it without a failing
assertion, and `ui.explain(node)` returns it as data.

| Matcher                    | Asserts                                     |
| -------------------------- | ------------------------------------------- |
| `toHaveBox(partial)`       | The border box, on the fields given         |
| `toHaveText(string)`       | The text the node itself draws              |
| `toHaveSemantics(partial)` | Role, name, states, disabled, value         |
| `toHaveFocus()`            | The focus manager currently holds this node |

## When a query misses

A failed query prints every semantics record as role and name, then the
node tree. `ui.debug()` prints the node tree on demand. Ask this order
line for a `switch`:

```text
Nothing matches role "switch".

The semantics tree has:
  (no role) · "Speckled mug"
  button · "One fewer mug"
  (no role) · "1"
  button · "One more mug"
  checkbox · "Gift wrap this order"
  (no role) · "1 × Speckled mug · $32.00"

The node tree is:
box#root:0 [0,0 420×220]
  column#root:0:0 [0,0 420×220]
    row#root:0:0:0 [16,16 388×24]
      text#root:0:0:0:0 name="Speckled mug" [16,18 265.6×20]
      fragment#root:0:0:0:component:1 [0,0 0×0]
        button#root:0:0:0:component:1:0 role=button name="One fewer mug" [289.6,16 31.2×24]
          fragment#root:0:0:0:component:1:0:fragment:0 [0,0 0×0]
            text#root:0:0:0:component:1:0:fragment:0:0 text="−" [301.6,20 7.2×16]
      text#root:0:0:0:2 name="1" [328.8,18 36×20]
      fragment#root:0:0:0:component:3 [0,0 0×0]
        button#root:0:0:0:component:3:0 role=button name="One more mug" [372.8,16 31.2×24]
          fragment#root:0:0:0:component:3:0:fragment:0 [0,0 0×0]
            text#root:0:0:0:component:3:0:fragment:0:0 text="+" [384.8,20 7.2×16]
    fragment#root:0:0:component:1 [0,0 0×0]
      column#root:0:0:component:1:0 [16,52 388×28]
        row#root:0:0:component:1:0:0 role=checkbox name="Gift wrap this order" [16,52 388×28]
          box#root:0:0:component:1:0:0:0 [20,57 18×18]
            text#root:0:0:component:1:0:0:0:0 [29,58.2 0×15.6]
          text#root:0:0:component:1:0:0:1 text="Gift wrap this order" [46,56 168×20]
        fragment#root:0:0:component:1:0:fragment:1 [0,0 0×0]
    text#root:0:0:2 name="1 × Speckled mug · $32.00" [16,92 388×16]
  fragment#root:0:component:1 [0,0 0×0]
    box#root:0:component:1:0 [0,0 420×220]
      fragment#root:0:component:1:0:fragment:0 [0,0 0×0]
```

Every node is printed, also those with no semantics record, because a
node that exists only for layout is what you need to see is missing from
the tree an assistive technology reads. The answer to "why did
`getByRole('switch')` find nothing" is on the line that shows a
`checkbox`. The last three lines are the overlay layer, which every
runtime has whether or not anything has opened.

`ui.getSemantics(node)` returns one record, and throws with the tree when
the node has none. That throw is usually the finding: nothing gives the
node a role or a label.

## What else is on a render

| Member                                | What it is                                        |
| ------------------------------------- | ------------------------------------------------- |
| `runtime`                             | The runtime itself, for anything not wrapped here |
| `frames`                              | The metrics for every frame that has run          |
| `draws`, `clearDraws()`               | The recorded canvas calls since the last clear    |
| `semanticsTree()`, `querySemantics()` | The whole mirror, and one record or `null`        |
| `unmount()`                           | Stops the runtime and releases what it holds      |

## The wiring behind a channel

The classes behind an application worker are plain code with their own
specs. `serveForTest` covers the lines between them and the barrier: it
takes what `serveChannels` takes, serves it over a real patch stream
with no worker, and gives back the replicas a screen would bind to.

```ts
import { serveForTest } from 'gesso-testing';

const served = serveForTest(shopChannels(new OrderBook(offlinePayments())));
const orders = served.get(Orders);

orders.send.markPacked('#4821');
await served.settle(() => orders.view.packed.value.includes('#4821'));

expect(served.errors).toEqual([]);
served.dispose();
```

`settle` waits for a condition, or for the ports to drain when given
none. A command you `request` needs no `settle`: await it, or expect it
to reject. `errors` collects what a channel reported, such as a command
nobody declared or a view key that is not plain data. Keep the worker
file to a call of the function that returns the channels, and import
that function in the spec.

## Where this stops

`renderTest` gives you the runtime and stops at the browser.

- **Nothing is painted.** `ui.draws` lists the Canvas2D calls a frame
  made, but no pixels exist. This repository compares pixels separately,
  with `pnpm screenshots` in headless Chrome.
- **The renderer is Canvas2D.** WebGPU parity is its own gate,
  `pnpm parity:webgpu`.
- **The metrics are not a font's.** Assert relationships (this got
  taller, the row did not move), not pixel counts that hold only under
  this measurer.
- **No real IME.** `type()`, `paste()` and the `composition*` calls
  deliver what the editing proxy would. See [text editing and
  IME](/interaction/text-editing-and-ime).
- **No screen reader.** The semantics tree is what the mirror writes,
  not what VoiceOver or NVDA hears. `pnpm check:a11y` reads Chrome's own
  accessibility tree, one step closer.

A passing suite is evidence that the tree, the events and the layout are
right. It is not evidence that a screen renders. When you change
something visual, open it, and use [devtools](/tooling/devtools) to see
the same answers on a running canvas.

## Next

[Flex in full](/layout/flex) starts the Layout group: every flex prop,
and how a row or column shares its space.
