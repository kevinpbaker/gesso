---
description: 'The render-worker protocol: every message the shell and the render worker exchange, what each one carries, and why an application never sends one.'
---

# The render-worker protocol

This page lists every message that crosses between the main thread and the render worker, with when it is sent and what it carries. Use it to read a devtools message trace or to debug the [thread split](/guide/workers). An application never sends one of these messages: it calls `mount()` on one side and `renderRoot()` on the other, and the framework does the rest.

In the worker configuration, `WorkerApp` on the main thread (the shell) owns the `<canvas>`, forwards input and runs the display's refresh loop. `RenderWorkerApp` in the render worker owns components, layout, hit-testing, focus and paint. The channel between them is two tagged unions in `packages/framework/src/app/worker/RenderWorkerProtocol.ts`: `ShellToRuntimeMessage` goes in and `RuntimeToShellMessage` comes back.

## What an application uses instead

Both ends of the channel already have an owner. `RenderWorkerApp` sets the worker's `onmessage` in its constructor, and `WorkerApp` adds its own `message` listener to the worker it spawns. Use these APIs, which send the messages for you:

| To do this                                | Use                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| Copy text, open a url, set the page title | `ShellService`, in [shell services](/structure/shell-services)                     |
| Navigate                                  | `RouterService`, in [routing](/structure/routing)                                  |
| Reach application state                   | a channel, in [channels and the barrier](/structure/channels-and-the-barrier)      |
| See frame timings                         | `WorkerApp`'s `onFrame` option, in [frames and phases](/tooling/frames-and-phases) |
| Hear about an error in the worker         | `onError`, in [errors and the overlay](/structure/errors-and-the-overlay)          |

`gesso-framework` exports three types from the module: `ShellToRuntimeMessage`, `RuntimeToShellMessage` and `RuntimeErrorSource`. They let code that holds a message name its type. They are not an interface for a new shell. The helpers beside them in the module (`isInputMessage`, `isDiscreteInputMessage`, `epochNow`, `epochFromEvent`, `modifiersFrom`) are shared by the shell and the runtime, and no package entry point exports them.

## What never crosses

No `UiElement`, component instance, Observable or `UiNode` is in either union. The render worker makes them and keeps them. A component is a closure over cells, and a closure cannot be posted.

- **Routes.** You declare routes in the render worker with `useRoutes`, because a route holds a component class. Only a url crosses, in both directions.
- **Application data.** The shell makes one `MessageChannel`. It gives one port to the application worker in a `{ type: 'gesso:hub' }` message and the other to the render worker as `appPort` on `init`, and then keeps neither. A patch from a view model never reaches the main thread.

## Shell to render worker

Coordinates are in CSS pixels, relative to the canvas's bounding rectangle. `modifiers` is `{ shift, ctrl, alt, meta }` in every message. At a UI scale other than 1 (`ShellService.setUiScale`), both directions stay in CSS pixels: the render worker converts each message to the application's pixels when it arrives and back when it leaves.

### Start, size and end

| Message           | When the shell sends it                                                                                                                                                                | What it carries                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`            | Once, on `mount`, with the `OffscreenCanvas` transferred                                                                                                                               | `canvas`, `width`, `height`, `dpr`, and the optional `renderer`, `opaqueCanvas`, `textInput`, `appPort`, `accessibility`, `frameMetrics`, `url` (the address the first screen is built for) and `tabExit` |
| `resize`          | The host element's `ResizeObserver` reports a size with both sides above zero, the device pixel ratio changes, the canvas's box in device pixels changes, or fullscreen starts or ends | `width`, `height`, `dpr`. At most one is in flight: the shell holds the latest size until `resized` comes back                                                                                            |
| `displayInterval` | Once, after `ready`, when the shell has timed a dozen of its own refreshes                                                                                                             | `ms`, the median interval, and `origin`, the shell's `performance.timeOrigin`                                                                                                                             |
| `tick`            | On every `requestAnimationFrame` while a `frameLoop` asks for it                                                                                                                       | `time`, the rAF timestamp                                                                                                                                                                                 |
| `dispose`         | The application unmounts                                                                                                                                                               | nothing                                                                                                                                                                                                   |

### Input

| Message                                      | When the shell sends it                                                                                                                        | What it carries                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `pointerDown`                                | `pointerdown` on the canvas, after the shell captures the pointer so a drag off the edge is still delivered                                    | `x`, `y`, `buttons`, `modifiers`, `pointer`, `pressure`, `at`                                                 |
| `pointerMove`                                | `pointermove`                                                                                                                                  | the same fields, and `seq`, which counts the moves posted                                                     |
| `pointerUp`                                  | `pointerup`                                                                                                                                    | the same fields as `pointerDown`                                                                              |
| `pointerCancel`                              | `pointercancel`, when the browser takes the contact away                                                                                       | `pointer`, `at`                                                                                               |
| `wheel`                                      | `wheel` on the canvas                                                                                                                          | `x`, `y`, `deltaX`, `deltaY`, `modifiers`, `deltaMode` and `wheelDeltaY` as the DOM gives them, `at`          |
| `keyDown`                                    | A key press on the canvas, the editing proxy or the accessibility mirror; not a key that an open IME composition owns                          | `key`, `code` (the physical key), `modifiers`, `textFollows` (true when the proxy sends the key's text), `at` |
| `keyUp`                                      | The matching release                                                                                                                           | `key`, `code`, `modifiers`, `at`                                                                              |
| `beforeInput`                                | `beforeinput` on the editing proxy                                                                                                             | `inputType` in the DOM's vocabulary, `data`, `replaces` for a correction, `at`                                |
| `moveSelection`                              | The platform moved the caret or the selection in the editing proxy with no key: a phone's space bar slid along                                 | `start` and `end`, offsets into the text the proxy mirrors, `at`                                              |
| `compositionStart`                           | An IME composition starts in the proxy                                                                                                         | `at`                                                                                                          |
| `compositionUpdate`                          | The composition changes                                                                                                                        | `text` so far, `caret` offset in it, `at`                                                                     |
| `compositionEnd`                             | The composition commits or is cancelled                                                                                                        | `text`, empty when cancelled, `at`                                                                            |
| `paste`                                      | A paste reaches the proxy                                                                                                                      | `text`, `html` when the clipboard holds HTML, `at`                                                            |
| `blur`                                       | The proxy loses focus to something outside the app                                                                                             | nothing                                                                                                       |
| `semanticsAction`                            | An assistive technology presses, focuses, steps, scrolls or sets a value in the accessibility mirror, or a test asks for a node to be revealed | `action`, which names a node by id. A `scroll` has `x` and `y` as well                                        |
| `fileDrop`                                   | Files from outside the page are dragged over the canvas, leave it, or are dropped on it                                                        | `phase` (`enter`, `over`, `leave` or `drop`), `x`, `y`, `files`; the bytes come only on `drop`, transferred   |
| `islandEvent`, `islandFocus`, `islandSubmit` | A [DOM island](/guide/dom-islands)'s element emits an event, takes DOM focus, or has its form submitted from the page                          | `id`, `event`, `seq`; `id`; `form` and `id`                                                                   |
| `surfaceCamera`                              | The page moves a surface's camera                                                                                                              | `id`, `camera`, and `moving`, false once the camera has held still a moment                                   |

### The page and the device

Each of these is sent once at start-up and again on every change, unless the row says otherwise.

| Message             | What it reports                                                                                                                                      | What it carries                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `visibility`        | `document.visibilityState`                                                                                                                           | `visible`                                                                      |
| `fullscreenChanged` | The canvas is or is not fullscreen, however that happened                                                                                            | `active`                                                                       |
| `reducedMotion`     | `prefers-reduced-motion`                                                                                                                             | `reduced`                                                                      |
| `colorScheme`       | `prefers-color-scheme`, or the override the host set with `setColorScheme`, sent at once when it is set                                              | `scheme`, always `light` or `dark`                                             |
| `contrast`          | `prefers-contrast: more` or `forced-colors: active`                                                                                                  | `contrast`, `high` or `standard`                                               |
| `textScale`         | The browser's text-size setting; never sent when `textSize` is `'fixed'`                                                                             | `scale`, the setting over 16                                                   |
| `pointer`           | `(pointer: coarse)`                                                                                                                                  | `pointer`, `fine` or `coarse`                                                  |
| `windowActive`      | Whether the window is shown and has focus                                                                                                            | `active`                                                                       |
| `viewportInsets`    | What the safe area or a soft keyboard covers                                                                                                         | `insets`, one number per edge, published into the application's inset registry |
| `url`               | Not at start-up (`init` carries the first address). Sent on back, forward, a hash change in hash mode, and an `openRoute` the shell follows in place | `url`                                                                          |
| `audioSample`       | The shell's audio element changes state, and about once a second while it plays                                                                      | `sample`, read by `AudioService`                                               |
| `audioAction`       | The platform's media controls (media keys, the OS overlay) ask for something                                                                         | `action`; next and previous are the application's to answer                    |
| `surfaceReset`      | The page's WebGL context came back after a loss, with every texture gone                                                                             | nothing; the worker sends its surface layers again                             |

### Answers and tools

| Message                 | When the shell sends it                             | What it carries                                                                                   |
| ----------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `clipboardResult`       | It tried a `clipboard` request                      | `id` and `copied`; settles the promise from `ShellService.copyText` or `copyImage`                |
| `clipboardReadResult`   | It read the clipboard for a `clipboardRead` request | `id` and `text`, null when the browser would not say                                              |
| `popupResult`           | It tried a `popup` request                          | `id` and `opened`, false when the browser refused the window                                      |
| `storageResult`         | It did a `storage` request                          | `id` and `result`                                                                                 |
| `fileResult`            | It did a `file` request                             | `id` and `result`; the bytes of a file read are transferred, not copied                           |
| `underlayCaptureResult` | It drew an `underlayCapture` request                | `id`, `bitmap` (null when nothing is drawn under the canvas) and an optional `note` that says why |
| `devtools`              | A devtools panel makes a request                    | `request`, a `DevtoolsRequest`; the worker answers with `devtools` messages                       |
| `inspector`             | The host calls `setInspector`                       | `enabled`                                                                                         |

### Inputs and their timestamps

`isInputMessage` names thirteen of these messages as inputs: the four pointer messages, `wheel`, the two key messages and the six editing messages (`beforeInput`, `moveSelection`, the three composition messages, `paste`). Each carries `at`, a millisecond reading on a clock that both threads share. The shell takes it from the DOM event's own `timeStamp`, not from when its listener runs, so a shell that is blocked for two seconds shows as two seconds of latency instead of zero. The runtime reports that latency as `inputLatencyMs` on the frame that answers the input.

`isDiscreteInputMessage` names the eight inputs that a person makes one at a time: `pointerDown`, `pointerUp`, `keyDown`, `beforeInput`, `moveSelection`, `compositionUpdate`, `compositionEnd` and `paste`. The runtime draws their frame as soon as it routes them. Pointer moves and wheel events come in streams and wait for the next refresh.

### Start-up order

A message that arrives before `init` finds no runtime, and the worker drops it, because there is no tree for it to reach. The one exception is `resize`, which the worker always acknowledges with `resized` so that the shell is never left waiting. Everything you chain on `renderRoot` (`useChannel`, `useService`, `useRoutes`) is registered before `init` is processed, because the worker sets its handler in the constructor.

### Optional fields

Some fields were added after the first shells were written, so a shell can leave them out. The runtime reads an absent field as the behaviour from before it existed:

| Absent field             | Read as                                         |
| ------------------------ | ----------------------------------------------- |
| `pointer`                | a mouse                                         |
| `deltaMode`              | pixel deltas                                    |
| `at`                     | no latency reading for that input               |
| `textInput` on `init`    | `keys`: key presses are the only source of text |
| `frameMetrics` on `init` | true: a `frame` message after every frame       |
| `url` on `init`          | the root route, until a `url` message arrives   |

## Render worker to shell

The shell owns no UI state, so no message here is a view update. The messages report what happened in the worker, or ask the shell for something that only a thread with a `window` can do.

| Message             | When the worker sends it                                                                                          | What it carries, and what the shell does                                                                                                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ready`             | Once, after the runtime is built and started                                                                      | nothing; the shell starts timing its refreshes for `displayInterval`                                                                                                                    |
| `frame`             | Every frame the runtime completes, unless `init` set `frameMetrics` to false (it does when there is no `onFrame`) | `frame`, `durationMs`, `nodes`, `measured`, `relayoutRoots`, `layoutPasses`, `at`, `inputLatencyMs`, `time`, `wheelScroll`, `phases`, `renderer`, `gpu`; passed to the `onFrame` option |
| `frameLoop`         | The worker's frame clock starts or stops wanting the shell's refreshes                                            | `running`; the shell starts or cancels a `requestAnimationFrame` loop that sends `tick`                                                                                                 |
| `resized`           | A `resize` is applied                                                                                             | `width`, `height`, `dpr`; the shell sends the size it held back, if it differs                                                                                                          |
| `error`             | The worker caught an error, or its own `error` or `unhandledrejection` listener fired                             | `message`, an optional `stack`, `source`; passed to the `onError` option, or to the console when there is none                                                                          |
| `inspect`           | The inspector is on and the hovered node changed                                                                  | `report`, a `UiNodeReport`, or null when nothing is hovered; passed to the `onInspect` option                                                                                           |
| `devtools`          | A devtools request is answered, or something a panel watches changes                                              | `event`, a `DevtoolsEvent`                                                                                                                                                              |
| `cursor`            | The hovered node asks for a different cursor                                                                      | `cursor`, a CSS cursor string, or null for the default; written to `canvas.style.cursor`                                                                                                |
| `scrollability`     | Before the wheel event it answers for, when the answer changes                                                    | `scrollability` and `scrollsAnything`; kept for the wheel handler, and `scrollsAnything` sets the canvas's `touch-action`                                                               |
| `claimedKeys`       | The set of page-scrolling keys that the application uses at its current focus changes                             | `keys`; the shell cancels the page's own scroll for them                                                                                                                                |
| `tabExit`           | Tab moved past the last stop or Shift+Tab before the first, and `init` set `tabExit`                              | `direction`, 1 or -1; the shell moves the page's focus on                                                                                                                               |
| `editing`           | The focused editable's text, selection or caret box changed                                                       | `state`, an `EditingState`, or null when no editable has focus; the editing proxy copies it                                                                                             |
| `clipboard`         | A component called `ShellService.copyText` or `copyImage`                                                         | `id`, `text`, and `image` (a PNG) for `copyImage`; written to the system clipboard, answered with `clipboardResult`                                                                     |
| `clipboardRead`     | A component called `ShellService.readText`                                                                        | `id`; answered with `clipboardReadResult`                                                                                                                                               |
| `underlayCapture`   | An agent's `ui_screenshot` needs what the page draws under the canvas                                             | `id`, a region (`x`, `y`, `width`, `height`) in logical pixels and `scale`; answered with `underlayCaptureResult`, or given up after 5 seconds                                          |
| `openUrl`           | A component called `ShellService.openUrl`                                                                         | `url`; passed to the host's `onOpenUrl`, else opened with `window.open(url, '_blank', 'noopener,noreferrer')`                                                                           |
| `openRoute`         | A component called `ShellService.openRoute` (a Cmd-click on an in-app link)                                       | `url`, the router's; passed to `onOpenRoute`, else opened in a new tab at the history's address for it, else followed in place                                                          |
| `redirect`          | A component called `ShellService.redirect`                                                                        | `url`, as the component gave it; resolved against the page and refused unless its scheme is http, https or the page's own, then passed to `onRedirect`, else to `location.assign`       |
| `fullscreen`        | A component called `ShellService.requestFullscreen`                                                               | `enter`; applied to the canvas. The browser grants it only during a gesture, and `fullscreenChanged` reports the result                                                                 |
| `leaveWarning`      | A component called `ShellService.warnOnLeave` with a value different from the last one                            | `on`; passed to `onLeaveWarning`, else the shell listens for `beforeunload` only while it is on                                                                                         |
| `title`             | A component called `ShellService.setTitle`                                                                        | `title`; passed to `onTitle`, else written to `document.title`                                                                                                                          |
| `findShortcut`      | A component called `ShellService.claimFindShortcut`                                                               | `on`; the shell takes Ctrl+F and Cmd+F while it is on                                                                                                                                   |
| `preferColorScheme` | A component called `ShellService.preferColorScheme` with a value different from the last one                      | `preference`, `light`, `dark` or `auto`; the shell does what `setColorScheme` does and answers with `colorScheme`                                                                       |
| `popup`             | A component called `ShellService.openPopup`                                                                       | `id`, `url`, `name`, `width`, `height`; answered with exactly one `popupResult`                                                                                                         |
| `storage`           | A `ShellStorage` call, because `localStorage` exists only on the window                                           | `id`, `op`, `key`, `value`; the shell makes exactly that call and answers with `storageResult`                                                                                          |
| `file`              | A component called `ShellService.openFiles`, `saveFile` or a related method                                       | `id` and `request`; answered with `fileResult`                                                                                                                                          |
| `audio`             | `AudioService` loads, plays, pauses, seeks, or sets the volume or the OS metadata                                 | `request`; applied to the shell's audio element                                                                                                                                         |
| `history`           | `RouterService` navigated                                                                                         | `action` (`push`, `replace`, `back` or `forward`) and, for `push` and `replace`, `url`; applied to the browser history                                                                  |
| `semantics`         | Each frame with changes, only while the shell has an accessibility mirror                                         | `update`, a `UiSemanticsUpdate`: the semantics patches, the boxes that moved, the containers that scrolled, the focused node when focus moved, and the answer to a `reveal`             |
| `islands`           | Each frame with a change to the DOM islands, after layout and before paint                                        | `update`, an `IslandUpdate`: elements to make or drop, their props, boxes, what covers them, focus, and `scale` when the UI scale changed                                               |
| `surfaces`          | Each frame with a change to the surfaces' layers                                                                  | `update`, a `SurfaceShellUpdate`, its bitmaps transferred                                                                                                                               |
| `surfaceCommand`    | The application configured, set or dragged a surface's camera                                                     | `command`, a `SurfaceCommand`                                                                                                                                                           |

### Why `frameLoop` is a state

A request for each frame would cost a round trip in every frame. A request that reaches the shell after that refresh's callback has run waits for the next refresh, which halves the frame rate. So the worker says "I want refreshes" and "I am idle", and the shell runs a free loop between the two. An idle application exchanges no messages.

Most workers never send `frameLoop`. The worker's clock uses its own `requestAnimationFrame` when it has one, and then the shell sends no `tick`. It uses the shell's refreshes only when it has none (an older browser, or a nested worker in Chromium), or when its own refreshes do not keep the display's time and it gives them up (WebKit's worker refreshes come from a timer near 65 Hz).

### Why `scrollability` comes early

The shell must decide on `preventDefault()` during the wheel event, and the runtime is a message away. Without an answer it already holds, the shell could only cancel every wheel event, which makes the canvas a scroll trap in the page around it, or cancel none, which lets one wheel event scroll twice. `claimedKeys` does the same job for the keys that scroll a page.

### Requests with no answer

`openUrl`, `openRoute`, `redirect`, `fullscreen`, `leaveWarning`, `title`, `findShortcut` and `history` get no reply. `preferColorScheme` is answered only by the `colorScheme` message it causes. When the shell refuses a `redirect`, it writes a warning to the main thread's console, and the component that asked is not told.

## Error sources

An uncaught error in a worker does not reach the page. So every error the shell reports to `onError` has a `source`, a `RuntimeErrorSource`, that says where it came from. Most arrive in an `error` message. The shell reports a worker script that never loaded itself, as `uncaught`.

| `source`   | What threw                                                                                                         | What it cost                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `message`  | The worker's handling of a message from the shell                                                                  | That input, resize or first build is lost; the app is otherwise intact                        |
| `build`    | A stream bound to a property or to children, a screen's component as the router showed it, or a modifier           | That part keeps what it last showed; the rest of the tree goes on                             |
| `frame`    | A frame                                                                                                            | The frame was abandoned and the clock kept running; what it would have changed can be missing |
| `uncaught` | Nothing caught it: module scope, a callback or promise that no message drove, or a worker script that never loaded | Depends on what threw; a worker that never loaded draws nothing                               |
| `renderer` | The backend refused to draw: a lost device, a surface it could not configure                                       | Nothing is painted; layout and state are intact                                               |
| `channel`  | A channel's worker or its patch stream                                                                             | The view is intact and the data behind it stopped                                             |
| `listener` | One of the application's own event listeners                                                                       | Only what that handler would have done; the event still reached the rest of the tree          |

[Errors and the overlay](/structure/errors-and-the-overlay) covers the same sources from the application's side, with what to do about each.

## The single-thread configuration

`GessoApp` sends none of these messages. It builds the same runtime on the main thread, does each shell request directly, and drives frames with `requestAnimationFrame`. A component cannot tell which configuration it runs in.

## Limits

- The protocol has no version field and no handshake other than `ready`. The optional fields are its only compatibility rule, and they work in one direction: an older shell with a newer worker.
- This page has no live example, because the protocol has no visual behaviour of its own. The [workers](/guide/workers) page runs the thread split that the protocol exists for.

## Next

[Workers](/guide/workers) shows the same boundary from the application's side: what the shell still owns, and which habits stop working when a component cannot see the page it is drawn on.
