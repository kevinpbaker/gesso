---
description: Give a route a function that loads its screen, so an app starts without the screens nobody has opened, with a waiting screen, a retry and a way to load ahead.
---

# Screens on demand

A render worker loads all of its code before it draws anything, so every screen you add makes every start slower. Give a [route](/structure/routing) `load` in place of `component`, and its screen is fetched the first time someone opens it.

Juniper Ceramics opens on Today. The stocktake is a file of its own, fetched when you press it:

<LiveExample id="screensondemand" height="280" />

<<< @/src/examples/ScreensOnDemandExample.tsx#routes

## Loading the screen

`load` returns a promise of the screen. `import()` is what puts the file in a chunk of its own, and the module's default export is the screen. To use a named export, pick it:

```tsx
load: () => import('./Stocktake').then(module => module.Stocktake);
```

Import the screen only this way. One ordinary `import` of the same file, from anywhere the worker starts with, puts it back in the first download.

`load` runs once. The screen is kept for every later visit, and is then drawn in the frame the url changes, like any other. A [guard](/structure/routing#guards-and-unmatched-urls) runs first, so a screen that is refused is never fetched.

The [Vite plugin](/tooling/vite-plugin) builds the worker so that `import()` splits it. In one measured app, a screen with a data grid and a rich text editor added 5 kB gzipped to the first download with `load`, and 80 kB with `component`.

## While it loads, and when it fails

| Option    | What it draws in the screen's place                                                             |
| --------- | ----------------------------------------------------------------------------------------------- |
| `pending` | A component, until the screen is here. Without one, nothing is drawn there                      |
| `failed`  | What a function of `{ error, retry }` returns, when the screen does not load or its body throws |

`failed` is the `fallback` of an [error boundary](/structure/error-boundaries) around the screen, and `retry` calls `load` again. Without `failed`, the nearest boundary around the `RouterOutlet` takes the failure. Either way `onError` hears it as `build`, with the route's path in the message. A failure is not kept, so leaving the route and coming back tries again too.

To give every route the same two, spread them:

```tsx
const onDemand = { pending: OpeningScreen, failed: ({ retry }) => <ScreenProblem onRetry={retry} /> };

const Stocktake = route({ ...onDemand, path: '/stocktake', load: () => import('./StocktakeScreen') });
```

## Layouts

A layout can load on demand, and so can the routes inside it. Opening `/orders/4999` fetches the layout and the order at the same time, not one after the other. Once the layout is here it stays, and `pending` for the next order is drawn in its outlet.

## Loading ahead

`preload(route)` on `RouterService` fetches a route's screen, and its layouts, before anyone goes there. Call it when the pointer reaches a link, or once the first screen is up:

```tsx
ctx.onMount(() => void router.preload(Stocktake));
```

It never rejects: a failure is drawn when the route is opened, after another try.

In a test, preload the screen first. A real `import()` takes longer than `settle()` waits:

<<< @/src/examples/ScreensOnDemandExample.spec.ts#preload-spec

## Limits

- **Some browsers remember a failed import.** They answer `retry` with the same failure until the page is reloaded. Firefox tries again from version 155. Safari's fix landed in August 2026, and Chrome's was behind a flag that September.
- **`pending` is drawn at once.** A screen that arrives in 20 ms still shows it for a frame or two. Preload the screens people open most.
- **A new release can remove the old files.** Someone with yesterday's page open then fails to load a screen they have not opened. Keep the last release's files on the server for a while.

## Next

[Error boundaries](/structure/error-boundaries): the same fallback and retry for any part of a screen.
