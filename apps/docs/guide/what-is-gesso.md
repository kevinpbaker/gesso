---
description: What Gesso is, a declarative UI toolkit for web applications, the three things that follow from drawing to a canvas in a worker, and when to use something else.
---

# What Gesso is

Gesso is a declarative UI toolkit for building applications on the web,
in the spirit of SwiftUI and Jetpack Compose. You describe a screen as
components; the engine lays it out, sets its text and paints it, fast
enough to stay smooth however hard the application is working.

Gesso draws an application's interface into a canvas. Everything above
that canvas (components, layout, paint, input, text, accessibility)
runs in a worker. The page keeps one `<canvas>` element and forwards
events to it. There is no DOM below that element, no stylesheet, and no
virtual DOM.

An application is a tree of components. Each component function runs
once and returns nodes that stay; values that change are Observables
bound into those nodes. The engine lays the nodes out with a CSS-shaped
model of flex, grid, typed lengths and real text wrapping, then paints
them through Canvas2D or WebGPU.

## What it is for

**Applications that compute as hard as they draw.** A web page runs
everything on one thread: your parsing, your diffing, your simulation,
the browser's layout and its paint all take turns on it. None of them is
slow by itself. They simply cannot happen at once, so whichever one is
running is the reason the others are late, and what a person sees is
lag. The pointer sticks, a list stutters mid-scroll, a keystroke lands a
beat after it was typed.

The usual answers are to make the heavy work smaller, or to slice it
into pieces short enough to fit between frames. Both work, both change
the shape of your code, and neither survives the work getting genuinely
large.

Gesso moves the interface instead. Layout, paint, input and text run in
a render worker; your application logic runs in a worker of its own;
the main thread is left holding a canvas and an event listener. Heavy
work and drawing are on different threads, so they stop taking turns.

That is the trade to weigh. If a screen is mostly static content with
occasional interaction, the single thread was never the problem and the
DOM is the better tool. If it is an editor, a simulation, a console over
a live feed, or anything where work and frames compete, the thread
boundary is the entire point.

## If you know SwiftUI or Compose

Most of what you know carries over. The names are these:

| SwiftUI               | Compose          | Gesso                                                              |
| --------------------- | ---------------- | ------------------------------------------------------------------ |
| `HStack` / `VStack`   | `Row` / `Column` | `row` / `column`                                                   |
| `ZStack`              | `Box`            | `stack`                                                            |
| `@State`              | `mutableStateOf` | `internalState`                                                    |
| view modifiers        | `Modifier`       | typed props, and [modifiers](/interaction/modifiers) for behaviour |
| `Environment` colours | `MaterialTheme`  | theme tokens such as `primary`                                     |

One thing does not carry over: re-running. SwiftUI recomputes `body`
and Compose recomposes; a Gesso component function runs once, and a
state change writes one property on one node.
[Why Gesso](/guide/why-gesso#declarative-with-nothing-to-re-run) has the
side-by-side.

## Three things follow

**The main thread is free.** The shell creates the canvas, forwards
pointer and key events, and runs the display's refresh loop. Everything
else runs somewhere else. Whatever your application is busy with, a long
parse, a big sort, a step of a simulation, it is busy on a thread the
interface is not on, so the interface keeps drawing.

So an interface that locks up because the program is working can no
longer happen to you. There is no long task to break into slices, no
yielding to the event loop between chunks, and no choosing between doing
the work and staying responsive.

**There is one identity system.** A component instance owns its nodes,
so component identity is node identity. There is no second reconciler
deciding which output belongs to which component, and therefore no
diff, no key heuristics, and no reason for a peer to re-render because
its sibling changed.

**A change costs what it changes.** A value written into a bound
property marks that property on that node. What follows is proportional
to the change rather than to the tree: a text change deep in a tree of
10,502 nodes re-measures fewer than 20 of them, and CI fails the build
if it measures more.

## Built for agents

Two of those properties make a Gesso application unusually easy for an
AI agent to use. Its state and its actions are already declared in one
place, as [channels](/structure/channels-and-the-barrier) of plain data
and typed commands, and its screen is already described as a semantics
tree for assistive technology. So every Gesso app is an MCP server with
nothing more written: an agent reads the channels, sends their commands,
and operates the screen as a screen reader would, in development, in the
browser through WebMCP, or from a server. [Built for AI
agents](/guide/built-for-agents) has how, and how the same design makes
a Gesso app easy for a coding agent to write.

## What you give up

Everything the DOM gives for free, a canvas has to earn. Gesso has
earned most of it, and you should know which:

| The browser gives HTML                          | On a canvas                                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------- |
| Text selection                                  | Built in: a selection spans text nodes and reaches the clipboard                  |
| Ctrl/Cmd+F                                      | The application's own find, over the node tree                                    |
| IME, composition, clipboard                     | A hidden textarea on the main thread, with the buffer in the worker               |
| Screen readers and OS accessibility             | An off-screen DOM mirrored from a semantics tree, which the platform reads        |
| Search-engine indexing, "view source", `Ctrl+P` | **Not solved, and not the goal.** A canvas has no document for a crawler to read. |

That last row is the honest boundary, and it is why this documentation
site is HTML with Gesso embedded in it rather than a Gesso application.

## When to use something else

- **A document.** Articles, marketing pages, anything whose value is
  being indexed and linked. The DOM is the right tool and it is not
  close.
- **A screen that is mostly forms.** Native inputs bring autofill,
  password managers, mobile keyboards and years of accessibility work.
  A few fields can be native inside a Gesso application, as
  [DOM islands](/guide/dom-islands): a sign-in, a card field. A screen
  of them is better served by the DOM.
- **A page that must work without JavaScript**, or that a browser
  extension has to be able to read.

Gesso is for the other kind of screen: an application whose interface is
its own. An editor, a console, a dashboard, a tool with a lot of state
and a lot of frames.

## Before you build on it

Gesso is young. This is what that means where it would touch you.

- **Chrome has the most evidence.** Nearly every browser check runs
  there. Firefox and Safari have one of their own,
  `pnpm check:browsers`: every playground route mounts and paints, the
  browser's accessibility engine names the controls, and real clicks and
  keys arrive. Both are run by hand rather than on every push, so they
  can fall behind. Neither is compared with Chrome pixel by
  pixel, and no script runs on a real phone.
- **WebGPU draws where the browser offers it**, and Canvas2D draws
  everywhere else, so nothing depends on having a GPU path.
  [Canvas2D and WebGPU](/rendering/canvas2d-and-webgpu) has how the
  choice is made.
- **No screen reader has been sat in front of it.** What your components
  emit does reach the platform's accessibility layer as real elements
  with roles, states and actions, and `apps/playground/accessibility/`
  holds reports, for three example routes, of what it will find there.
  Whether VoiceOver or NVDA announces a screen _well_ is a question only
  a person with one can answer, and nobody has.
- **Desktop runs on macOS and Linux, not yet on Windows.** Gesso
  applications have run in WKWebView on an Apple-silicon Mac and in
  WebKitGTK on Linux. WebView2 has not run this code. Each webview has
  its own IME, fonts and idea of device pixel ratio, and no desktop
  webview is checked in CI. [Gesso on
  Electrobun](/structure/gesso-on-electrobun) lists what has been seen
  working in each.

## Next

[Installation](/guide/installation) is a project in about five minutes,
and [your first component](/guide/counter) is the ten after that.
