# create-gesso-app

## 0.14.1

### Patch Changes

- 05757b6: A desktop save that fails leaves the file it would have replaced as it was. `NativeService.saveFile` now has the new file written beside the old one, puts it on the disk and moves it into place, so a full disk or a crash part way no longer costs the old file. It keeps the file's permissions and owner, and a link still leads to it. For that moment the disk needs room for both files.

  Applications that pass their own `writeFile` to `electrobunNative` get this with nothing to change. It is given the path of a new file in the same folder, with the same extension, rather than the path the person chose, so one that does more with `path` than write to it takes the chosen path from what `saveFile` resolves with. It should return its promise.

  `replaceFile(path, contents)`, from `gesso-electrobun/desktop`, is the same for files the main process saves itself. Use it in place of `Bun.write` for a person's files.

## 0.14.0

### Minor Changes

- ff8336d: A desktop app can come back from a crash, of a window or of the whole application.

  A window's page runs in a process of its own, and when that process died the window froze for good. Give the transport your `open` returns a `reload`, and `createDesktopApp` notices within about 10 seconds (`pageTimeoutMs`) and loads the page again at the route it was at. It shows what it showed, because the application layer is in the main process; a scroll offset, or text no channel has heard of, is lost. `onPageLost` says when it happens.

  `rememberSession({ file, fs, events })` keeps what was going on for the next run, should this one be killed or throw: the open windows and their routes, and any value you `keep` by name. The Electrobun template does both. In an app you already have:

  ```ts
  const session = rememberSession({
    file: join(Utils.paths.userData, 'session.json'),
    fs,
    events: Electrobun.events
  });
  const draft = new BehaviorSubject(session.kept<string>('draft') ?? '');
  session.keep('draft', draft);

  const app = createDesktopApp({
    session,
    open: (receive, handle) => {
      // …the RPC and the window
      return {
        // …what it returns now
        reload: route => window.webview.loadURL(withWindowRoute('views://mainview/index.html', route))
      };
    }
  });
  if (!app.restoreWindows()) app.openWindow();
  ```

  `serveRemoteChannels` now serves a page that is loaded again over the same transport as a new page. The connection of the page before it used to stay open and patch the new one's channels as well. If you drive it yourself, it has `ping`, `onAlive`, `onRoute` and `onReload` to do the same with.

- 31da0c3: `NativeService.saveFile({ name, contents, accept })` asks where to save a file and writes it there. A desktop window shows the system's own save dialog, which Electrobun does not have: `NSSavePanel` on macOS, `GetSaveFileNameW` on Windows, and on Linux the desktop portal's, or `zenity` or `kdialog` without one. A browser tab uses its save picker, or a download. The answer tells a save that failed from one the person cancelled. The main process can ask for itself with `showSaveDialog` from `gesso-electrobun/desktop`.

  In an app you already have, give `electrobunNative` two more things:

  ```ts
  import * as ffi from 'bun:ffi';

  electrobunNative({
    Utils,
    // …what it has now
    writeFile: (path, bytes) => Bun.write(path, bytes),
    ffi
  });
  ```

  If you wrote a `NativeHost` of your own, it has a `save` request to answer (`nativeUnsupported(why)` will do), and `NativeCapabilities` has a `saveDialog` to fill in.

- 8f20457: A desktop project made with the Electrobun template runs its main process on Bun, which is Electrobun's default. It ran on Cottontail, which Electrobun calls experimental. To move a project you already have, change `electrobun.config.ts`:

  ```ts
  build: {
    mainProcess: 'bun', // was 'cottontail'
    bun: { entrypoint: 'src/main/index.ts' } // was `cottontail: { … }`
  }
  ```

- ff17ebe: A desktop app can draw its own title bar, put a count on its icon, and show a file in its folder.

  `WindowTitleBar`, from the new `gesso-electrobun/title-bar`, is a title bar your page draws, with room for your own controls in it. It moves the window when dragged, maximizes it when pressed twice, and has the window's buttons on Windows and Linux; a Mac keeps its own. The page registers `windowDragIsland`, and the main process makes the window with `drawnTitleBar()` and returns it as `window`:

  ```tsx
  // the render worker
  <WindowTitleBar title="Juniper Stock">
    <Button label="Share" size="small" variant="plain" onClick={share} />
  </WindowTitleBar>;

  // the window
  createApp({ islands: [windowDragIsland] /* … */ });

  // the main process, in `open`
  const window = new BrowserWindow({ ...drawnTitleBar(), title: 'Juniper Stock' /* … */ });
  return { window /* … */ };
  ```

  `app.setBadge(3)`, or `NativeService.setBadge(3)` in a screen, puts a count on the application's icon: in the Dock, over the taskbar button on Windows, on a Linux panel that shows one, and on an installed web app. Pass Electrobun's `Dock` to `electrobunNative` for macOS.

  `NativeService.showInFolder(path)` shows a file in Finder, File Explorer or a Linux desktop's own file manager, and says when it could not. In the main process it is `showInFolder(path, { Utils })`.

  If you wrote a `NativeHost` of your own, it has two more requests to answer, `showInFolder` and `badge`, and two more capabilities by the same names.

- 31da0c3: Desktop windows can open where the person left them. `rememberWindows({ file, fs, displays })` in `gesso-electrobun/desktop` keeps each window's position, size and whether it was maximized, by a name you give each kind of window. A window whose display has gone opens on one that is there. The Electrobun template uses it; in an app you already have, it goes around the window that `open` makes:

  ```ts
  const place = memory.place('main', { width: 980, height: 660 });
  const window = new BrowserWindow({ frame: place.frame /* … */ });
  place.follow(window);
  ```

- 678b0a7: The devtools panel opens inside your app while you develop it. Press `Alt+Shift+D`, or the button in the corner, and the node tree, a node's report, the streams, the workers' consoles and the frame profiler open beside the app, which gets smaller to make room. Before, the panel had to be put on the page by hand, or loaded as an extension built from the repository, and a desktop window could not have the extension at all.

  - **With `gesso-vite-plugin`** there is nothing to add: a dev server puts the panel in the page of a project that has `gesso-devtools` installed. `gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } })` changes the corner and the key, and `devtools: false` leaves it out. A browser that a test drives has no button.
  - **In a desktop window** made from the Electrobun template, `hutch run dev` and `hutch run start` have it. An app you already have needs `gesso-devtools`, a few lines in its view and `--mode development` on two scripts; [the devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel#in-a-desktop-window) has them.
  - **Anywhere else**, `mountDevtools(app)` from `gesso-devtools` is the one call.

  A production build has no trace of it. The panel in the page listens to nothing from outside the page; only `connectDevtools`, which the Chrome extension needs, still does.

  The frame profiler also says how often the display refreshes, beside the frames the app drew. `createApp` and `createSyncApp` apps say which `element` they are mounted in.

### Patch Changes

- 2fe0676: The desktop README and the Electrobun template's README say what has run on macOS and Windows. Both said nothing had. Gesso's CI opens the template in a real window on macOS (Apple silicon and Intel), Windows and Linux for every change; what is still missing is a person using it on macOS or Windows.

## 0.13.0

### Patch Changes

- 3452268: A desktop application made from the Electrobun template no longer answers any program on the machine that finds its agent server. The template started that server in every build, released ones included, with no token, so another program could read the application's channels and send their commands. It now starts in a development build only (`hutch run dev`), and answers only requests that carry a token made for that install and kept in the application's data folder. **This changes how an agent connects to a new project**: the line the main process prints now carries the token, and a build made with `hutch run build` serves no agents until the application offers it.

  Applications already made from the template keep the old code, because it is in their own `src/main/index.ts`. To bring one up to date, take `src/main/agent.ts` from the template, and call `startAgent` where `serveDesktopAgent` is called. [Agents in a desktop app](https://gesso-docs.vercel.app/structure/agents-on-the-desktop#who-may-connect) shows how.

- fdb4c22: Ship an Electrobun application, signed and self-updating. `keepUpToDate` in `gesso-electrobun/desktop` looks for a newer release shortly after launch and every six hours, downloads it in the background and asks with a native dialog (`messageBoxRestart`, Later by default) before restarting into it. An optional `verify` can refuse a download first, and `signingTeam` with `macSignedBySameTeam` hold a signed Mac application to updates signed by its own Apple team. It does nothing in a dev build or one with no release url. The Electrobun template now calls it, signs and notarizes on macOS and signs on Windows when the build's environment carries the credentials, and comes with a release workflow that builds five desktop targets (no Intel Mac until Electrobun 2.0.5) from a `v<version>` tag onto a draft GitHub Release, plus a `RELEASING.md` that lists every credential and where it comes from.
- 1bdf0ed: The Electrobun template moves to Electrobun 2.0.8 and the Hutch it pairs with (0.31.0), and its release workflow builds for Intel Macs again: a sixth runner, `macos-15-intel`, makes `macos-x64-<App>.dmg` with its own update feed, signed and notarized like the Apple silicon one. The Mac update check in `src/main/updates.ts` reads the staged-update record Electrobun 2.0.8 writes.
- 17dd0dc: The Electrobun template's release workflow checks a build's signature whenever it had signing credentials, so a hand-run **Release** proves signing and notarization before any tag. `ALLOW_UNSIGNED` can now name one system (`windows` or `macos`), so a tag can publish while Windows signing is not set up and the Mac build is still held to its Developer ID. The signing keychain also lets `codesign` in, which a self-hosted Mac runner needs.

  The Windows build now gets through Hutch's bootstrap and its own unpacking: Windows' `tar` goes ahead of Git Bash's in every step that unpacks, and the launcher's path goes onto `GITHUB_PATH` in a form PowerShell can follow.

- 8a5e645: `systemColorScheme()` in `gesso-electrobun/desktop` reads the desktop's own light or dark setting in the main process and follows it, for `createDesktopApp({ colorScheme })`. On Linux it asks the freedesktop portal, then GNOME's settings, then the GTK theme's name, and hears changes from the portal; on macOS and Windows it reads the system setting every five seconds. A WebKitGTK window reported light on a desktop made dark through the portal, because WebKitGTK follows the GTK theme only. The Electrobun scaffold now starts in the desktop's appearance and follows it.
- 6ea703f: A desktop window closed from its title bar is noticed. Only `handle.close()` was, so a window the person closed stayed in `windows` and `windowCount`, its channels went on being served, menu clicks and deep links could go to it, and `onLastWindowClosed` never fired. What `open` returns takes two more functions, `onClosed` and `onFocused`, and the Electrobun template passes both. In an app you already have, add them beside `close`:

  ```ts
  onClosed: closed => window.on('close', closed),
  onFocused: focused => window.on('focus', focused)
  ```

- a6d61d7: Two fixes found by the first Windows run of the desktop template. `gesso-channels --check` no longer reports a described module as out of date only because Git checked it out with CRLF line endings. `create-gesso-app --local` now starts `pnpm` through `cmd` on Windows, where it is a `.cmd` shim and failed with `ENOENT`.

## 0.12.0

## 0.11.1

## 0.11.0

## 0.10.0

### Minor Changes

- ae2cd97: An AI agent's `@confirm` command is put to the person in their own words, on the app's own screen, and an agent can tell a no from nobody being asked.

  - **Wording.** Text after the tag is the question, with `{parameter}` for an argument: `@confirm Delete the note {id}?`. For wording from the data, `serve(token, { confirm: { remove: id => ({ title, detail, action }) } })` (and `useChannel`'s `source`) words each command's question on the thread that owns the data. `AgentConfirmation` gains `question` and `agent`, the client's own name from MCP's `clientInfo`, which `mcpHandler` and the dev server now pass through.
  - **In-app dialog.** `renderRoot(App).useAgentConfirm(ask)` (and the single-thread builder's) asks on the canvas before the page's `window.confirm`. `gesso-components` adds `agentConfirmDialog()`, drawn with `Dialog`, and new projects use it.
  - **Answers.** `confirm` may answer `'approved' | 'declined' | 'unavailable'` or `{ unavailable: why }`, as well as a boolean. A hidden window, a browser that suppressed its dialog, an in-app question unanswered for `AGENT_CONFIRM_MS` (110 s) and an app with no way to ask now tell the agent that nobody could be asked and why, where they used to say the person declined or hold the call until it timed out.
  - `messageBoxConfirm` in `gesso-electrobun` shows the question, its detail and which agent asks, with the question's own word on its button.

- 4c93b5a: A new web project keeps its count in a channel, `src/clicks.ts`, described for an AI agent: `pnpm dev` and an agent can read it and add to it, and its reset is marked `@destructive @confirm`, so it waits for the person. The screen follows light and dark, mapping the shell's colour scheme onto a theme at the root, and uses the type scale's roles and `Button` rather than font sizes and a hand-drawn button.

### Patch Changes

- 1e31083: What AI agents do to an app is written down and shown to the person. Every runtime has an `AgentActivityService`; the agent bridge records each call of a tool that can change something (a command, a screen action, an app's own tool that is not read-only) with the agent's name and what came of it (`changed`, `unchanged`, `declined`, `unasked`, `failed`), and leaves reads out. `gesso-components` adds `AgentActivityToast`, which says each burst of changes once the agent is quiet ("Claude Code made 9 changes: update ×8, create."), and new projects include it. `describeAgentActivity` writes that sentence for any run of entries, and `recordAgentActivity(surface, activity)` records a server's calls the same way. Tool results carry what came of them as `_meta['gesso/outcome']`.
- fee3339: A channel can declare queries, functions that return data, so an AI agent can read what the view does not hold without changing the person's screen. Declare them as `queries: {} as { find(filter: IssueFilter): readonly IssueRow[] }` in `defineChannel` (or as the third type argument of `channel`), and answer them in `serve(token, { queries })` or `useChannel`'s `source`, with plain data or a promise of it. Each becomes a `<channel>_<query>` agent tool marked `readOnlyHint` and `idempotentHint`, described from its JSDoc and `@returns`; it answers with what the query returns and moves nothing on the screen. The Vite plugin writes `ChannelSchema.queries`, checks each answer is plain data, and counts undescribed queries in its agent-readiness warning. New types: `Query`, `QueriesOf`, `QueryHandlers`, `QuerySchema`. `AGENTS.md` in new projects says when to use one.
- d5baf99: The screen tools say they act as the person, and an application can mark a control an agent must not act on without the person's approval. `agentConfirm` on any element (a string is the question, `true` asks one written from the control's name, `false` lets a control inside a marked one through) puts an agent's `ui_press`, `ui_type` or acting `ui_key` on it, or on anything inside it, to the person first through the same `confirm` as a `@confirm` command, the app's own dialog included. The outline marks such a control `(asks the person first)`. A person's own clicks, and what is drawn and announced, are unchanged. `GessoRuntime.agentConfirmAt` answers which mark applies, and `uiSurface` takes `confirm`. New projects mark their Reset button.
- 17307f2: `AGENTS.md` in a new project no longer says a screen follows light and dark by itself: it says the root maps the shell's colour scheme onto a theme, once, and shows the lines. It says where a channel is registered (`renderRoot(App).useChannel(Token, { source })`), that `defineChannel` and `channel<View, Commands>()` make the same token, that a number code needs a comment, what "the view is the same as before" means, and that the dev server's catalog lists `gesso-components`. It points at the guide as one file, `llms-guide.txt`, rather than the whole site, which no model can hold.
- 457251a: A right-click opens a menu again. The browser's own is held back over the canvas, and nothing took its place, so right-clicking a field, selected text or a link did nothing. `ContextMenus`, wrapped round an app's root once, offers Cut, Copy, Paste and Select All on a text field (focusing it first, as a browser does), Copy on selected text, and Open Link in New Tab and Copy Link on a `Link`. It answers only what nothing inside answered, so a node with its own `contextMenu` keeps it. `EditingService` gains `cut`, `copy`, `paste`, `selectAll`, `copyText`, `selectedText` and `focusedField`, which it does through the shell's clipboard. Both `create-gesso-app` templates wrap their screen in it.
- faf6c3d: Ctrl/Cmd+F works out of the box. The runtime tells the shell whether a `FindBar` is mounted, and the shell takes the shortcut from the browser exactly while one is, so an application with a bar no longer has to know to pass `interceptFind: true`, and one without keeps the browser's find. `interceptFind` still overrides it either way. `FindService.hasBar` says whether a bar is mounted, and `ShellService.claimFindShortcut` is the request behind it. Both `create-gesso-app` templates now mount a `FindBar`.

## 0.9.0

### Patch Changes

- 11f0ed8: A screen in a desktop window can ask for `light` or `dark`, and the main process's appearance no longer overrides it. The shells have `setPlatformColorScheme(scheme)`: what `auto` follows in place of `prefers-color-scheme`, once a host has reported it. It leaves the preference alone. The Electrobun template and the desktop guide now pass the bridge's `onColorScheme` to it. They passed it to `setColorScheme`, so each report from the main process replaced what the screen had asked for through `ShellService.preferColorScheme`. `createDesktopApp` draws the title bar of a page asked for `auto` in the appearance `colorScheme` last pushed, which is the page's appearance, and in the system's only when there is no `colorScheme`.
- bf8cd45: A desktop window's title bar can be drawn in the appearance its page is asked for, on macOS. Give `createDesktopApp` the `bun:ffi` module (`ffi`) and each window's `nativeWindow` (Electrobun's `window.ptr`), and the frame follows the page: Light, Dark, or the system's for `auto`. The frame used to keep macOS's appearance, so a page asked for Light sat under a dark title bar whenever macOS was dark. The page's shell tells its application endpoint the appearance it is asked for (`AppLogicEndpoint.colorSchemePreference`), the remote bridge carries it, and `serveRemoteChannels` hands it to `onColorSchemePreference`. `showAppearance(window, preference, ffi)` from `gesso-electrobun/desktop` sets a window's frame directly, for an appearance that is not the page's. The Electrobun template passes both.

## 0.8.4

## 0.8.3

## 0.8.2

## 0.8.1

## 0.8.0

## 0.7.0

## 0.6.30

## 0.6.29

## 0.6.28

## 0.6.27

## 0.6.26

## 0.6.25

## 0.6.24

## 0.6.23

## 0.6.22

## 0.6.21

## 0.6.20

## 0.6.19

## 0.6.18

## 0.6.17

## 0.6.16

### Patch Changes

- 1f60081: A channel's view may hold a `SharedArrayBuffer`. It is a handle on memory, so reference equality is the right comparison for it, and posted to another thread it is shared rather than copied: the app worker and the render worker can read one large document without sending it, and what changes is a small plain value saying which version to read. It needs a cross-origin isolated page. A desktop window's channels refuse it by name rather than sending `{}`, an agent is shown its size, and `gesso-vite-plugin` describes it in a view's schema instead of warning. A command still may not take one from an agent.

## 0.6.15

### Patch Changes

- 2cc396a: `standardMenu(appName)` in `gesso-electrobun/desktop`: the application, Edit and Window menus every Mac application has, for `ApplicationMenu.setApplicationMenu`. Without an Edit menu macOS sends ⌘V and ⌘C nowhere, so text fields in a desktop window could not be pasted into or copied from. The Electrobun template installs it.

## 0.6.14

## 0.6.13

## 0.6.12

## 0.6.11

## 0.6.10

## 0.6.9

## 0.6.8

## 0.6.7

## 0.6.6

## 0.6.5

### Patch Changes

- e93e0ee: A `Link` can now name an in-app destination with `to`, and a Cmd-click opens it somewhere new, the way a browser treats an anchor. `to` takes one of the application's own urls (`/epic/BUD-12?story=BUD-13`) or a `RouteTarget` from `to(route, params)`. A plain click, Enter or Space runs `onPress` and then navigates the router in place. A click with Command or Control held (either one, on any platform), a middle click, or Cmd-Enter / Ctrl-Enter runs `onPress` and then asks the shell to open the app at that url somewhere new, leaving the current screen where it is. An `href` link is unchanged: it opens through `openUrl` however it is clicked. When a link has both, `to` wins. `Breadcrumb` items take the same `to`.

  The request is the new `ShellService.openRoute(url)`, and what "somewhere new" means is the shell's decision. `createApp` and `GessoApp` take an `onOpenRoute(url)` for a host with its own idea of a new tab, such as an app inside Jira opening one through Forge's `router.open`. Without one, a browser shell opens a tab at the app's own address for that url: the path on the same origin in `path` mode, the same page with the fragment set in `hash` mode. In `memory` mode there is no address, so the link is followed in place. A handed-in `ShellHistory` can answer the new optional `href(url)` to give the address itself; without it, such a link is also followed in place.

  In `gesso-electrobun`, the view bridge has `openRoute(url)` to pass as `onOpenRoute`, and `createDesktopApp` answers it by opening a new window of the application at that route: `openWindow({ route })`, and an `onOpenRoute(url, window)` option to do something else. A window learns its route from the page it loads: `open` reads `window.route`, `withWindowRoute` puts it in the view url's fragment, and `windowRoute()` reads it back as the window's starting url. An `open` that ignores it keeps working. The Electrobun template does all three.

## 0.6.4

## 0.6.3

## 0.6.2

## 0.6.1

### Patch Changes

- The `create-gesso-app` command is in the published package again. npm 11 dropped a `bin` path written with a leading `./`, so `npm create gesso-app` found nothing to run.

## 0.6.0

## 0.5.1

## 0.5.0

### Minor Changes

- 9322268: A new project comes with an `AGENTS.md`: the framework's rules in one page, written for a coding agent that has only ever seen React, and a `CLAUDE.md` that points Claude Code at it. It covers what Gesso is not, why a component runs once and what that means for state, layout and theme tokens, channels, and how to check work you cannot see in the DOM. The documentation site now publishes `llms.txt`, `llms-full.txt` and a markdown copy of every page for the same readers.
- fa859bb: A desktop app serves its channels to AI agents. `serveDesktopAgent(channels, options)` in `gesso-electrobun/desktop` serves them over MCP from the main process with `Bun.serve`, which Cottontail provides, on `127.0.0.1:7310` or the next free port after it, refusing any request a web page sends, and reports the URL to connect. `messageBoxConfirm(Utils.showMessageBox)` puts a `@confirm` command to the person with the native dialog, Decline by default. The screen tools are not offered there, since the screen is in each window's render worker.

  Electrobun bundles the main process with its own build, which takes no plugins, so `gesso-vite-plugin` now ships `gesso-channels`, a command that reads contracts with the same TypeScript 7 checker and writes a module describing them, for the main process to import once; `--check` fails when it is out of date.

  The Electrobun template uses all of it: the counter is served to agents as the app starts, `hutch run channels` writes `src/shared/channels.described.ts` before every build, `hutch run typecheck` checks it is current, and the contract's JSDoc is written for an agent to read. The template moves to TypeScript 7, clearing the projected config's `baseUrl`, which TypeScript 7 removed, and to Vite 8, with `vite.config.ts` using `import.meta.dirname` and an explicit `.ts` import as Vite 8's config loader asks.

### Patch Changes

- f265910: An AI agent can drive a web application while it runs in development. `gesso-vite-plugin` serves MCP at `/__gesso/mcp` on the dev server and prints the `claude mcp add` line to connect; the agent then sees every channel the open page can reach, the ones its render worker feeds and the ones its application and channel workers serve, and its commands change the page as a click would. Messages travel down the HMR socket to the page, which answers them against the render worker, which asks each worker behind it over a `gesso:agent` port. A command marked `@confirm` is put to the person with the browser's dialog first. The endpoint refuses requests from browser pages, the newest open tab answers, and `agent: false` turns it off. A build carries none of it.

  `gesso-framework/agent` gains what the bridge is made of: `serveAgentPort`, `remoteSurface` and `combineSurfaces` for a surface across threads, `connectDevAgent` for the page's half, and `AgentSurfaceLike` for a surface whose answers are promises, which `handleMcpMessage` and `mcpHandler` now accept. `WorkerApp.openRenderPort(key)` opens a port to the render worker. The scaffolded `AGENTS.md` says how to connect.

- b90ecb2: An agent can operate the interface, not only the channels. Beside the channel tools, the page now offers `ui_snapshot`, the screen as an outline of what a screen reader announces with a short ref per control, and `ui_press`, `ui_type`, `ui_focus` and `ui_key`, which act on a control named by ref or by role and name and answer with the outline afterwards. They go through the accessibility mirror's own path, so a press is a click, a value is a keyboard edit, a disabled control refuses, and a focus trap holds. Available in the dev server endpoint and through WebMCP. `GessoRuntime.focusedNodeId()` reports which node holds focus.

  The dev bridge also announces the page again whenever its HMR socket reconnects, so a restarted dev server no longer tells an agent that no page is open while one is.

- 28f5b72: `createApp({ pageKeys: true })` says the application is the page: a key pressed while nothing on the page has focus goes to the app, and the canvas takes focus. Keys only reached the app through its canvas, so a page that loads with focus on its body ignored every shortcut until the first click. The templates `create-gesso-app` writes turn it on; an app embedded in a larger page leaves it off.
- 765fd4d: The templates' pages set `overscroll-behavior: none`. A full-page app hands a scroll it can't use back to the page, and on a Mac Chrome then stretched the whole page and showed white behind it, or took a sideways swipe as Back.
- cf3b16a: `createApp({ webmcp: true })` offers an application's channels to an AI agent in the browser through WebMCP. Once the app mounts, every tool the agent surface offers, a view tool per channel and a tool per command, is registered with `document.modelContext.registerTool` (or the older `navigator.modelContext`), and removed when the app is disposed. View tools carry `readOnlyHint`, `@destructive` commands carry `consequentialHint`, a call answers with the view it left or rejects with the sentence that says why, and a `@confirm` command is put to the person with `window.confirm` unless `webmcp: { confirm }` supplies the application's own dialog. In a browser without WebMCP nothing is registered and nothing fails. The code loads on demand, so the shell is no bigger for an app that does not ask.

  `gesso-framework/agent` adds `registerWebMcpTools`, `connectWebMcp`, `pageModelContext` and `confirmInWindow`. `gesso-vite-plugin` turns `webmcp` on in a dev server; the app's own setting still decides.

## 0.4.2

## 0.4.1

## 0.4.0

## 0.3.0

## 0.2.1

### Patch Changes

- 53f5703: **A scaffolded sibling keeps its whole name.** `create-gesso-app
../gessosheet`, run from inside a checkout called `gesso`, finished by
  announcing `Created gessosheet in heet.`

  The closing message worked out where the project had landed by testing
  whether the target path started with the current directory and slicing
  that many characters off the front. That is a string test standing in
  for a path one, and `/work/gessosheet` starts with `/work/gesso`
  without ever having been inside it, so the name lost its first four
  characters and the `cd` line underneath told the reader to go
  somewhere that does not exist.

  It is `relative` now, which answers the question that was being asked.
  Which of the two paths to print is then readability rather than
  correctness: a child or a sibling is shorter said relatively, and is
  what the caller typed, while a target on the far side of the tree is a
  run of `..` segments the absolute path beats. The files were always
  written to the right place; only the message was wrong.

- b2840a2: **A scaffold installs the framework it was released beside.** Both
  templates still asked for `gesso-core@^0.1.0` and its siblings after
  the packages moved to 0.2.0, so `npm create gesso-app` against the
  registry resolved a scaffold onto the previous framework.

  The ranges are current again, and they are no longer maintained by
  remembering. `pnpm changeset:version` now runs
  `scripts/sync-template-ranges.ts` after it moves the packages, which
  points every `gesso-*` range in the templates at the version that
  package is actually at. The templates are the one manifest a release
  would otherwise miss: they are data the CLI copies rather than
  workspace members, so changesets does not know they exist.

  `pnpm check:scaffold` already refused a drifted template and still
  does. It kept its job; it simply is not the only thing standing
  between a release and a stale scaffold any more, having fired on 0.2.0
  and been talked past.

## 0.2.0

### Patch Changes

- 6c078dd: **The Electrobun template's README no longer explains a `vendor/` that
  is not there.** The CLI appends the vendoring section itself, and only
  under `--local`, so the template carrying its own hardcoded copy meant a
  registry-scaffolded project shipped with a section about a directory it
  does not have, and a `--local` one got the section twice. Removed from
  the template; the two other lines that assumed every project was
  vendored now say which route they are about.

## 0.1.0

First public release.

```bash
npm create gesso-app my-app
```

Scaffolds a Gesso application: a Vite project whose interface is built,
laid out and painted in a render worker, with the main thread holding
the canvas and forwarding input.

Two templates. `web` is a browser project with the render worker, the
Vite plugin and the development error overlay wired up. `electrobun` is
a native window with its state in the main process, where every window
is a replica of the same channels.

`--local` packs the packages out of a Gesso checkout instead of
installing them from the registry, which is how to scaffold a project
against changes that are not released yet. It is also how
`pnpm check:scaffold` runs, so that gate tests the working tree rather
than the last release.

The CLI is compiled rather than shipped as TypeScript, because `node`
only strips types on 24 and later and this is the first thing a
stranger runs.
