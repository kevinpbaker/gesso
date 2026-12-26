---
'gesso-devtools': minor
'gesso-vite-plugin': minor
'create-gesso-app': minor
'gesso-framework': minor
---

The devtools panel opens inside your app while you develop it. Press `Alt+Shift+D`, or the button in the corner, and the node tree, a node's report, the streams, the workers' consoles and the frame profiler open beside the app, which gets smaller to make room. Before, the panel had to be put on the page by hand, or loaded as an extension built from the repository, and a desktop window could not have the extension at all.

- **With `gesso-vite-plugin`** there is nothing to add: a dev server puts the panel in the page of a project that has `gesso-devtools` installed. `gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } })` changes the corner and the key, and `devtools: false` leaves it out. A browser that a test drives has no button.
- **In a desktop window** made from the Electrobun template, `hutch run dev` and `hutch run start` have it. An app you already have needs `gesso-devtools`, a few lines in its view and `--mode development` on two scripts; [the devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel#in-a-desktop-window) has them.
- **Anywhere else**, `mountDevtools(app)` from `gesso-devtools` is the one call.

A production build has no trace of it. The panel in the page listens to nothing from outside the page; only `connectDevtools`, which the Chrome extension needs, still does.

The frame profiler also says how often the display refreshes, beside the frames the app drew. `createApp` and `createSyncApp` apps say which `element` they are mounted in.
