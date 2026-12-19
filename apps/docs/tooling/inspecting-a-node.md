---
description: Read the inspector's report on a node to find what it is, which component rendered it, who set each value, what it inherits, and what it covers at the pointer.
---

# Inspecting a node

The node inspector reports on the node under the pointer: which
component rendered it, what it listens for, what it covers, where each
of its values came from, and why it has its size. Turn it on with
`app.setInspector(true)` and hover the canvas. The report is plain
data, so a test can ask for the same report with
`runtime.inspectNode(node)`.

This card has a dead button. Someone made the whole card open the
product by laying a box over it, and that box comes after the button in
the tree:

<<< @/src/examples/DeadClickExample.tsx#card

Point at **Add to cart** with the inspector on, and the report is on
the box, not the button. `formatNodeReport` prints the same report as
text, the way a failing test would:

```text
box 'root:0:0:4'
written at src/examples/DeadClickExample.tsx:28:7
listens: click
beneath, at the pointer:
  text root:0:0:2:component:0:0:fragment:0:0 (Button)
  button root:0:0:2:component:0:0 (Button), listens: click, focus, blur, pointerenter, pointerleave, pointerdown, pointerup, pointercancel
  row root:0:0:2
  column root:0:0
props:
  bottom = 0
  cursor = pointer
  left = 0
  position = absolute
  right = 0
  top = 0
box 'root:0:0:4' · 340 × 200 at (0, 0)
width  340     both left and right are set, so the containing block decides the width: 340
height 200     both top and bottom are set, so the containing block decides the height: 200
…
```

The spec beside the example asserts what that report says:

<<< @/src/examples/DeadClickExample.spec.ts#report

## What lies beneath

The report is about the node a press at the pointer would reach. The
`beneath` lines list what that node covers at the same point, topmost
first, each with the component that rendered it and what it listens
for. That is the whole diagnosis of a dead click: the box took the
press, and the button beneath it, which listens for `click`, never saw
it.

Inside one `zIndex`, a positioned child paints over its in-flow
siblings and takes the pointer first, wherever it sits in the tree. So
moving the box earlier changes nothing. Fix the card by giving the
`<row>` that holds the button a higher `zIndex` than the box, or by not
stretching the box over the button.

## Where each value came from

A value a modifier wrote and a value the element declared look the
same on the node, and the first is the one that surprises people. The
`props` list says which is which:

| A prop line ends with             | It means                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| nothing                           | The element declared it                                                                        |
| `(set by hoverable (declared …))` | A modifier wrote over the declared value. Several modifiers are joined by "then"               |
| `(bound to Card.title)`           | A stream or cell drives it. A labelled cell gives its label, any other stream `observable #12` |

A bound prop has one more line under it: how many times the stream has
emitted, how long ago, and whether it is still connected. A stream that
stopped and one that never emitted look the same on screen, and not in
the report.

The layout explanation at the end of the report is the same text
`runtime.explain(node)` gives (see
[asking the engine why](/layout/explain)). When a modifier changed a
size, the explanation names it as the axis's last reason, so a width
of 240 also tells you the element asked for 200.

## What the node inherits

The `environment` list is everything in force at the node, walked up
the tree: the theme, the text style, the colour its text inherits.
An entry the node itself provides is marked `provided here`. A node
that provides nothing shares its parent's environment, which is why the
mark exists.

## Which component rendered it

`rendered by` comes from the runtime's own record of which component
owns which node, not from the node's id, so it is exact. A component is
named by its `@Define` tag when it has one, else by its class or
function name, and the chain reads from the nearest component out:
`TextInput inside SignInForm`. In a development build, `written at` and
`used at` give the file, line and column.

## The report crosses a thread

In the worker configuration the shell cannot reach the tree: a node is
a live object, a binding is a subscription, and neither survives
`postMessage`. So the render worker builds the report and only plain
data crosses. The shell hears it through `onInspect`:

```ts
createApp({ onInspect: report => inspector.set(report) });
```

`inspector` is the panel `mountNodeInspector(host)` returns; see
[devtools](/tooling/devtools) for the setup. A structured clone of the
report equals the report, and the spec checks that, because a
structured clone is what `postMessage` makes.

## Limits

- **It reports what is under the pointer.** To pick a node by clicking
  it, walk the tree, or edit a value, use
  [the devtools panel](/tooling/the-devtools-panel).
- **It turns on the measure trace.** `setInspector(true)` makes the
  layout engine record what each pass measured, so turn it off when you
  are done.

## Next

[Frames and phases](/tooling/frames-and-phases): where the time in each
frame goes.
