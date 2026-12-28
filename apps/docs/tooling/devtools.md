---
description: Turn on the tools in gesso-devtools (the error overlay, the node inspector, the frame profiler, the action log and the devtools panel) and keep them out of a production build.
---

# Devtools

A canvas app hides from the browser's own tools. The elements panel
shows one `<canvas>`, a render worker's console is not the page's, and
an exception can leave the last good frame on screen as if nothing
happened. `gesso-devtools` answers the questions the browser's tools
would have answered.

| Tool           | The question it answers                                            | Page                                                        |
| -------------- | ------------------------------------------------------------------ | ----------------------------------------------------------- |
| Error overlay  | What threw, where, and what it cost the running app                | [Errors and the overlay](/structure/errors-and-the-overlay) |
| Node inspector | What is under the pointer, and who decided each of its values      | [Inspecting a node](/tooling/inspecting-a-node)             |
| Frame profiler | Where the last three seconds of frames went                        | [Frames and phases](/tooling/frames-and-phases)             |
| Action log     | What crossed each channel, and what the screen showed at each step | [The action log](/tooling/the-action-log)                   |
| Devtools panel | All of it, plus the node tree, beside the running app              | [The devtools panel](/tooling/the-devtools-panel)           |

## Open the panel

In a dev server, press `Alt+Shift+D` or the button in the bottom left
corner. [The Vite plugin](/tooling/vite-plugin) puts the panel in the
page, and the error overlay with it, so an app made with
`create-gesso-app` has both and wires nothing. A window opened with
`hutch run dev` has the panel too.
[The devtools panel](/tooling/the-devtools-panel) is what it shows.

The rest of this page is for placing a tool by itself.

## Turn one on by hand

Each tool is a function that takes the element the app is mounted in.
Nothing in the framework knows the tools exist, so an app that never
calls them does not include them.

<<< @/src/examples/DevtoolsSetup.ts#panels

Each returns a handle with `dispose()`, and each is fed from the app it
watches:

<<< @/src/examples/DevtoolsSetup.ts#app

The report, the frame metrics and the errors are built in the render
worker and cross to the page as plain data. The panels show or hide
from code:

<<< @/src/examples/DevtoolsSetup.ts#toggles

`app.setInspector(true)` also turns on the layout engine's measure
trace, which the inspector draws as a heatmap, so leave it off when you
are not looking.

## Wire the error overlay first

The overlay is the one tool that is useful without being switched on.
A worker's uncaught exception reaches nothing by default: the frame
that threw was started by a timer, so no message handler catches it,
and it lands in a console the page does not show.

<<< @/src/examples/DevtoolsSetup.ts#overlay

`errors.report` has the shape `createApp` wants for `onError`.
`captureWindowErrors()` adds the main thread's own uncaught errors and
returns the function that stops it. With
[the Vite plugin](/tooling/vite-plugin) you need neither line: it wires
the overlay in the dev server for you.

## They are DOM, over the canvas

The overlay, the inspector, the profiler and the action log are each an
element in a shadow root, added to the element the app is mounted in.
None is drawn into the scene. A panel drawn in the scene would take
part in layout, show up in the inspector's own heatmap, and add its own
repaints to the profiler, so the tools would measure themselves.

They sit over the app's element, not the viewport, because a Gesso app
need not be the whole page: this site has several on one page.

The inspector and the profiler take no pointer events. You hover the
canvas under them, and a panel that took the pointer would hide what it
exists to show. The action log takes clicks, because clicking a step is
how you use it. The devtools panel makes room for itself beside the app.

## Keep them out of a production build

The profiler keeps a few seconds of frames, the action log keeps the
last 200 commands and their patches, and the inspector turns on a trace the layout engine
otherwise skips. Load them only in development:

```ts
if (import.meta.env.DEV) {
  const { mountErrorOverlay } = await import('gesso-devtools');
  // ...
}
```

A dynamic import in a `DEV` branch leaves the package out of the
production bundle. The Vite plugin goes further for the overlay and the
panel: it writes them in a dev server and never in a build.
A shipped app sends its failures to [its own reporter](/tooling/reporting-errors).

## What they cannot do

The in-page tools read; none of them changes the running app. The
inspector reports a node and cannot edit it. The action log puts the
view back to an earlier step but cannot rewind the state behind it. The
profiler measures phases and does not sample a stack. The devtools
panel can write a property on a node you pick, and each page says
where its tool stops.

## Next

[Inspecting a node](/tooling/inspecting-a-node): what a node is, and
who decided each of its values.
