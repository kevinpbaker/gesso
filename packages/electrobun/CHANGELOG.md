# gesso-electrobun

## 0.14.1

### Patch Changes

- ab79459: Only the person answers a question about an agent's command. While one is open, for a `@confirm` command or a control marked `agentConfirm`, the screen tools that act (`ui_press`, `ui_type`, `ui_focus`, `ui_key`) are refused for every agent connected, whichever dialog the question is in, and the ones that read still answer. What the person approved is done to the control they were asked about, or not at all. An arrow key on a marked slider, or another control whose value it changes, asks as any other key does.

  The person is now also asked before a command that has no description, and before one `serve` is given `confirm` wording for. An application whose channels are described, by the Vite plugin, `gesso-channels` or `describeChannel`, asks where its contract says to, as before. One whose channels are not described asks before every command, and refuses them where it gave agents no `confirm`: describe the channels.

  The dev server's agent endpoint answers agents on the machine it runs on, also when it listens on the network with `--host`. To let one on another machine in, set the plugin's new `agentToken` and have the agent send it as `Authorization: Bearer <token>`. A page open on this machine answers an agent before one open on another; `windows_use` still picks any.

  `render_frame` draws modules from where the project is served.

- 05757b6: A desktop save that fails leaves the file it would have replaced as it was. `NativeService.saveFile` now has the new file written beside the old one, puts it on the disk and moves it into place, so a full disk or a crash part way no longer costs the old file. It keeps the file's permissions and owner, and a link still leads to it. For that moment the disk needs room for both files.

  Applications that pass their own `writeFile` to `electrobunNative` get this with nothing to change. It is given the path of a new file in the same folder, with the same extension, rather than the path the person chose, so one that does more with `path` than write to it takes the chosen path from what `saveFile` resolves with. It should return its promise.

  `replaceFile(path, contents)`, from `gesso-electrobun/desktop`, is the same for files the main process saves itself. Use it in place of `Bun.write` for a person's files.

- Updated dependencies [ab79459]
- Updated dependencies [f47eeab]
- Updated dependencies [849d5a9]
- Updated dependencies [3179efc]
- Updated dependencies [d52a793]
- Updated dependencies [9de044c]
- Updated dependencies [3f3ed73]
- Updated dependencies [3f884f1]
- Updated dependencies [bd865c8]
- Updated dependencies [b96f959]
- Updated dependencies [a16af9e]
  - gesso-framework@0.14.1
  - gesso-core@0.14.1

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

- 272c1de: Desktop windows draw at their display's own rate on macOS and Linux. WebKit holds a page near 60 frames a second whatever the display, and `createDesktopApp` now turns that off for every window as its page loads. There is nothing to turn on: an application that passes `ffi`, as the Electrobun template does, has it already, and can drop its own call to `drawAtDisplayRate`. Linux with NVIDIA's own driver still draws at 60, because WebKitGTK gets no refreshes from that driver to follow.

  `measureFrameRate()` in `gesso-electrobun/view` counts the frames a second a window reaches. `followDisplayRate(ffi)` in `gesso-electrobun/desktop` is for an application that does not use `createDesktopApp`.

  `drawAtDisplayRate` lets go of the web view once it is done, where it held on to it for as long as the application ran.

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

- ff8336d: A desktop app can have a tray icon, and shortcuts that work whatever application is in front.

  `desktopTray({ Tray, ffi, title, image, icon, menu, onAction })` puts an icon in the macOS menu bar, the Windows notification area or a Linux panel, with a menu that can be an observable. `tray.shown` says whether the person can see it, which a Linux desktop may not allow, so an app does not close its last window into a tray that is not there. On Windows it also puts right a fault of Electrobun 2.0.8, whose tray menu opens there and does nothing (blackboardsh/electrobun#649).

  `globalShortcuts({ GlobalShortcut })` sets a shortcut by name, so the person can choose its keys, and answers why when one is refused. It reads the keys before Electrobun does: there, `Cntrl+L` would take a bare L from every application, and on Linux a key it does not know can end the app.

  `app.show()` brings the window the person last used to the front, or opens one when there is none. Give the transport your `open` returns a `show` for it. An app that goes on with no window also needs `runtime: { exitOnLastWindowClosed: false }` in `electrobun.config.ts`:

  ```ts
  import * as ffi from 'bun:ffi';
  import { GlobalShortcut, Tray } from 'electrobun/main';
  import { desktopTray, globalShortcuts } from 'gesso-electrobun/desktop';

  const tray = desktopTray({
    Tray,
    ffi,
    title: 'Juniper Stock',
    image: 'views://assets/tray.png',
    icon: 'views://assets/tray.ico', // Windows
    menu: [
      { label: 'Open Juniper Stock', action: 'open' },
      { label: 'Quit', action: 'quit' }
    ],
    onAction: action => (action === 'open' ? app.show() : process.exit(0))
  });

  const why = globalShortcuts({ GlobalShortcut }).set('open', 'CommandOrControl+Shift+Space', () => app.show());
  if (why !== null) console.warn(`No shortcut opens the window: ${why}`);
  ```

- 31da0c3: Desktop windows can open where the person left them. `rememberWindows({ file, fs, displays })` in `gesso-electrobun/desktop` keeps each window's position, size and whether it was maximized, by a name you give each kind of window. A window whose display has gone opens on one that is there. The Electrobun template uses it; in an app you already have, it goes around the window that `open` makes:

  ```ts
  const place = memory.place('main', { width: 980, height: 660 });
  const window = new BrowserWindow({ frame: place.frame /* … */ });
  place.follow(window);
  ```

- e6d29c9: Things can be dragged out of an application, into another one or a folder.

  `dragOut` goes on the element, with what is carried: text, HTML, a link, files, or a function that answers with them.

  ```tsx
  <text text={order.id} modifiers={[dragOut({ data: { text: order.id, url: orderUrl(order) } })]} />

  <box modifiers={[dragOut({ data: async () => ({ files: [{ name: 'Sales.csv', bytes: await exportSales() }] }) })]} />
  ```

  Text and links leave every browser and desktop window. Files leave a desktop window on macOS and Windows, as many as you like, and one at a time on Linux; Chrome and Edge take one file on macOS and Windows, and a picture leaves every browser. `onEnd` hears what became of it, and `payload` lets your own `dropTarget`s take the same drag.

  In a desktop app, pass Electrobun's `ffi` to `electrobunNative` for files on macOS and Windows, as the template does.

  If you wrote a `NativeHost` of your own, it has two more requests to answer, `stageFiles` and `dragFiles`, and one more capability, `dragFiles`.

### Patch Changes

- 2fe0676: The desktop README and the Electrobun template's README say what has run on macOS and Windows. Both said nothing had. Gesso's CI opens the template in a real window on macOS (Apple silicon and Intel), Windows and Linux for every change; what is still missing is a person using it on macOS or Windows.
- 8f20457: A desktop project made with the Electrobun template runs its main process on Bun, which is Electrobun's default. It ran on Cottontail, which Electrobun calls experimental. To move a project you already have, change `electrobun.config.ts`:

  ```ts
  build: {
    mainProcess: 'bun', // was 'cottontail'
    bun: { entrypoint: 'src/main/index.ts' } // was `cottontail: { … }`
  }
  ```

- 1aea53e: Print a component, or save it as a PDF file. `exportPdf(<Invoice order={order} />)`, from `gesso-framework/export`, lays a component out on paper and cuts it into pages between lines and boxes. The file has sharp shapes and words that can be selected, searched and copied, in any font and script the screen can draw. `page`, `margin`, `landscape`, `scale`, `header` and `footer` say how the paper is used, and a list starts each of its parts on a new page.

  `native.print(await exportPages(<Invoice order={order} />))` shows the print dialog with the same pages. A macOS desktop window has no print dialog, and answers `unsupported`.

- ff8336d: Letting a window follow its display's rate no longer risks freezing a Linux application. The GTK thread was asked to wait, and other code could run before it was let go: a call to Electrobun from there, setting a tray's menu among them, waited for that thread for good.
- Updated dependencies [501597a]
- Updated dependencies [ff8336d]
- Updated dependencies [31da0c3]
- Updated dependencies [ff17ebe]
- Updated dependencies [678b0a7]
- Updated dependencies [e6d29c9]
- Updated dependencies [feeeec3]
- Updated dependencies [1aea53e]
- Updated dependencies [c7d36b6]
- Updated dependencies [39d42f8]
- Updated dependencies [f539fbe]
- Updated dependencies [feeeec3]
- Updated dependencies [0a5a39e]
- Updated dependencies [c7d36b6]
- Updated dependencies [446615c]
- Updated dependencies [63009c4]
- Updated dependencies [a631ffa]
- Updated dependencies [4de73c8]
- Updated dependencies [f539fbe]
- Updated dependencies [6f40c18]
- Updated dependencies [a631ffa]
- Updated dependencies [1e2725a]
- Updated dependencies [fe890dd]
- Updated dependencies [cab0008]
  - gesso-framework@0.14.0
  - gesso-core@0.14.0

## 0.13.0

### Minor Changes

- 8a5e645: `systemColorScheme()` in `gesso-electrobun/desktop` reads the desktop's own light or dark setting in the main process and follows it, for `createDesktopApp({ colorScheme })`. On Linux it asks the freedesktop portal, then GNOME's settings, then the GTK theme's name, and hears changes from the portal; on macOS and Windows it reads the system setting every five seconds. A WebKitGTK window reported light on a desktop made dark through the portal, because WebKitGTK follows the GTK theme only. The Electrobun scaffold now starts in the desktop's appearance and follows it.
- a280b81: `keepWebView2Running(ffi)` keeps a Windows window's page running while it is hidden or covered, as `keepRunningWhenCovered` does on macOS. WebView2 slows a hidden page's timers to one a second, stops its frames, and counts a covered window as hidden, so an agent's calls crawled while the person's AI app was in front. Called before the first window is made, it sets `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` to Electrobun's own arguments (the same in 2.0.1 and 2.0.8) with Chromium's switches for a hidden page added, in the process's own environment through kernel32. It does nothing on macOS and Linux, and leaves a value the person set. Not yet run on a Windows computer.

  `standardMenu` keeps the Mac's own items to the Mac. On Windows and Linux the first menu is File, ending with Quit, Window has Minimize alone, and Edit has no Paste and Match Style; before, Windows got an application menu with About, Hide, Hide Others and Show All, and Window's Zoom and Bring All to Front, which Electrobun does not do there. It takes the platform as a third argument, for a check on another system.

### Patch Changes

- fdb4c22: Ship an Electrobun application, signed and self-updating. `keepUpToDate` in `gesso-electrobun/desktop` looks for a newer release shortly after launch and every six hours, downloads it in the background and asks with a native dialog (`messageBoxRestart`, Later by default) before restarting into it. An optional `verify` can refuse a download first, and `signingTeam` with `macSignedBySameTeam` hold a signed Mac application to updates signed by its own Apple team. It does nothing in a dev build or one with no release url. The Electrobun template now calls it, signs and notarizes on macOS and signs on Windows when the build's environment carries the credentials, and comes with a release workflow that builds five desktop targets (no Intel Mac until Electrobun 2.0.5) from a `v<version>` tag onto a draft GitHub Release, plus a `RELEASING.md` that lists every credential and where it comes from.
- 66a8132: Add `NativeService`: file pickers, the clipboard, notifications, menus and deep links, asked for the same way in a browser tab and in a desktop window. A tab answers with the web's own APIs; an Electrobun window answers with the operating system's when the shell is given `native: bridge.native` and `createDesktopApp` is given `native: electrobunNative({ Utils, ApplicationMenu, ContextMenu, events, readFile })`. `capabilities` says what the host cannot do (a browser and Linux have no menu bar, a browser gives no paths), and `menu` with `activate` let an app draw its own menu bar from the same source. `createDesktopApp` sends menu clicks and deep links to the front window (`setFrontWindow`), and keeps a deep link that arrives before any window is listening.
- 6ea703f: A desktop window closed from its title bar is noticed. Only `handle.close()` was, so a window the person closed stayed in `windows` and `windowCount`, its channels went on being served, menu clicks and deep links could go to it, and `onLastWindowClosed` never fired. What `open` returns takes two more functions, `onClosed` and `onFocused`, and the Electrobun template passes both. In an app you already have, add them beside `close`:

  ```ts
  onClosed: closed => window.on('close', closed),
  onFocused: focused => window.on('focus', focused)
  ```

- Updated dependencies [2669018]
- Updated dependencies [9ee8a21]
- Updated dependencies [3ab0f3e]
- Updated dependencies [a43bf7a]
- Updated dependencies [b6ef2a4]
- Updated dependencies [329d4ef]
- Updated dependencies [b7cdaf1]
- Updated dependencies [010b041]
- Updated dependencies [f8aa521]
- Updated dependencies [602860a]
- Updated dependencies [11970a3]
- Updated dependencies [30a797b]
- Updated dependencies [c23cbde]
- Updated dependencies [b4d68f0]
- Updated dependencies [87b1567]
- Updated dependencies [4147807]
- Updated dependencies [78c51c4]
- Updated dependencies [27a73db]
- Updated dependencies [f7c9f4b]
- Updated dependencies [4805dfd]
- Updated dependencies [2684bd1]
- Updated dependencies [66a8132]
- Updated dependencies [bf3a242]
- Updated dependencies [eda3041]
- Updated dependencies [869a307]
- Updated dependencies [20549c4]
- Updated dependencies [52c1ade]
- Updated dependencies [976a126]
- Updated dependencies [7b044f5]
- Updated dependencies [bdb0614]
- Updated dependencies [757c4c5]
- Updated dependencies [97fa1fd]
- Updated dependencies [05afb5b]
- Updated dependencies [e141e72]
- Updated dependencies [0d18aef]
- Updated dependencies [602860a]
- Updated dependencies [b32154f]
- Updated dependencies [ac063a5]
- Updated dependencies [602860a]
- Updated dependencies [625a4fe]
- Updated dependencies [07a8ad0]
- Updated dependencies [82198a2]
- Updated dependencies [7c06fdf]
- Updated dependencies [4bfe766]
- Updated dependencies [88f4b01]
- Updated dependencies [7b044f5]
- Updated dependencies [fd3c6e9]
- Updated dependencies [f71be4b]
- Updated dependencies [df58fa9]
- Updated dependencies [b2675fb]
- Updated dependencies [a069ca4]
- Updated dependencies [f892dc5]
- Updated dependencies [3ab0f3e]
- Updated dependencies [003e598]
- Updated dependencies [df48d9f]
- Updated dependencies [7b5e082]
- Updated dependencies [72d4ab5]
  - gesso-framework@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [776b717]
- Updated dependencies [7edbcd1]
- Updated dependencies [5e8168e]
- Updated dependencies [4c2e811]
- Updated dependencies [c4992f7]
- Updated dependencies [95137e0]
- Updated dependencies [4df7326]
- Updated dependencies [057edce]
- Updated dependencies [c5772f1]
- Updated dependencies [7d94a32]
- Updated dependencies [079d884]
- Updated dependencies [a60cbcd]
- Updated dependencies [4cf635b]
- Updated dependencies [e4c70d1]
- Updated dependencies [82ec9e7]
- Updated dependencies [a10f942]
- Updated dependencies [117a745]
- Updated dependencies [9d7a9b7]
  - gesso-framework@0.12.0

## 0.11.1

### Patch Changes

- gesso-framework@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [9ce9d03]
- Updated dependencies [4c37b4b]
- Updated dependencies [479774a]
- Updated dependencies [1c601d5]
- Updated dependencies [2661524]
- Updated dependencies [d98aa68]
- Updated dependencies [6bfee51]
- Updated dependencies [ba9c98d]
- Updated dependencies [e83a266]
- Updated dependencies [45623fe]
- Updated dependencies [a714762]
- Updated dependencies [09b98c3]
- Updated dependencies [622ffab]
  - gesso-framework@0.11.0

## 0.10.0

### Minor Changes

- ae2cd97: An AI agent's `@confirm` command is put to the person in their own words, on the app's own screen, and an agent can tell a no from nobody being asked.

  - **Wording.** Text after the tag is the question, with `{parameter}` for an argument: `@confirm Delete the note {id}?`. For wording from the data, `serve(token, { confirm: { remove: id => ({ title, detail, action }) } })` (and `useChannel`'s `source`) words each command's question on the thread that owns the data. `AgentConfirmation` gains `question` and `agent`, the client's own name from MCP's `clientInfo`, which `mcpHandler` and the dev server now pass through.
  - **In-app dialog.** `renderRoot(App).useAgentConfirm(ask)` (and the single-thread builder's) asks on the canvas before the page's `window.confirm`. `gesso-components` adds `agentConfirmDialog()`, drawn with `Dialog`, and new projects use it.
  - **Answers.** `confirm` may answer `'approved' | 'declined' | 'unavailable'` or `{ unavailable: why }`, as well as a boolean. A hidden window, a browser that suppressed its dialog, an in-app question unanswered for `AGENT_CONFIRM_MS` (110 s) and an app with no way to ask now tell the agent that nobody could be asked and why, where they used to say the person declined or hold the call until it timed out.
  - `messageBoxConfirm` in `gesso-electrobun` shows the question, its detail and which agent asks, with the question's own word on its button.

### Patch Changes

- e7e0e70: The screen tools answer with less. `ui_snapshot` takes `ref` (a control and what is in it), `within` (what is under each control or group whose name has these words, ignoring case) and `role` (only the controls of that role), alone or together; without them it reads the whole window as before. `ui_press`, `ui_type`, `ui_focus` and `ui_key` now answer with what changed since the outline the agent's MCP session last read: each changed line with the lines it is under, the control acted on, what has focus and a `Gone:` line, up to 120 lines. With nothing read before, they answer with the dialog, menu or list open on top, else the whole window, and `full: true` gives the whole outline. While a modal layer is open, what is behind it is left out of the outline and a control there is refused, as it takes no input from a person either.

  `render_frame` sends its PNG once, as the image. Its structured content no longer carries the same PNG in base64 as `data`, which went over some clients' limits at scale 2; it carries `bytes`, the PNG's size, instead. Through WebMCP, which has no image blocks, the picture is still in the structured answer.

  `AgentCallContext` has a new `session`, the MCP session a call belongs to, and relays name it in `_meta` under the new `AGENT_SESSION_META` (`gesso/session`), as they name the agent under `AGENT_META`. The Electrobun screen relay now passes the caller on to the window, so a screen action asks the person in the agent's name there too.

- 367486e: `drawAtDisplayRate(window.webview.ptr, ffi)` from `gesso-electrobun/desktop` lets a window's page draw at the display's own rate on macOS. WebKit holds a page near 60 frames a second even on a 120 Hz display, so a Gesso app's scrolling, zooming and dragging moved at half the screen's rate there. It turns WebKit's `PreferPageRenderingUpdatesNear60FPSEnabled` flag off in the web view's preferences, through `bun:ffi`, which the caller passes, and says why when it cannot.
- Updated dependencies [a978fa8]
- Updated dependencies [1e31083]
- Updated dependencies [ae2cd97]
- Updated dependencies [11adb0b]
- Updated dependencies [11adb0b]
- Updated dependencies [bf88d7b]
- Updated dependencies [3028448]
- Updated dependencies [fee3339]
- Updated dependencies [dbf00da]
- Updated dependencies [d5baf99]
- Updated dependencies [4fd174b]
- Updated dependencies [e7e0e70]
- Updated dependencies [428d174]
- Updated dependencies [bf24788]
- Updated dependencies [902fd51]
- Updated dependencies [0aeadf0]
- Updated dependencies [6a135b9]
- Updated dependencies [0b322fb]
- Updated dependencies [2b8ff6d]
- Updated dependencies [5f15884]
- Updated dependencies [9149554]
- Updated dependencies [7539aa2]
- Updated dependencies [d883441]
- Updated dependencies [7f93fc0]
- Updated dependencies [37ff089]
- Updated dependencies [457251a]
- Updated dependencies [9c63d9a]
- Updated dependencies [cb5b0fd]
- Updated dependencies [4f5fff4]
- Updated dependencies [faf6c3d]
- Updated dependencies [aa5c02b]
- Updated dependencies [38a7c25]
- Updated dependencies [a2525d7]
- Updated dependencies [38a7c25]
- Updated dependencies [7125117]
- Updated dependencies [38a7c25]
- Updated dependencies [38a7c25]
- Updated dependencies [954fec3]
- Updated dependencies [eaa88b3]
- Updated dependencies [bf31a52]
- Updated dependencies [47b87fd]
- Updated dependencies [38a7c25]
- Updated dependencies [a437a6e]
- Updated dependencies [38a7c25]
- Updated dependencies [8d8fc32]
- Updated dependencies [a3912c6]
- Updated dependencies [4102960]
- Updated dependencies [c143005]
- Updated dependencies [f7290b4]
- Updated dependencies [6b7673e]
- Updated dependencies [4facdb3]
- Updated dependencies [38a7c25]
- Updated dependencies [9591cee]
- Updated dependencies [37dd0d6]
- Updated dependencies [11adb0b]
- Updated dependencies [82f1f23]
- Updated dependencies [03277ae]
- Updated dependencies [04a60c9]
- Updated dependencies [b3ac274]
- Updated dependencies [a04c524]
- Updated dependencies [299d929]
- Updated dependencies [2bfb9b6]
- Updated dependencies [79a5d77]
- Updated dependencies [32353aa]
- Updated dependencies [867c52e]
- Updated dependencies [3376865]
- Updated dependencies [d2f22d3]
- Updated dependencies [8976f73]
- Updated dependencies [15761ed]
- Updated dependencies [6d7e31b]
- Updated dependencies [b7b0e07]
- Updated dependencies [c048bfe]
- Updated dependencies [f495c82]
- Updated dependencies [55d4a7f]
- Updated dependencies [135076f]
- Updated dependencies [3fd5492]
- Updated dependencies [49e5bb9]
- Updated dependencies [e7e0e70]
- Updated dependencies [d5cae5f]
  - gesso-framework@0.10.0

## 0.9.0

### Minor Changes

- beeb870: `keepRunningWhenCovered(window.webview.ptr, ffi)` from `gesso-electrobun/desktop` keeps a window's page running while other windows cover it, on macOS. WebKit took a covered window's page for a hidden one and stopped it after four minutes, so an agent working while the person was in their AI app got no answer from the window (its screen tools, or its own channels) until the window was brought forward, and the window was blank when it was. It turns WebKit's occlusion detection off for the web view, through `bun:ffi`, which the caller passes. A minimized window, or an app hidden with ⌘H, still stops.
- bf8cd45: A desktop window's title bar can be drawn in the appearance its page is asked for, on macOS. Give `createDesktopApp` the `bun:ffi` module (`ffi`) and each window's `nativeWindow` (Electrobun's `window.ptr`), and the frame follows the page: Light, Dark, or the system's for `auto`. The frame used to keep macOS's appearance, so a page asked for Light sat under a dark title bar whenever macOS was dark. The page's shell tells its application endpoint the appearance it is asked for (`AppLogicEndpoint.colorSchemePreference`), the remote bridge carries it, and `serveRemoteChannels` hands it to `onColorSchemePreference`. `showAppearance(window, preference, ffi)` from `gesso-electrobun/desktop` sets a window's frame directly, for an appearance that is not the page's. The Electrobun template passes both.

### Patch Changes

- 11f0ed8: A screen in a desktop window can ask for `light` or `dark`, and the main process's appearance no longer overrides it. The shells have `setPlatformColorScheme(scheme)`: what `auto` follows in place of `prefers-color-scheme`, once a host has reported it. It leaves the preference alone. The Electrobun template and the desktop guide now pass the bridge's `onColorScheme` to it. They passed it to `setColorScheme`, so each report from the main process replaced what the screen had asked for through `ShellService.preferColorScheme`. `createDesktopApp` draws the title bar of a page asked for `auto` in the appearance `colorScheme` last pushed, which is the page's appearance, and in the system's only when there is no `colorScheme`.
- Updated dependencies [103f0fc]
- Updated dependencies [c8b7e5f]
- Updated dependencies [42f0507]
- Updated dependencies [8959371]
- Updated dependencies [c8226fc]
- Updated dependencies [444ed7f]
- Updated dependencies [11f0ed8]
- Updated dependencies [97e544f]
- Updated dependencies [0b97f2e]
- Updated dependencies [bf8cd45]
  - gesso-framework@0.9.0

## 0.8.4

### Patch Changes

- gesso-framework@0.8.4

## 0.8.3

### Patch Changes

- gesso-framework@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [c17fddb]
- Updated dependencies [ca21c6f]
  - gesso-framework@0.8.2

## 0.8.1

### Patch Changes

- Updated dependencies [5df787f]
- Updated dependencies [f2dc13c]
- Updated dependencies
  - gesso-framework@0.8.1

## 0.8.0

### Patch Changes

- Updated dependencies [cfd37de]
- Updated dependencies [5b5e756]
- Updated dependencies [44fc232]
- Updated dependencies [a304d6e]
- Updated dependencies [d048f25]
- Updated dependencies [2846e0b]
- Updated dependencies [9f3f440]
- Updated dependencies [ec41942]
- Updated dependencies [d2d860b]
- Updated dependencies [ae9e83c]
- Updated dependencies [6eb71c2]
- Updated dependencies [3ac8a63]
- Updated dependencies [2846e0b]
- Updated dependencies [8fe90de]
- Updated dependencies [c6b56b6]
  - gesso-framework@0.8.0

## 0.7.0

### Patch Changes

- 4894062: The component catalog can be served from a desktop app's main process. `gesso-vite-plugin/catalog` carries it without Vite: `openCatalog({ root, fs })` reads the project's components with the checker and watches `root` with the `fs` it is given, so a component saved in a new file is in the next answer, and answers null when TypeScript 7 is not installed. `serveDesktopAgent` takes it as `catalog` and offers `library_overview`, `library_search` and `library_get` after the channels and the screen, with the catalog's instructions added to the app's, so an agent designing in a desktop app builds with the project's own components.
- 407cefe: A desktop app's agents get `tokens_view` and `render_frame` from its windows, as a dev server's do. The relay from a window to the main process let through only tools named `ui_*`, so the two newer screen tools never crossed; it now lets through the screen's tools by name (`SCREEN_TOOL_NAMES`). `createScreenAgent({ windowChannels: true })` lets the window's channels through as well, for an application whose state lives in its window, and takes a `confirm` for their `@confirm` commands.

  `renderRoot(App).loadModulesWith(load)` says how `render_frame` loads the module an agent names, for an application whose modules are served from somewhere other than its own root, such as an editor serving the project it designs from another folder.

- Updated dependencies [fe71a86]
- Updated dependencies [2034818]
- Updated dependencies [0e73baa]
- Updated dependencies [c053bc3]
- Updated dependencies [cf57c23]
- Updated dependencies [407cefe]
- Updated dependencies [6a7c397]
- Updated dependencies [17711c4]
- Updated dependencies [4e0b6b7]
- Updated dependencies [0307034]
- Updated dependencies [b85d643]
- Updated dependencies [4956e76]
- Updated dependencies [bf6cf01]
- Updated dependencies [cdca567]
- Updated dependencies [5b66cbf]
- Updated dependencies [c35209d]
- Updated dependencies [9c411b1]
- Updated dependencies [803a189]
- Updated dependencies [688eaa2]
  - gesso-framework@0.7.0

## 0.6.30

### Patch Changes

- gesso-framework@0.6.30

## 0.6.29

### Patch Changes

- Updated dependencies [0e62c11]
  - gesso-framework@0.6.29

## 0.6.28

### Patch Changes

- gesso-framework@0.6.28

## 0.6.27

### Patch Changes

- Updated dependencies [ff9dd85]
- Updated dependencies [bdc4780]
- Updated dependencies [66690b6]
- Updated dependencies [bdc4780]
- Updated dependencies [bdc4780]
- Updated dependencies [69e5d47]
  - gesso-framework@0.6.27

## 0.6.26

### Patch Changes

- Updated dependencies [0dbea31]
  - gesso-framework@0.6.26

## 0.6.25

### Patch Changes

- Updated dependencies
  - gesso-framework@0.6.25

## 0.6.24

### Patch Changes

- Updated dependencies [d9c0e6d]
  - gesso-framework@0.6.24

## 0.6.23

### Patch Changes

- Updated dependencies [9ce5d36]
- Updated dependencies [3b6ecc0]
- Updated dependencies [504fe2c]
  - gesso-framework@0.6.23

## 0.6.22

### Patch Changes

- gesso-framework@0.6.22

## 0.6.21

### Patch Changes

- Updated dependencies [42c06c1]
- Updated dependencies [c99b972]
- Updated dependencies [856bc51]
- Updated dependencies [47d9cc1]
  - gesso-framework@0.6.21

## 0.6.20

### Patch Changes

- Updated dependencies
- Updated dependencies
  - gesso-framework@0.6.20

## 0.6.19

### Patch Changes

- gesso-framework@0.6.19

## 0.6.18

### Patch Changes

- Updated dependencies [cd5b2c2]
- Updated dependencies [70d3f9e]
- Updated dependencies [4a73051]
- Updated dependencies [de60c5e]
- Updated dependencies [72a8dc3]
- Updated dependencies [c7dd7d2]
  - gesso-framework@0.6.18

## 0.6.17

### Patch Changes

- gesso-framework@0.6.17

## 0.6.16

### Patch Changes

- Updated dependencies [d67e80b]
- Updated dependencies [1f60081]
- Updated dependencies [4eed2fd]
- Updated dependencies [548a3b0]
  - gesso-framework@0.6.16

## 0.6.15

### Patch Changes

- 2cc396a: `standardMenu(appName)` in `gesso-electrobun/desktop`: the application, Edit and Window menus every Mac application has, for `ApplicationMenu.setApplicationMenu`. Without an Edit menu macOS sends ⌘V and ⌘C nowhere, so text fields in a desktop window could not be pasted into or copied from. The Electrobun template installs it.
- Updated dependencies [dd812b3]
  - gesso-framework@0.6.15

## 0.6.14

### Patch Changes

- b9ddff5: A desktop window's screen tools can be offered to agents beside its channels: `relayScreenAgent` (`gesso-electrobun/view`) relays the render worker's agent port over the window's RPC, `createScreenAgent` (`gesso-electrobun/desktop`) holds the other end, and `serveDesktopAgent` takes it as `screen`. Only the screen tools cross. Meant for development, since pressing the screen's buttons is everything the person can do.
- gesso-framework@0.6.14

## 0.6.13

### Patch Changes

- Updated dependencies [0020afa]
  - gesso-framework@0.6.13

## 0.6.12

### Patch Changes

- gesso-framework@0.6.12

## 0.6.11

### Patch Changes

- Updated dependencies
  - gesso-framework@0.6.11

## 0.6.10

### Patch Changes

- gesso-framework@0.6.10

## 0.6.9

### Patch Changes

- Updated dependencies [7af6f56]
  - gesso-framework@0.6.9

## 0.6.8

### Patch Changes

- dc47f50: `messageBoxConfirm` now shows a person everything they are being asked to approve, and declines on Enter on macOS. The command's description and the arguments the agent sent were in the dialog's `detail`, which macOS does not show, so a Mac asked only "An AI agent wants to createBranch in workspace" with nothing to say which branch; they are now part of the message, which every platform shows. And the buttons were Allow then Decline: macOS makes the first button the default whatever `defaultId` says, so Enter allowed the command. Decline is now first, and the default on every platform.
- Updated dependencies [a7bb34e]
  - gesso-framework@0.6.8

## 0.6.7

### Patch Changes

- 4f622ec: Channels can now be served from another process without Electrobun. The bridge that carried a desktop window's channels to and from the main process has moved to `gesso-framework/remote`, under names that say what it is: `createRemoteBridge` in the page and `serveRemoteChannels` in the process that owns the data, with the frame format (`GessoFrame`, `frameData`, `FrameAssembler`, `isGessoFrame`, `DEFAULT_CHUNK_BYTES`) beside them. Neither half knows its transport; each takes a `send` function and has a `receive` method, so a web application whose data lives in a server on the person's machine can carry its channels over a WebSocket. The new page "Channels from another process" shows it end to end.

  `gesso-electrobun` keeps every name it had: `createElectrobunBridge`, `serveChannelsToWindow`, `ChannelHost`, `ElectrobunBridge` and the frame exports are now re-exports of the same code, so a desktop application needs no change.

- Updated dependencies [6493881]
- Updated dependencies [4f622ec]
  - gesso-framework@0.6.7

## 0.6.6

### Patch Changes

- gesso-framework@0.6.6

## 0.6.5

### Patch Changes

- e93e0ee: A `Link` can now name an in-app destination with `to`, and a Cmd-click opens it somewhere new, the way a browser treats an anchor. `to` takes one of the application's own urls (`/epic/BUD-12?story=BUD-13`) or a `RouteTarget` from `to(route, params)`. A plain click, Enter or Space runs `onPress` and then navigates the router in place. A click with Command or Control held (either one, on any platform), a middle click, or Cmd-Enter / Ctrl-Enter runs `onPress` and then asks the shell to open the app at that url somewhere new, leaving the current screen where it is. An `href` link is unchanged: it opens through `openUrl` however it is clicked. When a link has both, `to` wins. `Breadcrumb` items take the same `to`.

  The request is the new `ShellService.openRoute(url)`, and what "somewhere new" means is the shell's decision. `createApp` and `GessoApp` take an `onOpenRoute(url)` for a host with its own idea of a new tab, such as an app inside Jira opening one through Forge's `router.open`. Without one, a browser shell opens a tab at the app's own address for that url: the path on the same origin in `path` mode, the same page with the fragment set in `hash` mode. In `memory` mode there is no address, so the link is followed in place. A handed-in `ShellHistory` can answer the new optional `href(url)` to give the address itself; without it, such a link is also followed in place.

  In `gesso-electrobun`, the view bridge has `openRoute(url)` to pass as `onOpenRoute`, and `createDesktopApp` answers it by opening a new window of the application at that route: `openWindow({ route })`, and an `onOpenRoute(url, window)` option to do something else. A window learns its route from the page it loads: `open` reads `window.route`, `withWindowRoute` puts it in the view url's fragment, and `windowRoute()` reads it back as the window's starting url. An `open` that ignores it keeps working. The Electrobun template does all three.

- Updated dependencies [e93e0ee]
  - gesso-framework@0.6.5

## 0.6.4

### Patch Changes

- Updated dependencies [2f6a858]
  - gesso-framework@0.6.4

## 0.6.3

### Patch Changes

- Updated dependencies
  - gesso-framework@0.6.3

## 0.6.2

### Patch Changes

- gesso-framework@0.6.2

## 0.6.1

### Patch Changes

- gesso-framework@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [bf21b17]
- Updated dependencies [684b59a]
- Updated dependencies [e9f86a2]
- Updated dependencies [b0233fa]
- Updated dependencies [013e064]
- Updated dependencies [820aee8]
- Updated dependencies [cc9e62b]
  - gesso-framework@0.6.0

## 0.5.1

### Patch Changes

- Updated dependencies [77195a4]
- Updated dependencies [6b71716]
- Updated dependencies [581cf89]
  - gesso-framework@0.5.1

## 0.5.0

### Minor Changes

- fa859bb: A desktop app serves its channels to AI agents. `serveDesktopAgent(channels, options)` in `gesso-electrobun/desktop` serves them over MCP from the main process with `Bun.serve`, which Cottontail provides, on `127.0.0.1:7310` or the next free port after it, refusing any request a web page sends, and reports the URL to connect. `messageBoxConfirm(Utils.showMessageBox)` puts a `@confirm` command to the person with the native dialog, Decline by default. The screen tools are not offered there, since the screen is in each window's render worker.

  Electrobun bundles the main process with its own build, which takes no plugins, so `gesso-vite-plugin` now ships `gesso-channels`, a command that reads contracts with the same TypeScript 7 checker and writes a module describing them, for the main process to import once; `--check` fails when it is out of date.

  The Electrobun template uses all of it: the counter is served to agents as the app starts, `hutch run channels` writes `src/shared/channels.described.ts` before every build, `hutch run typecheck` checks it is current, and the contract's JSDoc is written for an agent to read. The template moves to TypeScript 7, clearing the projected config's `baseUrl`, which TypeScript 7 removed, and to Vite 8, with `vite.config.ts` using `import.meta.dirname` and an explicit `.ts` import as Vite 8's config loader asks.

### Patch Changes

- Updated dependencies [5a27b40]
- Updated dependencies [f265910]
- Updated dependencies [d36a2fa]
- Updated dependencies [c38f97e]
- Updated dependencies [b90ecb2]
- Updated dependencies [96f4bdc]
- Updated dependencies [88d93b3]
- Updated dependencies [dc7f199]
- Updated dependencies [8fb3607]
- Updated dependencies [53b4c46]
- Updated dependencies [f0ade22]
- Updated dependencies [29a36ac]
- Updated dependencies [fac08c0]
- Updated dependencies [8c1b8ed]
- Updated dependencies [2bfedcd]
- Updated dependencies [979053a]
- Updated dependencies [1dfb6c2]
- Updated dependencies [99538fa]
- Updated dependencies [fb2a6d8]
- Updated dependencies [28f5b72]
- Updated dependencies [b7c9514]
- Updated dependencies [0bef08b]
- Updated dependencies [af33f45]
- Updated dependencies [93d580b]
- Updated dependencies [68b01e0]
- Updated dependencies [5d67836]
- Updated dependencies [acad77f]
- Updated dependencies [444371c]
- Updated dependencies [62883e0]
- Updated dependencies [f02740f]
- Updated dependencies [cf3b16a]
- Updated dependencies [5b59d13]
  - gesso-framework@0.5.0

## 0.4.2

### Patch Changes

- gesso-framework@0.4.2

## 0.4.1

### Patch Changes

- Updated dependencies
  - gesso-framework@0.4.1

## 0.4.0

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-framework@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [025321a]
- Updated dependencies [025321a]
  - gesso-framework@0.3.0

## 0.2.1

### Patch Changes

- gesso-framework@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [be07839]
  - gesso-framework@0.2.0

## 0.1.0

First public release.

Run a Gesso application in an Electrobun window, with its stores in the main
process. The application layer is a process rather than a worker, and every
window replicates the same channels, so two windows agree by construction.

Entry points: the root for the shared frame protocol, `/main`, `/view` and
`/desktop`.

Checked on WebKitGTK, from a fresh scaffold: a window opened, the counter
pressed, the appearance flipped, and a second window replicating the first.
WKWebView on macOS and WebView2 on Windows have not been run.
