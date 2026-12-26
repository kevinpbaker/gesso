# gesso-devtools

See what a Gesso application is doing, and what it threw.

```bash
npm install --save-dev gesso-devtools
```

## The error overlay

A canvas application that throws leaves its last good frame on screen, looking exactly like one that works. This draws the failure over it:

```ts
import { mountErrorOverlay } from 'gesso-devtools';

createApp({ onError: mountErrorOverlay(document.body) }).mount('#app');
```

`mountErrorOverlay(host)` returns a `report` matching `WorkerAppOptions.onError`, so wiring it is one line. It names which of five sources the failure came from and decodes the source maps of the scripts the stack names, so a frame points at the file somebody wrote rather than at a bundled line and column.

## The devtools panel

In a dev server with `gesso-vite-plugin`, press `Alt+Shift+D` or the button in the corner: the panel opens beside the app, with nothing to wire. A build has none of it. Without the plugin, one call does the same:

```ts
if (import.meta.env.DEV) {
  const { mountDevtools } = await import('gesso-devtools');
  mountDevtools(app);
}
```

It shows:

- **Tree** -- every node with its owners, and a node's report: props with their sources, `listens`, `beneath`, and the layout explanation
- **Streams** -- live subscriptions per component, so one that leaks shows
- **Frames** -- where a frame's milliseconds went, by phase, and the rate the display could show
- **Actions** -- what crossed the barrier, with the cause that started it
- **Console** -- `console.*` from the render and application workers, with the thread named

The same panel is a tab in Chrome's devtools with the repository's extension, for a page that calls `connectDevtools(app)`. The inspector, the profiler and the action log also mount one at a time, over the canvas.

## Documentation

[Devtools](https://gesso-docs.vercel.app/tooling/devtools) | [The devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel) | [Errors and the overlay](https://gesso-docs.vercel.app/structure/errors-and-the-overlay) | [Frames and phases](https://gesso-docs.vercel.app/tooling/frames-and-phases)

MIT (c) Kevin Baker
