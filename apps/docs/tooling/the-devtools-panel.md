---
description: The Gesso panel in Chrome devtools, and the same panel as a pane in your page. The node tree, a node's report, live streams, the workers' consoles, the frame profiler and the action log in one place.
---

# The devtools panel

The other tools sit in a corner of the canvas, because they must not
change the size of what they describe. That leaves out the view you
reach for first in the DOM: a tree of everything on screen, beside a
report on the node you picked. The devtools panel is that view. It
lives outside the page, in a Chrome devtools tab or in a pane of your
own, so it can be as tall as it needs and take the pointer.

## What it shows

| Tab     | What it shows                                                                                                                                       |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree    | Every node, with the component that rendered it and a text node's text. Hover a row to outline the node on the canvas; click to select it           |
| Streams | Live subscriptions per component, so a count that keeps growing shows a leak. **Mark** takes the counts as they are, and later rows show the change |
| Console | `console.*` from the render worker and the application worker in one log, with the thread named, and every error the shell heard                    |
| Frames  | [The frame profiler](/tooling/frames-and-phases), docked                                                                                            |
| Actions | [The action log](/tooling/the-action-log)'s entries, when the app passed one to `connectDevtools`                                                   |

Beside the tree is the selected node's report, the one
[the inspector](/tooling/inspecting-a-node) prints, kept fresh as the
node changes. The toolbar has three toggles:

| Toggle         | What it does                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Inspect layout | Turns on the layout inspector. Hovering the canvas then shows the node under the pointer in the tree                                            |
| Pick           | A click on the canvas selects the node under it. The click does not reach the app                                                               |
| Marks          | Names the frame phases and channel traffic in the browser's own performance recording. Off by default, so a frame nobody profiles costs nothing |

## Connect the app

One call, after the app is created:

<<< @/src/examples/DevtoolsSetup.ts#connect

`connectDevtools` registers the app with a hook kept on the window, and
installs the transport the extension reaches the page through. Several
apps on one page share the hook, and the panel lists them in a picker.
Call the function it returns when you dispose the app.

**Pick** needs the page's help, because the click must be taken before
the app sees it, and only the page has it in time. `createNodePicker`
takes clicks over the element the app is in, and pins the node the
inspector last reported:

<<< @/src/examples/DevtoolsSetup.ts#app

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

## In Chrome

The extension is in the repository at `apps/devtools-extension`. Build
it, then load its `dist` folder unpacked from `chrome://extensions`
with developer mode on. Reload any tab that was open before you
installed it: Chrome does not inject a content script into a page that
loaded first. Open devtools on a page that called `connectDevtools` and
choose the Gesso tab. The panel follows the devtools window's light or
dark theme, not the system's.

## In your own page

The same panel mounts anywhere, over a pair of ports. This is how the
playground shows it in a pane under the preview:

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
viewer's `prefers-color-scheme`. The panel cannot tell a pane from the
extension, so both show the same thing.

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
- **The Actions tab reads only.** Going back to a step needs the log on
  the same thread; use `mountActionLogPanel` in the page for that.
- **The Console tab is empty for a single-thread app.** The page's own
  console already has everything.

## Next

[The Vite plugin](/tooling/vite-plugin): the dev server setup that
wires the error overlay and the workers for you.
