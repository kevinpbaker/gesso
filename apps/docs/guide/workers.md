---
description: Know what runs in the render worker, what the main thread still does for it, and which habits stop working once a component cannot see the page.
---

# Workers

A Gesso application runs its components, layout and paint in a render
worker, so a long task on the page's main thread cannot make a frame
late. [Installation](/guide/installation) sets up the two files. This
page is about what follows: where your code ends up, what the main
thread still does for it, and what changes once a component cannot see
the page.

## What runs where

| Thread                 | Owns                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shell** (main)       | The `<canvas>` element, input forwarding, the hidden textarea an IME types into, the off-screen DOM a screen reader reads, resize and device pixel ratio, the display's refresh, the url |
| **Render worker**      | Components, cells, the retained node graph, layout, hit-testing, focus, gestures, text measurement, paint, and the runtime services                                                      |
| **Application worker** | Your api, persistence, domain model and view models, published as channels                                                                                                               |

Everything you write as a component runs in the render worker. The
shell forwards raw coordinates and does not know what they hit:
hit-testing, focus and gestures happen in the worker, on the tree that
is there.

The application worker is optional. The shell spawns it, opens one
`MessageChannel` between it and the render worker, and holds neither
end, so data on its way to the screen never crosses the main thread.
[State and services](/guide/state-and-services) covers the channels
that run over it.

## What the split buys

The same component, twice. On the left it runs in a render worker. On
the right it is mounted with `mountSync`, on this page's main thread.
Block the main thread and watch which one keeps its frame:

<ThreadDemo />

Each canvas times itself and draws its own worst frame gap, because a
reading that had to cross to a blocked main thread could not be trusted.

Three measurements behind that, all taken in Chrome:

- **The main thread blocked for 2000 ms.** The worker's worst frame gap
  was 101 ms. The same application on one thread went to 2098 ms, which
  is the block itself.
- **The shell busy for 5000 ms, with a click during it.** The worker
  reported the click 2818 ms late, and its worst frame gap stayed at
  105 ms against a 106 ms baseline.
- **A 1500 ms burn in a data worker.** The render thread's worst frame
  gap stayed at 106 ms.

Read those as differences, not frame times. Frames are drawn on demand,
so an idle screen leaves gaps of its own, and 106 ms is a screen with
nothing to redraw. The claim is that the number does not move when
another thread is buried. The second measurement shows the cost: a
blocked shell delays input. It stops being a rendering problem and
becomes a routing delay, which is why heavy work belongs in a worker of
its own.

## What the shell still owns

Everything on this canvas runs in a render worker, and two of the things
it does need the main thread:

<LiveExample id="workers" height="340" />

<<< @/src/examples/WorkersExample.tsx#shell

Type in the reply, then press Copy reply. The keys arrive through a
hidden textarea on the main thread, so an IME and dead keys work. The
copy is a request: `copyText` posts it to the shell, which writes the
clipboard and answers whether it could. Every reach for the outside
world takes that shape.

The shell does this, and nothing else:

| The shell does                                    | Because                                                                                                  |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Creates the canvas and transfers it               | An `OffscreenCanvas` has to come from an element, and only the page has elements                         |
| Forwards pointer, wheel and key events            | The listeners are on a DOM element; every event is stamped with the browser's own `timeStamp`            |
| Holds a hidden textarea                           | Composition, dead keys and a soft keyboard are a DOM input's, and the caret is in the worker             |
| Mirrors the semantics tree into off-screen DOM    | The platform's accessibility layer reads elements, and a canvas is one element                           |
| Observes the host's size and the pixel ratio      | `ResizeObserver` and `devicePixelRatio` are the window's                                                 |
| Forwards display refreshes, where it must         | A dedicated worker has its own frame callback and uses it; this is the fallback for where it does not    |
| Watches `prefers-color-scheme` and reduced motion | A media query needs a window; each is reported once at start and again on every change                   |
| Watches whether the window is in use              | Focus and visibility are the window's; `ShellService.windowActive` is true while it is shown and focused |
| Sets the cursor and `touch-action` on the canvas  | The worker decides what the pointer is over; only the DOM can show it                                    |
| Writes the clipboard and opens urls               | `ShellService` requests them, and the request is answered on the thread that can perform it              |
| Reports the url and performs history moves        | The address bar is the window's; the routes never leave the worker                                       |

The shell cancels two browser defaults without asking, because the
worker's answer would come too late: Tab, which would move focus out of
the canvas, and Ctrl/Cmd+A, which would select the page. The wheel is
decided from what the worker last reported about the scroll chain under
the pointer, which can swallow one notch at a container's edge.

## What changes for you

**There is no DOM.** No `document`, no `window`, no `localStorage`, and
no library that reaches for one. A component that needs something from
the page asks the shell, as the copy button does. Check this before you
pick a dependency.

**Only plain data crosses a thread.** Elements, components, observables
and nodes stay in the render worker. What crosses to the application
worker, and why a `Date` or a class instance must not, is in
[Channels and the barrier](/structure/channels-and-the-barrier#only-plain-data-crosses).

**State goes where its lifetime is.** A hover highlight must never make
a round trip to another thread. [State and
services](/guide/state-and-services) says where each kind of value
lives.

**Fonts are declared, not linked.** No stylesheet reaches the worker, so
a family is declared to the app with `useFonts`. See
[Fonts](/appearance/fonts).

## Naming the worker yourself

`gesso-vite-plugin` writes the worker's construction for you. To write
it by hand, or to add an application worker, pass the constructors to
`createApp`:

```ts
// main.ts
createApp({
  renderWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  appLogicWorker: () => new Worker(new URL('./logic.worker.ts', import.meta.url), { type: 'module' }),
  onError: error => console.error(error)
}).mount('#app');
```

Write each `new Worker(new URL(...))` out in full: a bundler emits a
chunk only for a worker it can see constructed. Pass `onError` first,
because an error thrown in a worker is invisible to the page without
it. The worker reports what a message handler, a frame, the renderer
or a channel threw, with a `source` that says which.

Everything else is registered inside the worker, on what `renderRoot`
returns: `useChannel`, `useService`, `useRoutes` and `useFonts`. Routes
hold component classes, which is why they could never be given to the
shell. [Devtools](/tooling/devtools) shows the shell's other callbacks,
such as `onFrame` and `onInspect`, wired up.

## When one thread is right

`createSyncApp(App).mountSync('#app')` mounts the same tree on the
calling thread. Both run the same runtime, so a screen written for one
runs unchanged on the other. Use it in headless rendering and where
`OffscreenCanvas` is not available. It is not the default for an
interactive application, because the framework then competes with
everything else on the main thread, as the right-hand canvas above
shows. Mounting the worker configuration without `OffscreenCanvas`
throws, and the message names `mountSync`.

## Limits

Every figure on this page was measured in Chrome, on the playground's
own routes. No other browser has run them, and the desktop webviews
(WKWebView and WebView2) have not been measured. A 5000 ms busy loop
proves that a blocked shell costs latency rather than frames; what a
real application layer costs its thread is a separate question. The
example's spec runs it with no DOM and checks typing and the clipboard
request, but not the paint.

## Next

[DOM islands](/guide/dom-islands) put a real element, such as a field a
password manager fills, over a box in the worker's layout.
