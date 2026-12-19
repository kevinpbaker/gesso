---
description: Replace the screen with new code when you save, while services, channel data, scroll positions and focus carry on.
---

# Hot module replacement

When you save a component, Gesso throws the tree away and builds a new
one from the new code. Nothing you would miss is in the tree: services,
channel data, the canvas and the focus manager belong to the runtime,
and the parts of the tree that did not change keep their state and
their scroll positions. A component's function runs once, so there is
no re-render to push new code into: a rebuild is the replacement.

## The plugin writes it for you

With [`gesso-vite-plugin`](/tooling/vite-plugin) in the config, the
render worker entry stays as you wrote it, and the plugin adds the
wiring in development:

```ts
// RenderWorker.ts, and nothing else
renderRoot(PackingScreen).useService(PackingQueue);
```

The rest of this page is what that wiring does, and the one thing it
cannot do for you.

## The two lines, if you write them

The framework imports no bundler. It offers `reload`, and the entry
asks its own HMR client for the new module:

<<< @/src/examples/HotReloadEntry.ts#entry

`import.meta.hot.accept` must be at the top level of the module,
because a bundler reads it statically to find the boundary.
`createSyncApp(Root)` and `GessoApp` have the same `reload`, so the
single-thread configuration is the same.

## Hand over the services the module defines

A service registry is keyed by the class object. Saving a module makes
a **new** class object, so a component from the new module asks for a
class the registry has never seen, while the old class sits in it
under the same name:

```text
Service 'PackingQueue' is not registered. Registered services: AnimationService, …, PackingQueue, …. A different class of that name is registered, which usually means the module defining it was hot-replaced. Pass the replacement to reload() so the registry can adopt it.
```

Pass the new classes as the second argument to `reload`, and the
registry adopts them and keeps the instances it already has:

<<< @/src/examples/HotReloadApp.tsx#service

A service from a module the save did not touch keeps its class object,
and needs no mention. The plugin hands over the module the root came
from and the module of each `useService` class, and keeps the entry's
imports at the version the rest of the app imports, so a reload never
loads a service twice.

**The instance keeps its old behaviour.** It was built from the old
class, so its methods are the old code. A change to a service's own
methods needs a full page reload. State survives; behaviour does not.

## What survives

The root node is the same object across a reload, because the builder
reconciles the new tree against the old one. Input routing, the focus
scopes, the touch scroller and every listener on the root stay valid.

|                                                 | What happens                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------------- |
| A component whose function or class is the same | Keeps its host and its `internalState`                                        |
| A component from the saved module               | Disposed and mounted again; its own state is lost                             |
| A scroll offset on a container that survived    | Kept, because the node is kept                                                |
| Channel data                                    | Untouched: the replica is never rebuilt, so its cells still hold their values |
| A service you handed over                       | The instance is kept, with its old methods                                    |
| The field that had focus                        | Focused again, with the caret where it was                                    |

So saving one module rebuilds that part of the screen and leaves the
rest of it as it was. The spec beside the example checks both rows
that matter: with `PackingQueue` handed over, "Packed today" keeps its
count across the reload, and "Labels printed", which is the replaced
component's own state, starts again from zero.

The caret's place is read before the tree goes and put back on the
frame that lays the new tree out, after `autoFocus` has run, so a form
half filled in keeps its focus and `autoFocus` does not fire again. A
field that the edit removed leaves nothing focused.

## When the page reloads instead

A bundler passes an update up the import graph until it finds a module
that accepts it, and reloads the page if none does. A module reached
only from the render worker's entry is replaced. A module that the
main thread imports too, for example to mount the same root
single-threaded for comparison, reloads the page, because the main
thread accepts nothing.

The plugin knows both ends of the graph, so when a save is about to
reload for that reason it says which file and why, once per file, in
the dev server's output:

```text
[gesso] src/App.tsx is imported by the main thread as well as by the
render worker, so saving it reloads the page instead of replacing the
tree. Reach it only from the render worker's own graph to get hot
replacement back.
```

`gesso({ diagnostics: false })` turns the warning off.

A change to a route table also reloads the page. `useRoutes` is read
once, when the runtime is built, and a tree rebuilt around the old
routes would look as if it had worked.

## Limits

- **A reload is not free.** It builds and lays out a new tree, and on a
  large screen that is a visible frame.
- **A reload during a drag or an animation is untested.** Nothing
  covers what a tree replaced under a running gesture should do.
- **Text being edited is not kept,** only the focus and the caret. The
  field holds what the new tree builds it with.

## Next

[Reporting errors](/tooling/reporting-errors): what a shipped app does
with the failures the overlay shows you in development.
