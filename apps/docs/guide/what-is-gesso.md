---
description: What Gesso is, a declarative UI toolkit that draws a web application into one canvas from a worker, and how it differs from the DOM.
---

# What Gesso is

Gesso is a declarative UI toolkit for web applications, in the spirit of
SwiftUI and Jetpack Compose. You describe a screen as components, and
the engine lays it out, sets its text and paints it into one `<canvas>`,
from a worker, so the interface stays smooth while your application
works hard.

<LiveExample id="orders" height="300" />

That order list is a Gesso application running on this page. Sort it by
any column, and choose a row: the table, its text and its scrolling are
drawn by a render worker, and the page only forwards the events.

## How it works

Everything above the canvas runs in a worker: components, layout, paint,
input, text and accessibility. The page keeps one `<canvas>` element and
forwards events to it. There is no DOM below that element, no
stylesheet and no virtual DOM.

An application is a tree of components. Each component function runs
once and returns nodes that stay. A value that changes is a cell, bound
into those nodes. The engine lays the nodes out with a model shaped like
CSS (flex, grid, typed lengths and real text wrapping), then paints them
through Canvas2D or WebGPU.

Three things follow from that design:

- **The main thread is free.** Your application's work runs on a thread
  that the interface is not on, so a long parse or a big sort does not
  stop the pointer, the scroll or the keyboard.
- **There is one identity system.** A component owns its nodes, so there
  is no reconciler that diffs output and no peer that renders again
  because its sibling changed.
- **A change costs what it changes.** A value written into a bound
  property marks that property on that node, and the work that follows
  is in proportion to the change, not to the tree.

## If you know SwiftUI or Compose

Most of what you know carries over:

| SwiftUI               | Compose          | Gesso                                                              |
| --------------------- | ---------------- | ------------------------------------------------------------------ |
| `HStack` / `VStack`   | `Row` / `Column` | `row` / `column`                                                   |
| `ZStack`              | `Box`            | `box`                                                              |
| `@State`              | `mutableStateOf` | `internalState`                                                    |
| A derived value       | `derivedStateOf` | `computed`                                                         |
| view modifiers        | `Modifier`       | typed props, and [modifiers](/interaction/modifiers) for behaviour |
| `Environment` colours | `MaterialTheme`  | theme tokens such as `primary`                                     |

One thing does not carry over. SwiftUI computes `body` again and Compose
recomposes; a Gesso component function runs once, and a state change
writes one property on one node. [Components run
once](/guide/components-run-once) explains what that changes.

If you know React, [Gesso for React
developers](/guide/from-react) has the same kind of table, and builds a
small app with two screens.

## What a canvas does not give you

A canvas has no document for a search engine to index, no "view source",
and nothing for a browser extension to read. So Gesso is for an
application whose interface is its own, such as an editor, a console or
a dashboard. It is not for an article, a marketing page, or a screen
that is mostly forms. [Why Gesso](/guide/why-gesso) makes the full
case: what is measured, how Gesso compares, and when to use something
else.

## Next

[Installation](/guide/installation) sets up a project in about five
minutes.
