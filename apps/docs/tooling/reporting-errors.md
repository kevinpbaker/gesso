---
description: Send every failure a shipped Gesso app hears to your error service, with the right source, a mapped stack, and no repeats.
---

# Reporting errors in production

A shipped Gesso app hears every failure the render worker reports in
one place: the `onError` option of `createApp`. Give it a reporter that
sends each failure to your error service. The
[error overlay](/structure/errors-and-the-overlay) is for development
only; in a dev server [the plugin](/tooling/vite-plugin) calls the
overlay and then your reporter, so the same code runs in both.

<<< @/src/examples/ErrorReporterExample.tsx#reporter

```ts
createApp({ onError: createErrorReporter(sendToErrorService, BUILD_ID) }).mount('#app');
```

The spec beside the reporter presses a button whose handler throws, twice,
and checks what reached the error service:

<<< @/src/examples/ErrorReporterExample.spec.ts#receives

## What `onError` receives

```ts
onError?: (message: string, stack: string | undefined, source: RuntimeErrorSource) => void;
```

`RuntimeErrorSource` is exported from `gesso-framework`.

- **`message`** is the error's message. For a listener it also names
  the event and the node: `No label printer is connected. (listener:
click on Button "Print slip")`.
- **`stack`** is a string, not an `Error`. The failure happened on
  another thread, and only what the engine wrote crossed the barrier.
  The `Error` object, with its `cause`, stayed in the worker.
- **`source`** says what is broken now, which matters more than what
  threw. It is one of `listener`, `message`, `build`, `frame`, `uncaught`,
  `renderer` or `channel`; the
  [seven error sources](/reference/render-worker-protocol#error-sources)
  say what each one costs the running app.

This is the only place to take a report from. No `window.onerror` on the
page hears a render worker's exception for you, and the one copy a
browser passes to the page arrives with no stack and no source.

To report from inside the render worker instead, for example to send
the report with a `fetch` from there,
`renderRoot(App).onError(error => ...)` hears the same errors, each as
one object with `message`, `stack` and `source`.

## What to alert on

- **`renderer` and `uncaught` are worth waking somebody for.** The first
  means nothing is painting, so the person sees a picture that is no
  longer true. The second can mean a worker that never started. The
  reporter above marks both `urgent`.
- **A `frame` that repeats every frame** is a bug the person can see,
  so alert on its rate, not on one report.
- **A `build` report** means a part of the screen is missing or
  [out of date](#when-a-value-stops-updating), and nothing the person
  sees says so.
- **A `listener` or a `channel` report** is a bug like any other: one
  handler did not run, or data stopped arriving.

## Give the stack frames somewhere to land

A stack from a production bundle names a minified chunk and a
five-figure line number, which is useless without its source map. Every
`gesso-*` package ships its maps beside its `dist`, and your build
should make its own:

```ts
export default defineConfig({
  plugins: [gesso()],
  build: { sourcemap: true }
});
```

Serve the maps or upload them to your error service; either way they
must exist, because nobody can make them again afterwards.

A frame inside a `gesso-*` package is two maps deep. Your bundler's map
takes it to the package's `dist/index.js`, and only the package's own
map takes it on to the TypeScript, because a bundler's map does not
chain to the maps its dependencies ship. The overlay follows both. Your
error service has to as well, or it stops at the `dist` file.

## What a reporter must not do

- **Do not throw.** `onError` runs in the shell's message handler, so a
  throw there is a second error, on the main thread, that nothing
  reports. The runtime has already decided what the failure costs, and
  for most sources it kept the app running on purpose.
- **Do not send every repeat.** An error thrown every frame arrives
  every frame. Keep one report per message and stack, as the reporter
  above and the overlay both do.
- **Do not draw the overlay.** It fetches source maps, keeps every
  error of the session and covers the app. A person using a shipped app
  needs whatever your product says when something goes wrong.

## When a value stops updating

A binding whose stream errors ends there. The node keeps the last value
it had, so the screen shows a number that is no longer true. The failure
reaches `onError` as `build`, and so does a modifier that throws in
`attach`, `update` or `detach`. The message names the part and the node:
`The till is offline. (binding: text on text root:0:0:0)`.

[Errors and the overlay](/structure/errors-and-the-overlay#in-a-part-of-the-tree)
shows how to have the screen say so as well. Before 0.13, these two
failures reached only the render worker's console.

## Next

[create-gesso-app](/tooling/create-gesso-app): start a new project
with all of this already wired.
