---
description: Show a fallback in place of the part of a screen that broke, keep the rest working, and let the person try again.
---

# Error boundaries

When part of a screen fails to build, `ErrorBoundary` draws a fallback in its place and the rest of the screen goes on. Put one around each part that can fail on its own: a panel with its own service, a plugin's view, a route's screen.

Here are two tiles of a dashboard. If the shipping queue drops its connection, its tile offers another try, and the takings beside it keep counting:

<<< @/src/examples/ErrorBoundaryExample.tsx#dashboard

The spec beside it breaks the queue and presses Try again:

<<< @/src/examples/ErrorBoundaryExample.spec.ts#retry-spec

This page has no live example, because the docs site's embed replaces an example's canvas with any error it is told about, and a boundary does not keep an error quiet.

## What it takes

A boundary takes whatever [reaches `onError` as `build`](/structure/errors-and-the-overlay#in-a-part-of-the-tree) from inside it, at the first build or later:

- a component whose body throws
- a stream of children that throws or fails
- a stream bound to a property that fails, or one handed to a component as an input

Without a boundary, each of these leaves the last thing drawn on the screen, with nothing to say that it stopped.

`onError` still hears every failure, so your [error reports](/tooling/reporting-errors) do not change when you add a boundary.

## The fallback

`fallback` is a function that returns what to draw. It receives:

| Field   | What it is                                                                                   |
| ------- | -------------------------------------------------------------------------------------------- |
| `error` | What was thrown, or what the stream failed with                                              |
| `retry` | Builds the children again from nothing: bodies run anew, and streams are subscribed to again |

If the children fail again, the fallback is drawn again with the new error. New children from the parent wait for `retry` too.

The fallback takes the children's place in the parent's layout. A boundary adds no box of its own, so adding one moves nothing.

## Boundaries inside boundaries

The nearest boundary around a failure takes it. Give a screen one boundary and its riskier panels their own, and only what broke is replaced. A fallback that fails while it is drawn goes to the boundary outside it. With none outside, nothing is drawn there.

## Limits

- **A listener that throws is not taken.** The tree is whole, so the [error is reported](/structure/errors-and-the-overlay#in-an-event-listener) and the screen stays. Catch it in the handler if the person should see something.
- **A modifier that throws is not taken.** It is detached and its node is still drawn.
- **An overlay is not inside the boundary that opened it.** A dialog or a menu is drawn at the root of the app, so give its content a boundary of its own.
- **`onMount` and `ctx.effect` are not covered.** What throws there is reported from the way in that ran it.

## Next

[Errors and the overlay](/structure/errors-and-the-overlay): where every other exception is caught, and what each kind costs the running app.
