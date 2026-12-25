---
description: Where an exception in your application is caught, what each kind costs the running app, and how it reaches you from a render worker.
---

# Errors and the overlay

A Gesso application does not go red when it fails. There is no DOM to break, so the last good frame stays on the canvas and looks like a working app, and the exception happened in a render worker whose console the page cannot read. So the runtime catches each exception where it enters your code, keeps the app running, and reports it to the shell's `onError` with a source that says what is now broken. In development, the error overlay shows each report over the canvas.

<LiveExample id="errorpaths" height="220" />

The tile above reads a payments feed that fails after its third payment. It says so, because its stream turns the failure into a value. A property bound straight to that feed would keep showing the last total with [nothing on the screen to say so](#in-a-part-of-the-tree).

<<< @/src/examples/ErrorPathsExample.tsx#guarded

## Where an exception is caught

The runtime is entered in a few ways, and each way catches what throws inside it. The report's source names the way in, not the function that threw:

- **`listener`**: one of your event handlers threw. The event still reaches the other listeners and the ancestors.
- **`message`**: something threw while the runtime handled a message from the shell: an input, a resize, or the first build of the tree inside `init`. That input is dropped and the app is otherwise intact. A root component whose body throws reports here.
- **`build`**: [part of the tree](#in-a-part-of-the-tree) failed to build, and the rest did not. A stream bound to a property or to a node's children threw, a screen's component threw as the router showed it, or a modifier threw.
- **`frame`**: a frame threw. The scheduler keeps the clock running, so the app goes on drawing.
- **`uncaught`**: nothing above caught it. The render worker listens for `error` and `unhandledrejection` on its own global scope, which catches an animation callback that threw or an `async` method whose rejection nobody awaited.
- **`channel`**: a command or a view on the far side of a [channel](/structure/channels-and-the-barrier) failed.
- **`renderer`**: the backend refused to draw. Layout and state are fine, and nothing paints.

The [render-worker protocol](/reference/render-worker-protocol#error-sources) has the seven in one table.

A service or a store has no seam of its own, because your code calls it rather than the runtime. An exception inside one is reported by the seam it unwinds through: a click handler makes it `listener`, a command on the far side of a channel makes it `channel`, and an unawaited `async` method makes it `uncaught`. So a `listener` report on a screen with one button usually points at whatever that button called.

## In an event listener

This is the most common way an application breaks. The dispatcher has to catch a handler's exception, because one broken `onClick` must not stop the event reaching the rest of the tree:

<<< @/src/examples/ErrorPathsExample.tsx#listener

The report names the event type and the node, as a path through your own components, and keeps the original stack. The spec beside the example checks both halves: one report, and the row still selected.

<<< @/src/examples/ErrorPathsExample.spec.ts#listener-spec

This one has no live example on this page, because the docs site's embed replaces an example's canvas with any error it is told about.

## In a frame

A frame that throws is reported as `frame`, and the work it was doing is lost: the scheduler took the dirty nodes before the frame ran, so nothing is left to redraw them. The runtime asks for one repaint after a frame that throws, and asks again only after a frame succeeds, so a frame that throws every time is not run at the display's rate. A subtree that keeps throwing stays stale until something changes its nodes again.

## Across a barrier

A channel is served on the thread that owns its data. A command that throws there is reported rather than thrown back, because a throw would leave the view waiting for a patch that never comes. A view key whose Observable errors, and a command name the far side does not declare, are reported the same way. All three arrive as `channel`, with the channel's name before the message, and the view keeps what it last had. An `async` command that rejects is the same as one that throws.

A command that was [requested](/structure/channels-and-the-barrier#request) rejects its caller's promise instead, and is reported only if nothing catches it, as `uncaught`.

## In a part of the tree

A part that fails to build is left as it was, and everything round it goes on. That makes it the quietest failure there is: a route that never opens looks like a button that does nothing. All of these arrive as `build`, naming the part and the node, and the console of the thread they happened on has them too.

**A binding whose Observable errors.** An `error` notification ends the subscription, and nothing downstream can catch it. The graph unbinds the property, and the node keeps the last value:

<<< @/src/examples/ErrorPathsExample.tsx#binding

<<< @/src/examples/ErrorPathsExample.spec.ts#binding-spec

Turn a feed's failure into a value at the edge, as the tile does, and the screen can say what happened.

**A screen or a panel that throws as it is shown.** Children that come from a stream, a router's outlet among them, are built when the stream sends them. A component that throws there is not shown, and what was there before stays. The next one the stream sends is built as usual.

**A modifier that throws** in `attach`, `update` or `detach` is detached, so the node keeps what the element declared.

## Seeing the reports

`onError(message, stack, source)` is an option of `createApp`. Left out, it prints each report to the page's console as `[gesso render worker: <source>] <message>`, so an app with no tools wired still says which seam it was.

`gesso-devtools` has the error overlay. It shows the message, a sentence on what that source costs, the source line with a caret under the column, and each stack frame mapped back through the source maps. With [`gesso-vite-plugin`](/tooling/vite-plugin) the dev server wires it to `onError` for you, and loads the package the first time something throws. [Devtools](/tooling/devtools) shows how to mount it by hand, and [reporting errors](/tooling/reporting-errors) is what a shipped build does instead.

The browser's own tools still work on the right thread. Chrome's console has a context selector that lists each running worker: select the render worker to see what it logged, and to set a breakpoint inside a component.

A browser also reports a dedicated worker's uncaught exception a second time on the page, with no stack. The shell cancels that copy, because the worker has already sent the same error with its stack. It lets one through: an error before the worker has said `ready`, which is how a worker module that fails to load or parse arrives.

## Limits

- **There is no error boundary.** Nothing replaces a failing subtree with a fallback. A component that throws while it renders is reported and not shown, and what was there before stays.
- **A render worker that fails to load** reaches you only through that one browser error, and no test covers it.

## Next

[Devtools](/tooling/devtools): the overlay's wiring, and the other tools that show what a canvas application will not.
