---
description: Move an application from Gesso 0.13 to 0.14, with the types that changed, the behaviour to check and what an existing desktop app can take.
---

# Upgrading to 0.14

No public name was removed in 0.14, and most applications need only the new version numbers. You may have code to change if you wrap a grid, answer native requests yourself, or used what `send` returned. Text that holds tabs or soft hyphens is laid out differently.

Coming from 0.12 or earlier, do [upgrading to 0.13](/guide/upgrading-to-0-13) first. A desktop app has two edits there that matter, and one of them closes an open agent server.

## Change the versions

The packages are 0.x, so `^0.13.0` never moves to 0.14 on its own. Set every `gesso-*` package in `package.json` to the same range, then install:

```json
{
  "dependencies": {
    "gesso-components": "^0.14.0",
    "gesso-core": "^0.14.0",
    "gesso-framework": "^0.14.0"
  },
  "devDependencies": {
    "gesso-devtools": "^0.14.0",
    "gesso-vite-plugin": "^0.14.0"
  }
}
```

Do the same for `gesso-electrobun`, `gesso-react`, `gesso-sync` and `gesso-testing` if you use them. They are released together, and the page and the render worker have to run the same version.

## Code that stops compiling

### A promise read from `send`

`send` never waited for a command, but its type said it did when the command was declared to return a promise. It is typed as returning nothing now. Where you want the answer, use `request`, which does wait and rejects when the command fails:

```diff
-notes.send.save(draft).then(showSaved);
+notes.request.save(draft).then(showSaved, showProblem);
```

`await notes.send.save(draft)` still compiles, and still waits for nothing. Search for it and change it too. [Asking how a command ended](/structure/channels-and-the-barrier#request) has the rest.

### A component that wraps a grid

`rowCount` and `getValue` on `DataGridProps`, and `rows` on `DataTableProps`, are optional, because a grid can take a `source` in their place. Passing them is the same as before. Code that reads them from the props type has to allow for their absence:

```diff
-const firstName = (props: DataGridProps) => props.getValue(0, 'name');
+const firstName = (props: DataGridProps) => props.getValue?.(0, 'name') ?? '';
```

### A native host of your own

A `NativeHost` you wrote is asked for six more things: `save`, `print`, `showInFolder`, `badge`, `stageFiles` and `dragFiles`. Answer the ones you do not support:

```diff
 switch (request.op) {
   // the other requests as before
+  case 'save':
+  case 'print':
+  case 'showInFolder':
+  case 'badge':
+  case 'stageFiles':
+  case 'dragFiles':
+    return nativeUnsupported('Not in this application.');
 }
```

`NativeCapabilities` has four more fields: `saveDialog`, `showInFolder`, `badge` and `dragFiles`. Start from `NO_NATIVE_CAPABILITIES` and set only what you have, and the next one will not stop your build:

```ts
const capabilities: NativeCapabilities = { ...NO_NATIVE_CAPABILITIES, notifications: true };
```

### Less common

- **A full translation of the components' own words.** `componentMessages` has new ids, for the code editor, the dock layout and grouped rows. A catalog held to `Translations<ComponentMessages>` needs them. Hold it to `Partial<Translations<ComponentMessages>>`, and an id you leave out is said in English.
- **An interface that extends `RouteOptions`.** It is a type now, because a route has either a `component` or a `load`. Write `type StaffRoute = RouteOptions<string> & { icon: string }`.
- **A `switch` over every message on a channel's port.** `ChannelHostMessage` has a new member, `channel:answer`.
- **A `switch` over every `UiSemanticsAction`.** `reveal`, `increment`, `decrement`, `scroll` and `key` are new.
- **A stand-in for one of Gesso's own objects**, usually a fake in a test. `DesktopWindowsView` has `window`, `DesktopWindowsCommands` has `minimizeThis` and `toggleMaximizeThis`, `DesktopApp` has `show`, `restoreWindows` and `setBadge`, `DesktopWindowHandle` has `location`, `state`, `minimize` and `toggleMaximize`, `RemoteChannelHost` has `ping`, `VirtualList` has `toTop`, and `DevtoolsHook` has `listen`.

## Behaviour to check

These compile as they are and act differently.

| What                                                | In 0.13                                    | In 0.14                                                                                                       |
| --------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| A tab in a `<text>` or a field                      | One space wide                             | Reaches the next [tab stop](/guide/text#tab-stops), every 8 spaces or every `tabSize`                         |
| A soft hyphen (`U+00AD`) in a text                  | Did nothing                                | A place the word may break; `hyphens="none"` keeps the old way                                                |
| A `TextArea`, or a field with `spellCheck`          | Checked, with no marks to see              | Shows the browser's [spelling marks](/interaction/text-editing-and-ime#spelling) while it is edited           |
| An `async` command that rejects after a `send`      | An unhandled rejection in its worker       | Reaches `onError` as `channel`                                                                                |
| A stream that fails as a component's input          | An uncaught error, naming no component     | Reaches `onError` as `build`                                                                                  |
| A `DataGrid` or `LazySheet` whose rows fall to none | Went on drawing its last rows              | Shows its header and no rows                                                                                  |
| The first SVG file an app shows                     | Drawn by code every app had already loaded | Loads that code beside the file                                                                               |
| Space in a focused `textInput` surface that scrolls | Scrolled it by a page                      | Is typed into it                                                                                              |
| A screen reader in something that scrolls           | Stopped at what was mounted                | [Scrolls it](/access/the-mirror#elements-that-scroll) as it reads                                             |
| A dev server with `gesso-vite-plugin`               | No panel in the page                       | A devtools button in the corner, and `Alt+Shift+D`, if `gesso-devtools` is installed                          |
| A desktop window on macOS or Linux                  | Held near 60 frames a second               | Draws at its display's own rate when `createDesktopApp` is given `ffi`, except with NVIDIA's own Linux driver |

### Text that lines up with tabs

Text pasted from a spreadsheet or a log often holds tabs, and now takes more room. Set `tabSize` where 8 spaces is too wide. If you put a tab where you meant a space, replace it.

### Fields that show spelling marks

Only the field being edited has them, and only while its text is in one font and weight. A `TextArea` for code, names or ids reads better without: give it `spellCheck={false}`.

### Tests

- **Pictures.** `settle()` in `gesso-testing` waits for the code that draws SVG files. A test that waits for a picture some other way may look too early.
- **The accessibility tree.** Something that scrolls and has no role and no label is a record in it now, without either. A test that counts records, or compares the whole tree, finds more.
- **`onSemantics`.** `boxes` no longer has what only scrolled. Take each container's place from `scrolls`, and add `scrolled` to a box to get one that a scroll does not change. [What a frame sends](/access/the-mirror#what-a-frame-sends) has both.
- **Presses by coordinates.** `withGesso` lets [ordinary Playwright code](/guide/browser-tests) press the canvas instead.

### The devtools button

A browser that a test drives has no button. To leave the panel out for everyone, pass `devtools: false` to the plugin. A production build has none of it.

## An existing desktop app

A project made with `create-gesso-app --template electrobun` keeps the code it was made with. Nothing here is required, and each is a few lines to copy. The first two are worth taking before you ship:

| To get                                       | Do this                                                                                                                                         |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Bun in place of Cottontail                   | Change two settings in `electrobun.config.ts`: [the runtime](/structure/gesso-on-electrobun#the-runtime)                                        |
| Windows and state back after a crash         | Return `reload` and add `rememberSession`: [coming back from a crash](/structure/desktop-windows#coming-back-from-a-crash)                      |
| Windows that open where they were left       | Add `rememberWindows`: [where they were left](/structure/desktop-windows#windows-that-open-where-they-were-left)                                |
| The system's save dialog                     | Give `electrobunNative` a `writeFile` and `ffi`: [saving a file](/structure/desktop-platform#saving-a-file)                                     |
| Files dragged out of a window                | Give `electrobunNative` `ffi`: [files dragged out](/structure/desktop-platform#files-dragged-out-of-the-window)                                 |
| Devtools in the window                       | Add `gesso-devtools`, a few lines in the view and a flag on two scripts: [in a desktop window](/tooling/the-devtools-panel#in-a-desktop-window) |
| A tray icon, a badge or a title bar you draw | [The platform in a desktop window](/structure/desktop-platform)                                                                                 |

Electrobun calls Cottontail experimental, and from this version Gesso's desktop check opens the template on Bun only.

If you call `drawAtDisplayRate` yourself, you can take the call out. `createDesktopApp` does it for every window.

## Check the upgrade

1. Run your typecheck. It finds everything under [code that stops compiling](#code-that-stops-compiling), except an `await` on `send`.
2. Search your code for `await` before `.send.`, and for tabs in text you draw.
3. Run your tests.
4. In a desktop app, open a window on each system you ship to, and quit and open it again.

## Next

[Error boundaries](/structure/error-boundaries): new in 0.14, and the first thing to add once you have moved, so that one broken part of a screen leaves the rest running.
