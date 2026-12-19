---
description: 'The render-worker protocol: every message the shell and the render worker exchange, what each one carries, and why an application never sends one.'
---

# The render-worker protocol

In the worker configuration there are two pieces of framework code and
one channel between them. On the main thread, `WorkerApp` owns the
`<canvas>`, forwards input, and runs the display's refresh loop. In the
render worker, `RenderWorkerApp` owns everything else: components,
layout, hit-testing, focus, paint. The channel between them is a pair of
tagged unions in
`packages/framework/src/app/worker/RenderWorkerProtocol.ts`,
`ShellToRuntimeMessage` going in and `RuntimeToShellMessage` coming
back.

This page is that file, read out. It is here because knowing what
crosses is how the [thread split](/guide/workers) stops being a claim,
and because a stray message in a devtools timeline is easier to read
when you know what sends it.

## It is internal, and you do not speak it

Three types are exported from `gesso-framework`:
`ShellToRuntimeMessage`, `RuntimeToShellMessage` and
`RuntimeErrorSource`. Nothing else in the module reaches the package.
The helpers beside them (`isInputMessage`, `isDiscreteInputMessage`,
`epochNow`, `epochFromEvent`, `modifiersFrom`) are exported from the
module only so that the shell and the runtime share them, and the module
is not a package entry point of its own.

More to the point, both ends are already claimed. `RenderWorkerApp`
installs its own `onmessage` in its constructor, and `WorkerApp`
installs its own on the worker it spawned, so a second listener on
either side would be a second listener on a socket that already has an
owner. An application posts nothing here. It calls `mount()` on one side
and `renderRoot()` on the other, and the two agree on the rest.

What an application uses instead:

| To do this                        | Use                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Copy text, open a url             | `ShellService`, in [shell services](/structure/shell-services)                     |
| Navigate                          | `RouterService`, in [routing](/structure/routing)                                  |
| Reach application state           | a channel, in [channels and the barrier](/structure/channels-and-the-barrier)      |
| See frame timings                 | `WorkerApp`'s `onFrame` option, in [frames and phases](/tooling/frames-and-phases) |
| Hear about an error in the worker | `onError`, in [errors and the overlay](/structure/errors-and-the-overlay)          |

Read the protocol to understand the arrangement or to debug it. Treat
the types as descriptive rather than as an interface to implement: they
are exported so that code holding a message can name it, not so that
another package can put a new shell on the other end.

## What never crosses

No `UiElement`, no component instance, no Observable and no `UiNode`
appears in either union. They are constructed in the render worker and
stay there, which is what keeps the boundary cheap and what makes it
possible at all: a component is a closure over cells, and a closure
cannot be posted.

Routes are the clearest case. An application declares them in the render
worker with `useRoutes`, because a route holds a component class. The
only thing that crosses is a url, in both directions.

The application worker's data path does not cross either. The shell
creates one `MessageChannel`, hands one end to the application worker as
`{ type: 'gesso:hub' }` and the other to the render worker as the
`appPort` field of `init`, and then holds neither end. A patch from a
view model never touches the main thread.

## Shell to render worker

Coordinates are in CSS pixels, relative to the canvas's bounding
rectangle. `modifiers` is `{ shift, ctrl, alt, meta }` throughout.
Both directions stay in CSS pixels at any UI scale
(`ShellService.setUiScale`): the render worker turns them into the
application's pixels as they arrive and back as they leave, and only
`islands` carries the scale itself, as `scale`, for the shell to draw
its elements at.

| Message                                      | When the shell sends it                                                                                                                | What it carries                                                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `init`                                       | Once, on `mount`, with the `OffscreenCanvas` transferred alongside it                                                                  | `canvas`, `width`, `height`, `dpr`, and the optional `renderer`, `opaqueCanvas`, `textInput`, `appPort` (when the shell spawned an application worker), `accessibility`, `frameMetrics`, `url` and `tabExit` |
| `resize`                                     | The `ResizeObserver` on the host element reports a content rect with both dimensions above zero                                        | `width`, `height`, `dpr`                                                                                                                                                                                     |
| `pointerDown`                                | `pointerdown` on the canvas, after capturing the contact so a drag off the edge is still delivered                                     | `x`, `y`, `buttons`, `modifiers`, `pointer`, `pressure`, `at`                                                                                                                                                |
| `pointerMove`                                | `pointermove`                                                                                                                          | the same fields, and `seq`, which counts the moves posted                                                                                                                                                    |
| `pointerUp`                                  | `pointerup`                                                                                                                            | the same fields                                                                                                                                                                                              |
| `pointerCancel`                              | `pointercancel`, when the browser takes the contact away                                                                               | `pointer`, `at`                                                                                                                                                                                              |
| `wheel`                                      | `wheel` on the canvas                                                                                                                  | `x`, `y`, `deltaX`, `deltaY`, `modifiers`, `deltaMode` and `wheelDeltaY` forwarded rather than translated, `at`                                                                                              |
| `keyDown`                                    | A key press on the canvas, on the editing proxy, or on the accessibility mirror; never one an open IME composition owns                | `key`, `code` (the physical key), `modifiers`, `textFollows` (the proxy will send its text), `at`                                                                                                            |
| `keyUp`                                      | The matching release                                                                                                                   | `key`, `code`, `modifiers`, `at`                                                                                                                                                                             |
| `beforeInput`                                | `beforeinput` on the editing proxy                                                                                                     | `inputType` in the DOM's own vocabulary, `data`, `at`                                                                                                                                                        |
| `compositionStart`                           | An IME composition begins in the proxy                                                                                                 | `at`                                                                                                                                                                                                         |
| `compositionUpdate`                          | The composition changes                                                                                                                | `text` so far, `caret` offset within it, `at`                                                                                                                                                                |
| `compositionEnd`                             | The composition commits or is cancelled                                                                                                | `text`, empty when cancelled                                                                                                                                                                                 |
| `paste`                                      | A paste reaches the proxy                                                                                                              | `text`, and `html` when the clipboard holds it                                                                                                                                                               |
| `blur`                                       | The proxy loses focus to something outside the app                                                                                     | nothing                                                                                                                                                                                                      |
| `visibility`                                 | Once at start-up, then on every `visibilitychange`                                                                                     | `visible`                                                                                                                                                                                                    |
| `fullscreenChanged`                          | The canvas entered or left fullscreen, however that happened                                                                           | `active`                                                                                                                                                                                                     |
| `reducedMotion`                              | Once at start-up, then on every change of `prefers-reduced-motion`                                                                     | `reduced`                                                                                                                                                                                                    |
| `colorScheme`                                | Once at start-up, then on every change, or immediately when the host sets an override                                                  | `scheme`, always resolved to `light` or `dark`                                                                                                                                                               |
| `contrast`                                   | Once at start-up, then on every change of `prefers-contrast: more` or `forced-colors: active`                                          | `contrast`, `high` or `standard`                                                                                                                                                                             |
| `textScale`                                  | Once at start-up, then on every change of the browser's text-size setting; never when `textSize` is `'fixed'`                          | `scale`, the setting over 16                                                                                                                                                                                 |
| `pointer`                                    | Once at start-up, then whenever the primary pointer changes                                                                            | `pointer`, `fine` or `coarse`                                                                                                                                                                                |
| `windowActive`                               | Once at start-up, then whenever the window gains or loses focus or is shown or hidden                                                  | `active`: shown and focused                                                                                                                                                                                  |
| `viewportInsets`                             | Once at start-up, then whenever the safe area or a soft keyboard changes what the window covers                                        | `insets`, one number per edge, published into the application's inset registry                                                                                                                               |
| `url`                                        | Once at start-up, then on every back, forward or typed address                                                                         | `url`                                                                                                                                                                                                        |
| `clipboardResult`                            | The shell tried a `clipboard` request                                                                                                  | `id`, the request's, and `copied`; settles the promise `ShellService.copyText` returned                                                                                                                      |
| `clipboardReadResult`                        | The shell read the clipboard for a `clipboardRead` request                                                                             | `id` and `text`, null when the browser would not say                                                                                                                                                         |
| `popupResult`                                | The shell tried a `popup` request                                                                                                      | `id` and `opened`, false when the browser refused the window                                                                                                                                                 |
| `storageResult`                              | The shell performed a `storage` request                                                                                                | `id` and `result`                                                                                                                                                                                            |
| `fileResult`                                 | The shell performed a `file` request                                                                                                   | `id` and `result`; a file read's bytes are transferred, not copied                                                                                                                                           |
| `underlayCaptureResult`                      | The shell drew an `underlayCapture` request                                                                                            | `id`, `bitmap` (null when nothing is drawn under the canvas) and an optional `note` that says why it is missing                                                                                              |
| `devtools`                                   | A devtools panel makes a request                                                                                                       | `request`, a `DevtoolsRequest`; answered with `devtools` messages                                                                                                                                            |
| `inspector`                                  | The host calls `setInspector`                                                                                                          | `enabled`                                                                                                                                                                                                    |
| `semanticsAction`                            | An assistive technology presses, focuses or sets a value in the accessibility mirror                                                   | `action`, addressed by node id rather than by coordinate                                                                                                                                                     |
| `fileDrop`                                   | Files from outside the page are dragged over the canvas, leave it, or are dropped on it                                                | `phase`, `x`, `y` and `files`; on `drop` the bytes are transferred                                                                                                                                           |
| `islandEvent`, `islandFocus`, `islandSubmit` | A [DOM island](/guide/dom-islands)'s element emitted an event, took DOM focus, or had its form submitted from the page                 | `id` with `event` and `seq`; `id`; `form` and `id`                                                                                                                                                           |
| `surfaceCamera`                              | The page moved a surface's camera                                                                                                      | `id`, `camera`, and `moving`, false once it has held still a moment                                                                                                                                          |
| `surfaceReset`                               | The page lost its WebGL context and the layers it held                                                                                 | nothing; the worker sends the layers again                                                                                                                                                                   |
| `audioSample`                                | The shell's audio element changes state, and about once a second while it plays                                                        | `sample`, read by `AudioService`                                                                                                                                                                             |
| `audioAction`                                | The platform's media controls (media keys, the OS overlay) ask for something                                                           | `action`; next and previous are the application's to answer                                                                                                                                                  |
| `tick`                                       | Every `requestAnimationFrame`, but only while the runtime has asked for the loop. A worker with a frame callback of its own never asks | `time`, the rAF timestamp                                                                                                                                                                                    |
| `displayInterval`                            | Once the worker is ready                                                                                                               | `ms`, the display's interval as the shell's `requestAnimationFrame` sees it, and `origin`, the shell's `timeOrigin`                                                                                          |
| `dispose`                                    | The application unmounts                                                                                                               | nothing                                                                                                                                                                                                      |

Three things are worth reading off that table rather than out of it.

**Start-up is not a race the application can lose.** A message that
arrives before `init` finds no runtime and is dropped, which is correct:
there is no tree for it to reach. Everything chained onto `renderRoot`
(`useChannel`, `useService`, `useRoutes`) lands before `init` is
processed, because the handler is installed synchronously in the
constructor.

**Twelve of these are inputs**, and the runtime knows which:
`isInputMessage` names the pointer messages, `wheel`, the two key
messages, and the five editing ones. Those carry `at`, a millisecond
reading on a clock both threads share, taken from the DOM event's own
timestamp. Reading the event's clock rather than stamping inside the
listener is what makes a blocked shell visible: a shell busy for two
seconds runs its listener two seconds late, and a stamp taken there
would record the delay as zero. That number comes back out as
`inputLatencyMs` on the next frame.

**Several fields are optional on purpose.** `pointer`, `deltaMode`,
`wheelDeltaY`, `at` and `textInput` are all absent from a shell written
before they existed, and the runtime reads their absence as the
behaviour it had then: a mouse, pixel deltas, no latency reading, keys
as the only source of text.

## Render worker to shell

The shell owns no UI state, so nothing here is a view update. It is
observability, plus the requests only a thread with a window can carry
out.

| Message             | When the worker sends it                                                                                                            | What it carries, and what the shell does                                                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ready`             | Once, after the runtime is built and started                                                                                        | nothing                                                                                                                                                                                 |
| `frame`             | Every frame the runtime completes, unless `init` set `frameMetrics` to false                                                        | `frame`, `durationMs`, `nodes`, `measured`, `relayoutRoots`, `layoutPasses`, `at`, `inputLatencyMs`, `time`, `wheelScroll`, `phases`, `renderer`, `gpu`; handed to the `onFrame` option |
| `frameLoop`         | Whenever the runtime starts or stops wanting the shell to forward refreshes. Never sent where the worker has its own frame callback | `running`; the shell runs or cancels its `requestAnimationFrame` loop                                                                                                                   |
| `resized`           | A `resize` has been applied                                                                                                         | `width`, `height`, `dpr`; the shell sends the latest size it held back, so at most one resize is in flight                                                                              |
| `error`             | Anything the worker catches, plus its own `error` and `unhandledrejection` listeners                                                | `message`, `stack`, `source`; handed to the `onError` option                                                                                                                            |
| `inspect`           | The inspector is on and the hovered node changed                                                                                    | a `UiNodeReport`, or null when nothing is hovered                                                                                                                                       |
| `devtools`          | A devtools request is answered, or something a panel watches changes                                                                | `event`, a `DevtoolsEvent`                                                                                                                                                              |
| `cursor`            | The hovered node asks for a different cursor                                                                                        | a CSS cursor string, or null; written to `canvas.style.cursor`                                                                                                                          |
| `scrollability`     | Ahead of the wheel it answers for, when the answer changes                                                                          | `scrollability` and `scrollsAnything`; cached for the wheel handler, and mapped onto the canvas's `touch-action`                                                                        |
| `claimedKeys`       | The keys the application will use at its focus change                                                                               | `keys`; the shell cancels the page's own scroll for them on the spot                                                                                                                    |
| `tabExit`           | Tab moved past the last stop or Shift+Tab before the first, and `init` asked for `tabExit`                                          | `direction`, 1 or -1; the shell moves the page's focus on                                                                                                                               |
| `editing`           | The focused editable's text, selection or caret box changed                                                                         | an `EditingState`, or null when no editable has focus; the editing proxy mirrors it                                                                                                     |
| `clipboard`         | A component called `ShellService.copyText` or `copyImage`                                                                           | `id`, `text`, and `image` (a PNG) for `copyImage`; written to the system clipboard, and answered with `clipboardResult`                                                                 |
| `clipboardRead`     | A component called `ShellService.readText`                                                                                          | `id`; answered with `clipboardReadResult`                                                                                                                                               |
| `underlayCapture`   | An agent's `ui_screenshot` needs what the page draws under the canvas                                                               | `id`, a region (`x`, `y`, `width`, `height`) in logical pixels and `scale`; answered with `underlayCaptureResult`                                                                       |
| `openUrl`           | A component called `ShellService.openUrl`                                                                                           | `url`; opened with `window.open(url, '_blank', 'noopener,noreferrer')`                                                                                                                  |
| `openRoute`         | A component called `ShellService.openRoute` (a Cmd-click on an in-app link)                                                         | `url`, the router's; the shell's `onOpenRoute`, else a tab at `ShellHistory.href(url)`, else followed in place                                                                          |
| `redirect`          | A component called `ShellService.redirect`                                                                                          | `url`, as the component gave it; resolved against the page, refused unless http, https or the page's scheme, then `window.location.assign(url)`                                         |
| `fullscreen`        | A component called `ShellService.requestFullscreen`                                                                                 | `enter`; the browser grants it only during a gesture, and `fullscreenChanged` reports what happened                                                                                     |
| `leaveWarning`      | A component called `ShellService.warnOnLeave` with a value it had not said last                                                     | `on`; the shell listens for `beforeunload`, and has the browser ask before the page is left, only while it is on                                                                        |
| `title`             | A component called `ShellService.setTitle`                                                                                          | `title`; written to `document.title`                                                                                                                                                    |
| `findShortcut`      | A component called `ShellService.claimFindShortcut`                                                                                 | `on`; the shell takes Ctrl+F and Cmd+F while it is on                                                                                                                                   |
| `preferColorScheme` | A component called `ShellService.preferColorScheme` with a value it had not said last                                               | `preference`, `light`, `dark` or `auto`; the shell does what `setColorScheme` does, and answers with `colorScheme`                                                                      |
| `popup`             | A component called `ShellService.openPopup`                                                                                         | `id`, `url`, `name`, `width`, `height`; sent before any slow work, because the browser grants a window only while the click is fresh, and answered with exactly one `popupResult`       |
| `storage`           | A `ShellStorage` call, since `localStorage` lives only on the window                                                                | `id`, `op`, `key`, `value`; the shell performs exactly that call and answers with `storageResult`                                                                                       |
| `file`              | A component called `ShellService.openFiles`, `saveFile` or a sibling                                                                | `id` and `request`; sent at once, for the same reason as `popup`, and answered with `fileResult`                                                                                        |
| `audio`             | `AudioService` loads, plays, pauses, seeks, or sets the volume or the OS metadata                                                   | `request`; applied to the shell's audio element                                                                                                                                         |
| `history`           | `RouterService` navigated                                                                                                           | `action` (`push`, `replace`, `back` or `forward`) and `url`; applied to the address bar                                                                                                 |
| `semantics`         | Per frame with changes, and only while the shell attached a mirror                                                                  | a `UiSemanticsUpdate`: the semantics patches, the boxes that moved, and the focused node when focus moved                                                                               |
| `islands`           | Per frame with a change to the DOM islands, after layout and before paint                                                           | an `IslandUpdate`: elements to make or drop, their props, boxes, what covers them, and focus                                                                                            |
| `surfaces`          | Per frame with a change to the surfaces' layers                                                                                     | a `SurfaceShellUpdate`, its bitmaps transferred                                                                                                                                         |
| `surfaceCommand`    | The application configured, set or dragged a surface's camera                                                                       | a `SurfaceCommand`                                                                                                                                                                      |

Two of those are shaped by a constraint rather than by taste, and the
shapes look odd until you know which.

`frameLoop` is a state and not a per-frame request. A request per frame
would cost a round trip inside every frame, and a request that reaches
the shell after that vsync's callback has already run waits for the next
one, which halves the frame rate. So the worker says "I want frames" and
"I am idle", and the shell keeps a free-running loop between the two. An
application doing nothing exchanges nothing.

`scrollability` is pushed before it is needed. The shell has to decide
`preventDefault()` synchronously and the runtime is a message away, so
without a cached answer the shell would either swallow every wheel,
making the canvas a scroll trap in the page around it, or swallow none
and let one wheel scroll twice.

## The six error sources

An uncaught throw inside a worker is invisible to the page, which is the
worst failure mode this architecture introduces. Every `error` message
therefore says where it came from in `source`, a `RuntimeErrorSource`,
and the six cases have different consequences.

| `source`   | What threw                                                                                                    | What it cost                                                                                                 |
| ---------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `message`  | Handling a message from the shell                                                                             | That input, resize or first build was dropped; the app is otherwise intact                                   |
| `frame`    | A frame                                                                                                       | The frame was abandoned and the clock kept running; what that frame was going to change may not be on screen |
| `uncaught` | Nothing caught it: module scope, a callback or promise no message drove, or a worker script that never loaded | Depends on what threw; a worker that never loaded draws nothing at all                                       |
| `renderer` | The backend refused to draw: a lost device, a bad surface                                                     | Nothing is painted; layout and state are fine                                                                |
| `channel`  | A channel's worker or its patch stream                                                                        | The view is intact and the data behind it stopped                                                            |
| `listener` | One of the application's own event listeners                                                                  | Only whatever that handler was going to do; the event still reached the rest of the tree                     |

[Errors and the overlay](/structure/errors-and-the-overlay) is the same
six sources from the application's side, with what to do about each.

## The single-thread configuration

`GessoApp` speaks none of this. It builds the same runtime on the main
thread, performs a shell request directly instead of posting it, and
uses `requestAnimationFrame` where the worker configuration forwards a
`tick`. A component cannot tell which of the two it is in, which is why
the protocol can stay this small: it carries the difference, and nothing
above it has to.

## Limits

- Everything on this page is read from the two modules that implement
  it, `WorkerApp.ts` and `renderRoot.ts`, and from the specs beside
  them. It has been exercised in Chrome and in Chromium browsers, and in
  nothing else.
- The protocol has no version field and no handshake beyond `ready`. The
  optional fields above are the whole of its compatibility story, and
  they only help in one direction: an older shell against a newer
  worker.
- `openUrl`, `openRoute`, `redirect`, `fullscreen`, `leaveWarning` and `history` go out
  and nothing comes back. `preferColorScheme` is answered only by the
  `colorScheme` it changes. A `redirect` the shell refuses is a console warning on the
  main thread, and the component that asked never hears of it.
- A page with no example: the protocol has no visual behaviour of its
  own to show. What it carries is demonstrated on the pages that own
  each subject, and the thread split it exists for is running on the
  [workers](/guide/workers) page.

## Next

[Workers](/guide/workers): the same boundary from the application's
side, with what the shell still owns and which habits stop working once
a component cannot see the page it is drawn on.
