---
description: The Gesso panel, opened inside your app while you develop it with a button or Alt+Shift+D, or in Chrome devtools. The node tree, a node's report, live streams, the workers' consoles, the frame profiler and the action log in one place.
---

# The devtools panel

The other tools sit in a corner of the canvas, because they must not
change the size of what they describe. That leaves out the view you
reach for first in the DOM: a tree of everything on screen, beside a
report on the node you picked. The devtools panel is that view. It opens
beside the app, in the app's own page or window, and there is a Chrome
extension that shows the same panel in a devtools tab.

## Open it

Run the dev server and press `Alt+Shift+D`, or the button in the bottom
left corner. The panel opens along the bottom of the window. An app that
fills the window gets smaller to make room, so nothing you are looking at
is covered. Drag the panel's edge to resize it, press **Dock** to move it
to the right, and press the key again to close it. It stays open, where
you left it, when the page reloads.

There is nothing to add to an app made with `create-gesso-app`.
[The Vite plugin](/tooling/vite-plugin) puts the panel in the page of any
project that has `gesso-devtools` installed, in a dev server only.
A build has none of it: no button, no key and no code.

```ts
// vite.config.ts
gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } });
gesso({ devtools: { button: false } }); // The key alone.
gesso({ devtools: false }); // Neither.
```

A browser that a test drives has no button, so your screenshots are of
the app. The key works there.

### In a desktop window

A window made from the Electrobun template has the panel under
`hutch run dev` and `hutch run start`, by the same key and button. A
desktop window loads a built page and not a dev server's, so the template
asks for the panel itself, in `src/view/main.ts`:

```ts
if (import.meta.env.MODE === 'development') {
  void import('gesso-devtools').then(({ mountDevtools }) => mountDevtools(shell));
}
```

Those two scripts build the page with `vite build --mode development`.
`hutch run build` names no mode, so Vite writes `production` in that
condition and leaves the branch and the package out of the build you
ship. To add the panel to a desktop app you already have, add
`gesso-devtools` to its `devDependencies`, those lines after
`shell.mount(host)`, and `--mode development` to the `vite build` of its
`start` and `dev` scripts, and to no other script. A minified build
gives your components names like `Hi`, so the template's `vite.config.ts`
also sets `minify: mode !== 'development'`.

### Without the plugin

`mountDevtools(app)` is the whole of it, called from code your
production build leaves out:

```ts
if (import.meta.env.DEV) {
  const { mountDevtools } = await import('gesso-devtools');
  mountDevtools(app);
}
```

It returns `open()`, `close()` and `dispose()`. Several apps on one page
share one panel, which lists them in a picker.

## What it shows

| Tab     | What it shows                                                                                                                                       |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree    | Every node, with the component that rendered it and a text node's text. Hover a row to outline the node on the canvas; click to select it           |
| Streams | Live subscriptions per component, so a count that keeps growing shows a leak. **Mark** takes the counts as they are, and later rows show the change |
| Console | `console.*` from the render worker and the application worker in one log, with the thread named, and every error the shell heard                    |
| Frames  | [The frame profiler](/tooling/frames-and-phases), docked                                                                                            |
| Actions | [The action log](/tooling/the-action-log)'s entries, when [the app records one](/tooling/the-action-log#wire-it-up)                                 |

Beside the tree is the selected node's report, the one
[the inspector](/tooling/inspecting-a-node) prints, kept fresh as the
node changes. The toolbar has three toggles:

| Toggle         | What it does                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Inspect layout | Turns on the layout inspector. Hovering the canvas then shows the node under the pointer in the tree                                            |
| Pick           | A click on the canvas selects the node under it. The click does not reach the app                                                               |
| Marks          | Names the frame phases and channel traffic in the browser's own performance recording. Off by default, so a frame nobody profiles costs nothing |

## In Chrome devtools

The extension shows the same panel in a tab of the browser's devtools.
It reaches the page from outside, so the app has to let it in, with one
call after the app is created:

<<< @/src/examples/DevtoolsSetup.ts#connect

`connectDevtools` registers the app with a hook kept on the window, and
installs the transport the extension reaches the page through: messages
posted to the window. Anything that can post one to the page can use it
too, a frame from another site included, so call it in development only.
The panel in the page needs none of this and adds no such listener.
Call the function it returns when you dispose the app.

**Pick** needs the page's help, because the click must be taken before
the app sees it, and only the page has it in time. `createNodePicker`
takes clicks over the element the app is in, and pins the node the
inspector last reported:

<<< @/src/examples/DevtoolsSetup.ts#app

The extension is in the repository at `apps/devtools-extension`. Build
it, then load its `dist` folder unpacked from `chrome://extensions`
with developer mode on. Reload any tab that was open before you
installed it: Chrome does not inject a content script into a page that
loaded first. Open devtools on a page that called `connectDevtools` and
choose the Gesso tab. The panel follows the devtools window's light or
dark theme, not the system's.

## Edit a property

Click a property's value in the report, type a new one and press Enter.
The panel writes it to the node through the graph, like any other
write, and the report that comes back shows what the node now holds.
The text is read as JSON when it parses, else as a string. Escape
cancels, and an empty value removes the property, which lets an
inherited value through again.

**This edits the tree, not your code.** A bound property is overwritten
by its stream's next value, and a value the element declares comes back
when the component rebuilds. Use it to try a value, then write the one
that works into the source.

## In a pane of your own

`mountDevtools` docks the panel to the window. To put it somewhere else,
mount it over a pair of ports. This is how the playground shows it under
the preview:

```ts
import { createDirectPorts, getDevtoolsHook, mountDevtoolsPanel } from 'gesso-devtools';

const { page, panel } = createDirectPorts();
const detach = getDevtoolsHook().attach(page);
const mounted = mountDevtoolsPanel(paneElement, panel, { theme: 'dark' });
// When the pane closes:
mounted.dispose();
detach();
```

`theme` is `light`, `dark` or `auto`, the default, which follows the
viewer's `prefers-color-scheme`. The panel cannot tell where it is, so it
shows the same thing in a pane, docked and in the extension.

## How it reaches the tree

The panel asks and the runtime answers, in the render worker where the
tree is. `DevtoolsRequest` and `DevtoolsEvent` in `gesso-framework` are
the whole vocabulary: the tree, a node's report, an outline, a property
write, frames, the consoles. Only plain data crosses. A worker app
carries the messages over the render worker protocol, and a
single-thread app answers them directly.

## Limits

- **A selection follows a position.** Node ids are positional, so a
  list that reorders under the selected row can put a different node
  there. The report always says what the node is now.
- **The Actions tab needs an action log.** The panel shows one, and does
  not make one: recording a channel is
  [a few lines in the render worker](/tooling/the-action-log#wire-it-up).
- **The Console tab starts when the panel opens.** What a worker logged
  before that is in the browser's console.
- **The Actions tab reads only.** Going back to a step needs the log on
  the same thread; use `mountActionLogPanel` in the page for that.
- **The Console tab is empty for a single-thread app.** The page's own
  console already has everything.

## Next

[The Vite plugin](/tooling/vite-plugin): the dev server setup that
wires the error overlay and the workers for you.
