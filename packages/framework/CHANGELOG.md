# gesso-framework

## 0.14.1

### Patch Changes

- ab79459: Only the person answers a question about an agent's command. While one is open, for a `@confirm` command or a control marked `agentConfirm`, the screen tools that act (`ui_press`, `ui_type`, `ui_focus`, `ui_key`) are refused for every agent connected, whichever dialog the question is in, and the ones that read still answer. What the person approved is done to the control they were asked about, or not at all. An arrow key on a marked slider, or another control whose value it changes, asks as any other key does.

  The person is now also asked before a command that has no description, and before one `serve` is given `confirm` wording for. An application whose channels are described, by the Vite plugin, `gesso-channels` or `describeChannel`, asks where its contract says to, as before. One whose channels are not described asks before every command, and refuses them where it gave agents no `confirm`: describe the channels.

  The dev server's agent endpoint answers agents on the machine it runs on, also when it listens on the network with `--host`. To let one on another machine in, set the plugin's new `agentToken` and have the agent send it as `Authorization: Bearer <token>`. A page open on this machine answers an agent before one open on another; `windows_use` still picks any.

  `render_frame` draws modules from where the project is served.

- f47eeab: `exportPdf` and `exportPages` could leave out part of a document without saying so. The rest of a picture, a chart or a gradient taller than a page was dropped when anything followed it: a picture of 2,500 pixels with a caption under it lost about 1,500 of them. Now everything drawn is on a page.

  Also in where pages are cut:

  - Two columns whose lines are at different heights could leave the first page almost empty and cut lines of text in half. Each line now goes whole on the page it fits on.
  - A header or footer that is taller on a later page than on the first was drawn over the body. The body now has the room the tallest one leaves, on every page.
  - A page with nothing on it is left out.
  - A document taller than the 1,000,000 pixels that are laid out is still cut off there, and `errors` now says so.

- 3179efc: Two quick edits of one row of a `rowSource` could end with the older value on screen, and a refused edit could reach the server.

  Both saves were sent at once, so their answers could come back in the other order, and the last to come was drawn. And each was given the whole row with every change in it, so a change the server had just refused went along with the next one. Now the edits of one row are saved in the order they were made, each when the one before it has been answered, and each is given the row as last saved with only its own change in it. The first is still sent at once, and edits of different rows still do not wait for each other.

  A change that is not saved yet now also stays on its row through a reload, a sort or a scroll far away and back, where the old value came back until the save was answered. `by` has to give each row a key of its own for this, as it always should: two rows with one key show each other's unsaved changes.

- 3f3ed73: A `%` in the address that starts no escape, as in `/?utm=50%off`, left the app blank: decoding it threw before the first frame, whether or not the app had routes. The same went for a link inside the app, a fragment the router keeps its url in, and escapes that are not UTF-8. The router now keeps such a piece as it was written and decodes the rest, so `utm` reads `50%off`. A param or query value cut in the middle of an emoji no longer throws when the router writes it into a url: the half is written as `�`.
- Updated dependencies [f47eeab]
- Updated dependencies [849d5a9]
- Updated dependencies [d52a793]
- Updated dependencies [9de044c]
- Updated dependencies [3f884f1]
- Updated dependencies [bd865c8]
- Updated dependencies [b96f959]
- Updated dependencies [a16af9e]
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

- 678b0a7: The devtools panel opens inside your app while you develop it. Press `Alt+Shift+D`, or the button in the corner, and the node tree, a node's report, the streams, the workers' consoles and the frame profiler open beside the app, which gets smaller to make room. Before, the panel had to be put on the page by hand, or loaded as an extension built from the repository, and a desktop window could not have the extension at all.

  - **With `gesso-vite-plugin`** there is nothing to add: a dev server puts the panel in the page of a project that has `gesso-devtools` installed. `gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } })` changes the corner and the key, and `devtools: false` leaves it out. A browser that a test drives has no button.
  - **In a desktop window** made from the Electrobun template, `hutch run dev` and `hutch run start` have it. An app you already have needs `gesso-devtools`, a few lines in its view and `--mode development` on two scripts; [the devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel#in-a-desktop-window) has them.
  - **Anywhere else**, `mountDevtools(app)` from `gesso-devtools` is the one call.

  A production build has no trace of it. The panel in the page listens to nothing from outside the page; only `connectDevtools`, which the Chrome extension needs, still does.

  The frame profiler also says how often the display refreshes, beside the frames the app drew. `createApp` and `createSyncApp` apps say which `element` they are mounted in.

- e6d29c9: Things can be dragged out of an application, into another one or a folder.

  `dragOut` goes on the element, with what is carried: text, HTML, a link, files, or a function that answers with them.

  ```tsx
  <text text={order.id} modifiers={[dragOut({ data: { text: order.id, url: orderUrl(order) } })]} />

  <box modifiers={[dragOut({ data: async () => ({ files: [{ name: 'Sales.csv', bytes: await exportSales() }] }) })]} />
  ```

  Text and links leave every browser and desktop window. Files leave a desktop window on macOS and Windows, as many as you like, and one at a time on Linux; Chrome and Edge take one file on macOS and Windows, and a picture leaves every browser. `onEnd` hears what became of it, and `payload` lets your own `dropTarget`s take the same drag.

  In a desktop app, pass Electrobun's `ffi` to `electrobunNative` for files on macOS and Windows, as the template does.

  If you wrote a `NativeHost` of your own, it has two more requests to answer, `stageFiles` and `dragFiles`, and one more capability, `dragFiles`.

- feeeec3: `ErrorBoundary` draws a fallback in place of its children when something in them fails to build, and the rest of the screen goes on: a component whose body throws, a stream of children that throws or fails, and a stream bound to a property, or handed to a component, that fails. The fallback receives the error and a `retry` that builds the children again from nothing. `onError` still hears each failure, the nearest boundary takes it, and a boundary adds no box to the layout.

  ```tsx
  <ErrorBoundary fallback={({ retry }) => <Button label="Try again" onClick={retry} />}>
    <Orders />
  </ErrorBoundary>
  ```

- 1aea53e: Print a component, or save it as a PDF file. `exportPdf(<Invoice order={order} />)`, from `gesso-framework/export`, lays a component out on paper and cuts it into pages between lines and boxes. The file has sharp shapes and words that can be selected, searched and copied, in any font and script the screen can draw. `page`, `margin`, `landscape`, `scale`, `header` and `footer` say how the paper is used, and a list starts each of its parts on a new page.

  `native.print(await exportPages(<Invoice order={order} />))` shows the print dialog with the same pages. A macOS desktop window has no print dialog, and answers `unsupported`.

- c7d36b6: Save a component as an SVG file. `exportSvg(<Plan rooms={rooms} />, { width: 800 })`, from the new `gesso-framework/export`, lays the component out off screen and writes what the canvas draws as shapes and text: sharp at any size, with words that can be selected, your loaded fonts and the pictures inside. `text: 'shapes'` turns letters into outlines for a program without the fonts. An application that does not import it carries none of it.

  `renderFrame` takes `transparent`, which leaves out the background behind the component.

- 39d42f8: Text can be hyphenated. `hyphens="auto"` on a `<text>` breaks a word that does not fit its line by the rules of the text's language (`lang`), and draws the hyphen. Say which languages your app hyphenates, and each is loaded when a text first needs it:

  ```tsx
  renderRoot(App).useHyphenation({
    en: () => import('gesso-core/hyphenation/en-us'),
    de: () => import('gesso-core/hyphenation/de')
  });

  <text text={description} lang="de" hyphens="auto" />;
  ```

  There are rules for American and British English, Dutch, French, German, Italian, Portuguese and Spanish, and `hyphenator` from `gesso-core/hyphenation` makes one from any TeX patterns. An app that hyphenates nothing loads none of it.

  A soft hyphen (`U+00AD`) in a text is now a place its word may break, with a hyphen drawn there, as in a browser. It was never broken before. `hyphens="none"` keeps it that way.

  A tab in a text now reaches the next tab stop, every 8 spaces of its font or every `tabSize`, as in a browser. It was drawn one space wide. A `<text>` or a field that holds tabs is laid out differently from this version on.

- 63009c4: A component can learn whether a command worked. `ctx.channel(Notes).request.save(note)` sends the command that `send.save(note)` sends and returns a promise: it resolves with what the handler returned once the handler has finished, and rejects with the message, name and stack of what it failed with. A save button no longer needs a status key of its own, and a load can return its data: `resource(id, key => shop.request.product(key))`.

  ```ts
  commands: {} as { save(note: Note): Promise<void>; load(id: string): Promise<Note | null> }

  try {
    await notes.request.save(draft);
  } catch (error) {
    problem.value = (error as Error).message;
  }
  ```

  The view already holds what the command published when the promise settles. Any command can be requested, also one that declares `void`. A request is rejected when its provider stops, when a remote bridge or host is disposed, or when nothing serves the channel. It has no time limit.

  Also:

  - An `async` command that rejects after it was only sent now reaches `onError` as a `channel` error. It was an unhandled rejection in the application worker, which nothing outside that worker heard. An AI agent that sent one is told it failed.
  - `send` is typed as returning nothing for every command. One declared to return a promise used to say so on `send` too, where awaiting it waited for nothing: use `request`.
  - `ChannelHostMessage` has a new member, `channel:answer`. Code that sits on a channel's port and reads its messages needs a case for it.

- a631ffa: `DataGrid` and `DataTable` can show rows that are not in memory. Give either one a `source`, made with `rowSource`, and it loads the rows as they are scrolled to, sorts and filters them where they are kept, and needs no request ids:

  ```tsx
  const orders = rowSource({
    load: (query: RowQuery<string>) => shop.request.orders(query),
    by: order => order.id,
    filter: ''
  });

  <TextInput label="Find" onChange={text => orders.filterBy(text)} />
  <DataGrid columns={COLUMNS} source={orders} />
  ```

  `load` is asked for `{ start, limit, sort, filter }` and answers `{ rows, total }`, from a channel request, a `fetch` or an array. `pagesOf(rows, { matches, compare })` is that answer for an array, on either thread. `orders.edit(index, change, save)` draws a change at once and puts it back when the save is refused, `orders.error` says why a load or a save failed, and `orders.loading`, `reload` and `retry` do what they say. The rows on screen stay until their replacement has loaded, a late answer is dropped, and what a fast scroll passes over is never asked for.

  Also:

  - A `DataGrid` column with `sortable` sorts from its header, and from the keyboard with Alt+Shift+Up and Alt+Shift+Down. A grid without a source is told what to draw with `sort`, and asks through `onSortChange`.
  - `onRowsInView` on `DataGrid` and `DataTable` says which rows are mounted as the person scrolls.
  - `rowCount` and `getValue` on `DataGrid`, and `rows` on `DataTable`, are now optional, because a `source` takes their place.

- 4de73c8: `DataGrid` and `DataTable` can put their rows in groups, under headings that open and close. Name the column on the `rowSource` they draw:

  ```tsx
  const orders = rowSource({
    load: query => shop.request.orders(query),
    by: order => order.id,
    group: 'status',
    groupsOpen: false
  });

  <DataGrid columns={COLUMNS} source={orders} />;
  ```

  `orders.groupBy(column)` groups by another column or, with `null`, by none, and `orders.setOpen(value, open)` and `orders.setAllOpen(open)` open and close from your own controls. A heading opens from a click, Enter, Space or the arrows, and is announced as expanded or collapsed. `groupLabel` on either grid says what it reads.

  Sorting orders the rows within each group, a filter and a reload keep closed what was closed, and only rows in view are loaded, so a closed group of a million rows costs nothing. The query that `load` is given has a `group`, and its answer then has `groups: [{ value, count }]` beside `rows` and `total`. `pagesOf` answers that for an array, and `groupValue` groups by something no column holds, such as a month.

  With groups, an index is a place in the grid with the headings counted, in `onCellChange`, in `selectedRow` and on the source alike. `orders.groupAt(index)` is the heading at one, and `orders.total` counts the rows without them.

- f539fbe: A screen reader can scroll a Gesso app and step its values.

  - **Scrolling.** The hidden element for anything that scrolls now scrolls itself, and the app follows it. A reader's cursor moving on to something out of sight brings it into view, its page commands work, and a lazy list makes the next rows as it is read. Before, only moving focus scrolled anything. A scroll container with no role and no label has a record of its own, without either.
  - **Values.** "Increment" and "decrement" on a slider, and in Safari on a number field, now step that control, wherever focus is. The key Chrome and Safari make for it used to go to whatever had focus. A component of your own that answers the arrow keys needs only a role and a `valueNow`.

  A scrolled frame also sends less: how far the container is scrolled, and no longer every row's box.

  If you read `onSemantics` updates yourself, `boxes` no longer has what only scrolled. Take each container's place from `scrolls`, and add `scrolled` to a box to get one that a scroll does not change. `UiSemanticsAction` has the new actions `increment`, `decrement`, `scroll` and `key`.

- 6f40c18: A route can load its screen when it is first opened: `route({ path, load: () => import('./Reports'), pending, failed })`. `pending` is drawn until the screen is here, and `failed` receives the `error` and a `retry` when it does not load or its body throws. The screens in a nested route load side by side, a loaded screen is kept, and `RouterService.preload(route)` fetches one ahead. An app starts without the screens nobody has opened. `RouteOptions` is now a type rather than an interface.
- 1e2725a: Misspelled words are marked in a field with `spellCheck`, which a `TextArea` has on. The marks are the browser's own, in Chromium, Firefox and WebKit, in the language of `lang`. The browser always checked the field's text, but in a hidden element, so nobody saw the marks.

  Browsers tell no page which words are misspelled, so the shell lays its own text field over the one being edited, see-through but for the marks. Only the field being edited shows them, and Chrome and Edge start once something is typed in it. A field with runs of different fonts, sizes or weights shows none. The code loads with the first such field.

  `EditingState` has a new `look`, which says how the text of a spellchecked field is laid out. A shell of your own can ignore it.

### Patch Changes

- f539fbe: A `LazyList` whose rows are components opens at its first row on a slow machine. When building the page had already taken half a frame, the rows were laid out before they were built, their height was taken as nothing, and the list opened some twenty rows down with no way back up.
- feeeec3: Three failures to build are now reported to `onError` as `build`. A stream handed to a component as an input that failed was thrown on its thread as an uncaught error, naming no component. A component that threw in a later slice of a `staged` build did the same, and left the rest of the staged screen unbuilt and hidden. And a failure under a component given a subject that had itself failed was lost, because describing the component read the subject. `UiBuildFailure` has `building`, the nodes being built as it failed.
- 0a5a39e: Test a real Gesso app in a browser with ordinary Playwright code.
  Playwright could always find a control by its role and name, but a click
  on it failed: the canvas is on top of the element Playwright found, so it
  waited for that to change until the test timed out.

  `withGesso(page)`, from the new entry `gesso-testing/playwright`, changes
  that for one page. `getByRole('button', { name: 'Save' }).click()` then
  scrolls the control into view, waits for it to be enabled and still,
  checks that nothing the app draws covers it, and presses the canvas with
  a real pointer. `fill`, `check`, `press`, `hover`, `dragTo` and `tap` work
  too, and an element of the page's own behaves as it did. Put it in a
  fixture once and the tests need nothing else. The new page
  [Testing in a browser](https://gesso-docs.vercel.app/guide/browser-tests)
  shows how.

  For it, the accessibility mirror takes one more action, `reveal`: the
  node scrolls into view, and `UiSemanticsUpdate.reached` says what a press
  at its centre would reach. The hidden field an editable is typed through
  carries `data-gesso-editing`.

- 446615c: Going quickly from one `NativeInput` to the next no longer takes focus back to the first, which put what was typed next in the wrong field.
- a631ffa: A `LazySheet` whose row count fell to 0 went on drawing its last rows. It now lets them go and keeps its header, so a `DataGrid` with no rows still shows its columns. One with fewer rows than it freezes drew nothing, and now draws the rows it has. An application with no `LazySheet` no longer loads its code, which takes 2.4 kB off the render worker.
- cab0008: Typing, and anything else that draws a frame, is quicker in WebKit where there is no graphics card behind it, as in a Linux desktop window without one. Taking each frame off the GPU there took 45 ms for a window of 880 by 840, and takes 2 now that such a browser draws on the processor. The render worker finds out which is quicker before its first frame. Safari on a Mac is as it was.
- Updated dependencies [501597a]
- Updated dependencies [e6d29c9]
- Updated dependencies [1aea53e]
- Updated dependencies [c7d36b6]
- Updated dependencies [39d42f8]
- Updated dependencies [feeeec3]
- Updated dependencies [0a5a39e]
- Updated dependencies [c7d36b6]
- Updated dependencies [f539fbe]
- Updated dependencies [a631ffa]
- Updated dependencies [1e2725a]
- Updated dependencies [fe890dd]
- Updated dependencies [cab0008]
  - gesso-core@0.14.0

## 0.13.0

### Minor Changes

- 3ab0f3e: An agent's call over MCP is answered in words alone by a tool that lists no `outputSchema`: the application's own tools, `tokens_view`, `render_frame` and the component catalog. A tool of the application's can list one (`AgentToolDefinition.outputSchema`), and its data is sent. A program that reads a tool's data without one asks for it with `_meta: { 'gesso/structured': true }` (`STRUCTURED_META`).
- a43bf7a: `onError` hears what fails to build. A stream bound to a property or to a node's children that threw, a screen whose component threw as the router showed it, and a modifier that threw reached only the console of the thread they happened on, so a route that never opened looked like a button that did nothing. Each now arrives with the new source `build`, naming the part and the node, in the error overlay as well.

  A single-thread app's `onError` also hears a frame that threw, which only a render worker's did. Its listener's `source` is now `'renderer' | 'listener' | 'build' | 'frame'`, exported as `SyncErrorListener`. A `switch` over every `RuntimeErrorSource` needs a case for `build`.

- 010b041: `InspectionService.textLines(node)` says where a text node's lines are drawn, each in the node's own box, as the renderer lays them out. A text stretched across its row, or given a width, is wider than its words; a tool that compares it with a web page, where a text is where its words are, can read where they are.
- 4805dfd: An application that designs in several themes can name them for an agent. `DesignThemes` (what `renderThemesWith` returns) takes `named`, each theme by its name with a light side and maybe a dark one, and `drawn`, the name of the one `light` and `dark` belong to. `render_frame` and `tokens_view` then take `theme: "Ink"` for that theme's light side, or `"Ink dark"`, in any case, and say the name in their answer ("in the Paper light theme"). A name the design does not have is refused with the names it has. `designedThemeProblem` says why a `theme` names nothing, and `designedTheme` gives the colour scheme it draws in as `scheme`.
- bf3a242: Play motion inside motion on the page. A node that moves inside another moving node was left to the worker with it, so a card fading in on a screen being pushed froze whenever the worker was busy. Now MotionLifts lifts both when the outer node only moves and scales (no turn, no fade). The outer node's picture leaves the inner one out, and the inner one is sent from that picture's walk with `within`, its place and the clips between them as they are with the outer node at rest. The page moves it with the outer node's motion, then plays its own, on the page and in a page-scrolled surface. `setMotionLift` takes the outer node as a third argument; `motionLiftWithin` and `holdsNestedLifts` read it back. Where the page cannot move it with the outer node, both are drawn by the worker and counted as the `nested` refusal.
- 869a307: `pageMotion={false}` keeps the motion of a node, and of everything in it, on the render worker. Motion the page can play is played there by default; this is the way out for a subtree whose motion the worker has to draw each frame.
- 20549c4: The page shows the render worker's frames (`presentFrames`, on by default with Canvas2D). The worker draws into a canvas of its own and sends each frame, copied whole, with what it changed for the surfaces; the page applies both in one task, so a frame and the lifts it sent show on the same refresh. A canvas handed to the worker shows its frames when the browser takes them, which a busy worker can hold back: on CI's runner a frame came more than a second after its lifts, and the page played a node over the frame before, where an older copy of it still stood. One frame is with the page at a time; frames drawn meanwhile leave as the newest one with all their changes. WebGPU, or `presentFrames: false`, keeps the transferred canvas.
- 52c1ade: Every `ScrollView` is page scrolled by default. The page scrolls it on its own frame, so a busy render worker no longer holds the scroll back. The builder now decides this as it builds each view: the view's own `pageScroll`, else the nearest ancestor's new `pageScrollDefault` property, else `pageScrollByDefault`, which is now on. `pageScrollDefault={false}` on a box keeps every view under it in the worker. `LazyColumn`, `LazyRow`, `LazyGrid` and `VirtualSheet` are unchanged.

  The box that holds a page-scrolled view's children is the builder's, and the tree is shown without it. The devtools tree, `InspectionService.nodesAt` and the nodes under the pointer list the view's children directly under the view. Code that walks nodes with `firstChild`, `nextSibling` and `parent` finds the box. `shownChildren`, `shownParent` and `isImplicitNode` walk past it.

- e141e72: Named pictures can be drawn on a picture worker. `definePictures` names the picture components, `pictureRoot` is the picture worker's entry, and `createApp({ pictureWorker })` starts it beside the render worker with a channel between them. `Picture` asks for one by name when it is in view, at its size in device pixels, in the theme, scheme and fonts where it is shown. It keeps drawn pictures within `PICTURE_MEMORY_BUDGET`. With no picture worker, `renderRoot(App).usePictures` lets the render worker draw them itself, one picture per task.
- 0d18aef: An anchored node can move along its anchor's edge from where its placement lines it up: `anchorAlignOffset` on a node, `alignOffset` on an overlay entry and on `Popover`. A positive value moves it in from a `-start` or `-end` edge, toward the anchor's middle; a negative one moves it out past that edge. A menu that opens from a button inside a bar can now line up with the bar's edge rather than the button's, as Mockz's menu does from the mark inside its Find pill. It has no effect when centred, and the node is still kept inside its containing block. In right-to-left text it moves the same way from the edge it lines up with.
- 602860a: `Presence` takes `holdUntilEntered`: a child that is leaving stays still until every child that arrived with it or after it has finished its enter, then goes. A crossfade no longer lets what is behind the two show through halfway.
- 602860a: `render_frame` given no width draws a module at the frame the application names for it (`renderFramesWith`), and says so first. A module that names none still needs a width. `ui_screenshot` now shows what a board draws; before, every board in it was empty.
- 07a8ad0: `renderRoot(App).capture(scale?)` answers with the window as last drawn, as a PNG, with what the page draws under the app's canvas in it. For an application that keeps a picture of itself, such as an editor that shows its last board while the next one loads. Before, only an agent's `ui_screenshot` could take one.
- 7c06fdf: In development, a render-worker task that takes longer than 50 ms is now reported, with what took the time: each component that built or reconciled in it (and the line that used it), each frame phase, each font face parsed and each picture drawn, the most first, with the time spent in each alone. The render worker's console says it at most once in two seconds, the devtools panel shows it in its console, and `InspectionService.slowTasks` emits each one. Gesso watches tasks once the JSX development runtime is used, which a production build never does: a production build does not carry the code that times tasks, and each frame and component reads one empty field. `watchSlowTasks(true)` or `watchSlowTasks({ thresholdMs })` turns the reports on in any build, and `globalThis.__GESSO_SLOW_TASKS__ = false`, set before the first element is made, keeps them off in development.
- 88f4b01: A `staged` node builds a large subtree over several tasks. A component that mounts in it after the task has built for 8 ms (`STAGED_BUILD_MS`) waits for a later task, and the node is not drawn, hit, focused or read out until all of it is built. Once shown whole, later updates in it are built at once. Every lazy list item and every `EmbeddedScreen` is staged. `renderFrame` waits for staged builds (`stagedBuildsPending`).
- 7b044f5: A `position: sticky` box no longer keeps the scroll view it sticks in on the render worker. The worker sends it to the page as a layer of its own, with how it sticks (`SurfaceLayerUpdate.stick`), and the page holds it where it sticks as it scrolls, over the tiles. A scroll view with a sticky header, such as a product grid, now scrolls on the page at once. New in gesso-core: `LayoutEngine.stickyTerms`, `stickyShift`, the `StickyTerm`, `StickyTerms` and `SurfaceStick` types, and `overflowsForScrollbar` exported.

  Also:

  - A scroll view in the content of another the page scrolls is drawn in that one's tiles. The page placed its box where the worker last put it, so the outer camera left it behind.
  - A scroll view in a box drawn as a picture (`rasterize`) stays on the worker. Its picture outlives it, and a surface was a hole in it.
  - A runtime that no page shows (`renderFrame`, with no `onSurfaces`) makes no scroll view a surface. A picture drawn off screen had an empty hole where each one was.
  - A scroll view whose content passes its box by less than half a pixel no longer counts as one with room to scroll. A rounding error kept a whole page on the worker.
  - The page draws a surface whole on every pixel a clip of it touches, and the worker clears its box on whole device pixels. Where the two smoothed edges met, what lay under the surface showed through as a dashed line.

- df58fa9: A surface's `dots` take `pattern: 'lines'` to draw a grid of hairlines, across and down, in place of dots. `size` is then a line's width. A crossing is no darker than a line. Dots stay the default.
- f892dc5: Play motion under a turned ancestor on the page. A moving node under a rotation or a skew was drawn by the worker (the `turned` refusal) and froze while the worker was busy. Its lift now carries the turn in `base.b` and `base.c`. Its picture is drawn in its parent's layout pixels at the map's scale, and the page turns it. At rest it lands on a landing picture drawn on the screen's grid as the frame draws it (`landingAt`), so the handover matches to the pixel. Still refused: a mirrored node, and one under a clip that a turn put askew.

  Also: work on a scroll layer between frames no longer draws a lifted node into the layer and lets go of it on the page. Play's first push, as its stage first scrolled, lost its screen to the worker about half the time.

- 003e598: A `<channel>_view` tool's output schema now gives each view key its type and the first sentence of its description, and what is inside a key (a list's items, an object's fields) its types alone. One application's view schema was 17 KB in the tool list that every agent session reads; it is 8 KB now. `viewFieldsText(token)`, new in `gesso-framework/agent`, gives each key and each field inside it with its whole description (keys marked `@hidden` left out), so the application can serve it where its agents read guides. `briefSchema` and `firstSentence` are exported too.

### Patch Changes

- 2669018: A page says it is open to an agent once its app is mounted and lists its tools, also when the page loaded before its dev server could hear it. A dev server started again holds an agent's calls while its page comes back, rather than refusing them.
- 9ee8a21: An agent is told the application's own version as it connects, with the plugin's new `agentVersion` option; it was always told 0.0.0. The screen tools (`ui_*`, `tokens_view`, `render_frame`) say what they do in about half the words, as every session reads them before its first call.
- b6ef2a4: An autocorrection or a spelling suggestion replaces the word it corrects. It was inserted at the caret, beside the word, so "teh" corrected to "the" became "tehthe". The caret stays where it was, and the correction is one undo step. `onBeforeInput` hears which word in the new `event.replaces`, and `fireEvent.beforeInput` takes the same as its third argument.
- 329d4ef: The page no longer draws a page-scrolled surface hidden with `visible: false` on it or above it, nor takes the wheel over it. The worker sends the hidden surfaces (`hidden`) when they change, and the page keeps their box, camera and tiles for when they show again. Before, a hidden surface stayed in the layout, so it was not gone, and the page drew its last tiles on: Mockz's side card hides the lists of the tabs not chosen, and each tab's list stayed drawn under the next.
- b7cdaf1: `InspectionService.suppliedInputs(anchorId)` gives what a component's parent supplied for each input as it is: its data, its elements with the lines that wrote them, and its handlers. An owner report still says only plain words, since it may go to another thread.
- f8aa521: Keep a lift's landing picture when the lift is sent again without a new picture (`keepsLanding`). The page held it only for a lift that clips cut, so a turned lift that no clip cut lost it on any such update and landed through its map, up to 45 levels off along its edges.
- 602860a: On a Mac, a shortcut written with Alt and a letter or digit runs; Option types a character of its own there, so it never matched. Keys typed before an `autoFocus` field is first laid out go to the field and are no longer lost. A slow trackpad scroll glides, where it moved a whole pixel at a time.
- 11970a3: A moving box that draws nothing of its own is weighed for a lift by what is drawn in it. A drawer the size of the screen that draws only its panel at the edge reached all of the screen, so anything drawn after it, a bar at the screen's foot, left its slide to the worker, which sent the whole window to the page on each frame.
- 30a797b: The page's canvas for motion lifts is hidden while it draws none. In WebKitGTK without compositing, as the Linux app draws, a lift let go of stayed on screen after its canvas was cleared: Mockz's tour card stayed where its glide left off, over the card at rest, after Next or Back.
- c23cbde: A lift moving inside a rounded clip, such as a tray sliding into a device frame on a stage, no longer stalls the page in WebKit. The page drew the whole box of the clips on a canvas on the processor every frame, then copied it back, which took WebKit 17 to 37 ms a lift a frame. Now only the squares of the rounded corners are cut, by masks of their coverage filled on the processor once, and the rest is drawn as a lift under square clips is.
- b4d68f0: A motion lift lands on the frame it played. The page cuts a lift's rounded clips as the worker's tiles and kept pixels do: by their boxes on whole pixels, and in each corner through the rounded box's coverage where it falls, off the pixel grid. It no longer rounds that box to whole pixels and cuts it hard. A `rasterize` subtree in a surface's content draws its rounded clips and opacity groups into its kept pixels as seen ones; before, it cut them hard and dropped the groups, because the content is walked under a clip that lets nothing through. On the lift probe's device at a scale of 0.61, the pixels more than 16 levels from the played frame went from 41 to 6 on the page's stage, from 22 to 14 on the worker's, and from 35–41 to 0 on both kept stages.
- 87b1567: Land a motion lift on the page with the pixels the worker's frame draws. When clips cut a lifted node at rest and its motion ends there, the worker also sends a landing picture, drawn through those clips as the frame applies them, and the page shows it once the motion ends. Cut once on the page instead, the edges of Play's device at Fit were up to 65 levels from the frame's.
- 4147807: A lift the worker puts back is let go of when the picture that draws its node shows, not when the frame's changes arrive. A picture waits for the tiles of a surface its frame opens, and the lift let go of first left the node drawn nowhere for a refresh or two: Mockz's product tray flickered as it landed.
- 78c51c4: The page now draws motion lifts on the GPU, on a WebGL canvas of their own: each picture is a texture, uploaded once, and a frame draws a few quads. WebKit draws a 2D canvas on the processor, in its GPU process, where the surfaces' WebGL work waited behind it: a tray sliding in over Play dropped a frame in four. Rounded corners are still cut by the same masks, faded groups are drawn together before they fade, and a lift's landing picture is uploaded while it moves rather than on the frame it lands. Lifts drawn from display lists stay on the 2D canvas, over the GPU's, and the 2D canvas draws every lift when a picture lies over a list.
- 27a73db: A surface's `surfaceLive` display lists no longer draw over the surfaces painted after it. The page draws the lists on a canvas over the one the surfaces are on, so a menu or a side panel with a scroll box over a board had the board's selection outline drawn through it. Where a later surface fills its box, the page now clears what earlier lists drew there.
- f7c9f4b: A surface painted over another now covers what the other's `surfaceLive` content draws. Every surface's display list is drawn on one canvas over every surface's tiles, so a card on a board showed through the list of a dialog opened over it.
- 2684bd1: Answer the browser's own `copy` with the text selected on the canvas. The Edit menu's Copy, and Cmd+C when the canvas has focus, did nothing for static text, and the keyboard copy depended on a clipboard write that came a message after the key. The render worker now sends the selected text to the page when it changes, and the page puts it on the `copy` event's clipboard in the same task. `UiSelectionController.revision` and `GessoRuntime.onSelectionText` are new.
- 66a8132: Add `NativeService`: file pickers, the clipboard, notifications, menus and deep links, asked for the same way in a browser tab and in a desktop window. A tab answers with the web's own APIs; an Electrobun window answers with the operating system's when the shell is given `native: bridge.native` and `createDesktopApp` is given `native: electrobunNative({ Utils, ApplicationMenu, ContextMenu, events, readFile })`. `capabilities` says what the host cannot do (a browser and Linux have no menu bar, a browser gives no paths), and `menu` with `activate` let an app draw its own menu bar from the same source. `createDesktopApp` sends menu clicks and deep links to the front window (`setFrontWindow`), and keeps a deep link that arrives before any window is listening.
- eda3041: The page's own canvases (the surface compositor's and the lifted motion's) now go after the app's canvas in its host, not before it. They are stacked by z-index, so nothing draws otherwise; but the app's canvas is again the host's first, so an embed's `focus()` and anything that focuses the first canvas in the host focus the app, not a canvas that takes no focus. Since every scroll view became page scrolled, that was every app with one.
- 976a126: A scroll view on a board, or under a box with a `transform`, draws right again now that every scroll view is page scrolled by default. A change inside such a view's content (a picture that loads, a popover that opens) was drawn on the canvas, under the board's tiles, which kept what they held before; it now reaches the tiles as any change in the board's content does. A scroll view under a `transform`, as a frame scaled to fit a stage, is scrolled by the render worker: the page shows a surface upright and moved only by its camera, and drew one there out of place.
- 7b044f5: A scroll view inside a box scaled the same both ways (a frame scaled to fit a stage) is scrolled by the page again, its camera at that scale, so a wheel moves it at once instead of waiting for the render worker. Only a view under a turn, a scale that differs between the two axes, or a transform still moving stays on the worker.
- bdb0614: A surface's text draws the same while it pans as once it stops. The page now draws a surface's content on whole device pixels on every frame (`SurfaceHost`), not only once the camera has held still, so a layer is no longer resampled between pixels and blurred while a drag moves it, then sharpened 150 ms after the release. A `cursor` change no longer marks a kept subtree out of date: nothing draws it, and a cover that set `grabbing` for a pan drew every frame on screen again on the press and on the release, the release's at the zoom step's scale, stretched, then sharp once more half a second later.
- 757c4c5: `renderFrame` draws a picture that lands after the quiet limit. Once the pictures that held a frame past its quiet limit have landed, the frame they ask for is run before it is drawn, with a quiet limit of its own from the last landing. Before, a frame of a set height stopped the moment they landed and drew them as placeholders, with none named in `unloaded`.
- 97fa1fd: `renderFrame` waits for a frame's pictures for as long as the thread's pictures still land: `pictureWaitMs` (15 s by default) now counts from the last picture that landed or failed, up to 8 times it in all, not from the start. Eight mocks drawn at once on a cold server each fetched hundreds of pictures that were still landing, and each was cut off at 15 s with every picture named. `mediaLoadsSettled()` gives how many pictures the thread's media modifiers have finished loading.
- 05afb5b: The page shows the picture of a frame that opens a surface only once the worker has no more of that surface's tiles to send (`tilesComing`), for at most 250 ms, not only once the first frame's tiles are up. Shown before, the surface filled in by steps, and the lifts its frame let go of left it blank meanwhile: Mockz's product tray, whose scroll view opens as it lands, flickered.
- b32154f: Send each of the render worker's frames to the page as soon as it is drawn, up to three unanswered. One frame at a time held the next, and the lift changes it carried, for the page's answer, which a worker that went busy just after it could not hear: Play's screen froze half pushed for as long as the worker was busy. Past three, the changes wait and the page's next answer takes the canvas as it stands then, with all of them.
- ac063a5: `ui_press` waits up to `settleMs` (1 s) for the press to change the screen before it answers, so a press that starts a write or a request is answered with its effect. When nothing has changed by then, the answer says so first. `render_frame` given no width says a module that is missing or cannot be drawn first, not only that it needs a width.
- 625a4fe: A tool call that leaves out a required key and sends keys the tool does not take now names them, with the tool's fields and where a key belongs: `input.files is required, and path, content are not expected; the fields are files, summary, request. path belongs inside files[…]: {files: [{path: …}]}.` It said only `input.files is required.`, which left an agent guessing.
- 82198a2: Draw none of the canvas again on a frame of a page-owned scroll, and send the page no copy of a frame that drew nothing on the canvas. A scroll view whose content the page draws drew its whole box again on every frame of a scroll, and since the page shows the worker's frames each one was copied whole to the page: Mockz's flows view dropped up to 136 frames a scroll on a 120 Hz Mac. Its content is now walked through one pixel for the camera, and such a frame sends its surface changes alone (`UiRenderer.canvasDrawn`).
- 4bfe766: A sound that played to its end and was left for five minutes plays again in a Linux desktop app. WebKitGTK gives up the player of such a sound without saying so, after which it claimed to play and stayed at 0. `AudioSink` now loads the source again first.
- fd3c6e9: With `stillFrames`, a `paint` picture whose scale moves is drawn at the scale it lands at on every frame. It was stretched until the scale had held for 120 ms of real time, so a video drawn frame by frame had soft pictures on some frames and not on others, and two exports of it could differ.
- f71be4b: A wheel the worker scrolls a page-scrolled list with now scrolls its whole delta. The page reports each camera the worker sets back to it a frame or more late, and the worker took a report of an older set as the page's own move: it pulled the list back, and the scroll in flight stopped there, 9 to 120 px into a 120 px notch over a form field. Each `set` now carries a `seq`, each `surfaceCamera` report the `seq` of the last set the page applied, and the worker drops a report from before its last set.
- b2675fb: A page with no WebGL2 context (a browser with no GPU or a blocklisted one, which Chrome no longer backs with software WebGL) now shows the views it would have scrolled itself. The surface host tells the render worker it cannot show surfaces (`SurfacesUnavailableMessage`), the worker draws every `pageScroll` view and motion on its own canvas as it does with no page, and the page takes no wheel for a surface sent before the worker heard. Before, each such view was a hole in the worker's canvas that nothing filled: Calcwright's command search showed its list as a blank box in headless Chrome.
- a069ca4: Land a lift in a surface's content among its tiles. The worker draws its landing picture cut by the content's clips, on the tiles' grid at their level, its corner a multiple of eight of their pixels from the content's origin (`SurfaceLiftUpdate.landingTile`), and the page shows it at rest over the tiles that leave it out, through the same WebGL sampling as a tile, mipmaps included. Drawn by the page's 2D canvas, a screen's corners landed up to 42 levels from the tiles at a MacBook's size. While a lift in a surface plays, the page draws it on the surfaces' frames, so the frame it lands on shows its landing there and not on the lift canvas.
- 3ab0f3e: The screen's tools (`ui_*`, `tokens_view`, `render_frame`) check their arguments against their schema, as an application's own tools do. `tokens_view` with `find` as text was answered with the whole theme.
- df48d9f: On Linux in WebKitGTK, a change on a surface shows as soon as it is drawn. A web view that composites without the GPU, as Electrobun's do, shows a WebGL canvas one draw late, so the last change before a rest stayed off the screen until something else was drawn: in Mockz, a row's hover showed after about 350 ms. The page now draws once more after the last change.
- 7b5e082: A wheel notch over a container the page scrolls goes the whole way on a slow machine. When the worker's frames came more than 150 ms apart, the page reported the camera stopped between two steps, placed on whole pixels, and the scroll took that rounding for someone else moving the container and stopped: 31 px into a 120 px notch. A write within two layout pixels of where the scroll put the container no longer stops it.
- 72d4ab5: A container no longer throws for a child of white space only. JSX keeps the space between two things on one line as a child, so `<text>a</text> {/* note */}` in a column gave the column a `' '` string child, and the whole component drew nothing. CSS draws no white space between a flex container's items, so a container now drops it, as it drops `null` and booleans. Any other string still throws: words go in a `<text>`.
- Updated dependencies [c1cbe32]
- Updated dependencies [6485627]
- Updated dependencies [a43bf7a]
- Updated dependencies [bd32958]
- Updated dependencies [3e2fa25]
- Updated dependencies [b6ef2a4]
- Updated dependencies [e4511fa]
- Updated dependencies [329d4ef]
- Updated dependencies [7768b82]
- Updated dependencies [98f29a4]
- Updated dependencies [5280625]
- Updated dependencies [f8aa521]
- Updated dependencies [b12d60b]
- Updated dependencies [602860a]
- Updated dependencies [9401cb9]
- Updated dependencies [b4d68f0]
- Updated dependencies [a8f6bf4]
- Updated dependencies [87b1567]
- Updated dependencies [eca62da]
- Updated dependencies [46c3f0a]
- Updated dependencies [88f667f]
- Updated dependencies [b337001]
- Updated dependencies [ed5591e]
- Updated dependencies [9ab40a8]
- Updated dependencies [0be62d9]
- Updated dependencies [4cd804a]
- Updated dependencies [2684bd1]
- Updated dependencies [bf3a242]
- Updated dependencies [d9813fc]
- Updated dependencies [7ede2e1]
- Updated dependencies [869a307]
- Updated dependencies [52c1ade]
- Updated dependencies [f70007e]
- Updated dependencies [976a126]
- Updated dependencies [74c668c]
- Updated dependencies [602860a]
- Updated dependencies [bdb0614]
- Updated dependencies [97fa1fd]
- Updated dependencies [05afb5b]
- Updated dependencies [0d18aef]
- Updated dependencies [0a842f4]
- Updated dependencies [cf30adb]
- Updated dependencies [82198a2]
- Updated dependencies [7c06fdf]
- Updated dependencies [1b4adf0]
- Updated dependencies [88f4b01]
- Updated dependencies [1dc4493]
- Updated dependencies [7b044f5]
- Updated dependencies [fd3c6e9]
- Updated dependencies [7e38897]
- Updated dependencies [a069ca4]
- Updated dependencies [32da08c]
- Updated dependencies [602860a]
- Updated dependencies [f892dc5]
- Updated dependencies [946df94]
  - gesso-core@0.13.0

## 0.12.0

### Minor Changes

- 4c2e811: `EmbeddedScreen` draws a whole screen inside a box, as a page draws another app in an iframe. The box is the screen's `viewportSize`, measured as it lays out, so the screen lays out for the box and not for the window around it; `device` gives it a device of its own. Its overlays stay in the box, a `StartingInputs` above it does not reach in, and presses inside it reach its controls. A screen inside itself, directly or through another screen, is refused: the box says so, and a warning names the loop. A host that draws screens (a design tool) provides `EmbeddedScreenKey` with the screen it draws and its own name for each screen.
- c4992f7: `renderFrame` names each picture that failed in `failed`, with why, as `srcFailed` says it: every source it was given and why each did not load. A failed picture is drawn as its placeholder, which looks like one still on its way, and before, nothing said so; a compare against such a frame reported the hole as a change. A `borderRadius` that names no step of the theme's shape scale still draws square, and now warns once a name, as an unknown colour name does.
- e4c70d1: A picture drawn smaller than its file is smooth in `renderFrame` from its first frame, as a browser draws it. A still draws each size once, and the smooth copy came only after a size held for two frames, so a shrunk picture had stepped edges. New options: `GessoRuntimeOptions.stillFrames`, `Canvas2DRendererOptions.stillFrames`, and `ScaledImageCache`'s `framesBeforeCopy`.
- 117a745: An element written with a prop no element has is drawn without it, and a warning names the prop once, with the line that wrote it. Before, the builder threw. Under a component's Observable children (`show`, a list), that throw went to RxJS as an unhandled error, so the element and everything in it were not drawn and nothing said why. `UiGraphBuilder.unknownPropsOf(node)` and the node report's `unknownProps` name these props for tools. A throw while building Observable children is now logged with the element's line, and the next value is built.

### Patch Changes

- 776b717: Moving the active cell of a data grid no longer describes every cell again for accessibility. A node whose own record changes, such as its active descendant, its value or its label, leaves the records under it as they were, unless its role changed, or whether it is disabled. An arrow key in a `DataGrid` of 10,000 rows and 14 columns takes about as long as with accessibility off, where it took more than twice that.
- 7edbcd1: A render worker loads the tools an AI agent calls when an agent connects, not before the first frame. A worker that draws one `Text` is 237 kB gzipped instead of 259 when built from the sources, and 277 instead of 288 from the published packages. Its code evaluates in 31 ms instead of 34 in Chrome. What an agent asks while the tools load is answered once they have, in order, and a load that fails is reported as an error of the app and to the agent. Building a tool's description no longer starts the engine's number formatting.
- 5e8168e: Background work no longer sets timers for a time already past. When frames had just stopped and the next refresh was too close for a slice, the queue waited for the refresh after the last frame even when that one had gone by, and asked for 0 ms timers one after another until the next. It now waits for the next refresh, as the slice's deadline already counted it, and starts 2 ms after it, the time kept for a frame that comes then. Over 20,000 simulated runs, timers fell from 466,000 to 61,000; the work done is the same.
- 95137e0: Opening a page does less work. The first frame uses the layout made as the page was built instead of laying everything out a second time, unless something changed in between. A text is no longer measured twice to be given the height it already has. Inherited values such as the theme and the text style are worked out about once per element as a tree mounts, however deeply it is nested. A page of 3,000 nodes opens in about 111 ms instead of 123, and resizing a screen of 500 paragraphs takes 22 ms a step instead of 25.
- 4df7326: What is inside an `inert` subtree no longer scrolls the page around it. `ScrollService.scrollIntoView` moved every scroll container above its node, so a screen drawn small and `inert` in a list, with a `Tour` or a `TabBar` on it, scrolled that list as it was drawn. It now scrolls what is inside the subtree only. The `inert` node itself can still be brought into view, and a screen that is not `inert` scrolls what holds it as before.
- 057edce: Buttons, text inputs, number inputs, selects, checkboxes and switches derive their properties with one small object where they had a chain of RxJS operators, and a binding listens with one object in place of two functions. With their tokens under one subscription as well, a `TextInput` goes from 82.6 to 61.2 KB and each card of a page of sixty from 509 to 387 KB; opening that page is about 6% faster, and a theme switch over 24,600 nodes about 17%.
- c5772f1: Scrolling a lazy list or a data grid sends the accessibility mirror fewer positions. Each frame that mounted or dropped a row used to send the position of everything on screen: 1,135 of them a frame in one data grid, and now 347. While such frames follow one another, only the elements that changed and the focused one are placed on each frame. The rest are placed 120 ms after the last one, and once a second in between, as already happened for a scroll that mounted nothing.
- 7d94a32: The page's accessibility tree now shows the words a container is given after what it holds. A heading holding a button, named by a text that was still empty when the button arrived, was read as the button alone; a status holding a button announced nothing of its words. Over 1,000 random trees and edits, 45 ended with words missing before; none do now.

  A list turned round now ends in the right order in the accessibility tree when the runtime describes the whole tree again, as it does when it cannot tell where a change started. The one in the middle, which kept its place, was never sent, and five rows turned round read e, d, b, a, c. `dropIndexShifts` now sends every child from the first out of place to the last, as a scoped update already did, and the rule they share is exported as `childrenOutOfPlace`. Over 1,000 random trees with every frame described in full, 360 ended in the wrong order before; none do now.

- 079d884: All the tokens a component takes from a `themeTokenCell` with `select` are read under one subscription to the cell, in the order they were bound, and not one each. `select` says what it said. A `Button`, which binds eight, goes from 71.9 to 53.2 KB.
- a60cbcd: Panning a board of many `rasterize` subtrees no longer looks for the ones to draw ahead until the pan has stopped. They are drawn off screen only once no frame has been drawn for a quarter of a second, but after every frame of a pan the search worked out where each one without pixels was, and then found that it was too early: on a board of 1,500, 2 to 3 ms a frame in headless Chrome and 0.6 in Node. It now sees first that it is too early, and once it is quiet it goes through the elements above them once for all of them. The same subtrees are drawn ahead, in the same order.
- 4cf635b: Adding, removing, hiding or showing something on a page whose outer columns have no `role` no longer describes the whole page again for accessibility. The walk started at the nearest node with an accessibility record above the change, and where there was none it took in every node. It now starts at the root there, and keeps what did not change. On a page of 24,600 nodes a row added at the top costs about 0.4 ms of accessibility work where it cost 13 to 18, and describing a whole page takes about a third of the time it did. A list turned round, and rows that move while one of them gets a name, now also end up in the right order in the accessibility tree, and a name that an element takes from its text is no longer missed at times.
- 82ec9e7: Switching the theme repaints and no longer lays the page out again. On a page of 3,000 nodes a switch to dark took 20 ms of one frame, most of it laying out what had not moved, and now takes about 6. Text that names a type role is still laid out again when the new theme sets that role in a different size, weight or family.

  A shadow that changes by itself, such as one that grows under the pointer, is now drawn and cleared as far as it reaches. Before, a frame that only repainted kept using the reach the old shadow had.

- a10f942: A dialog that opens inside an `OverlayScope` no longer takes the focus from what is outside it. Its trap is taken from a `ref`, before its node is in the tree, and until then it counted as a trap of the whole application: a field outside lost the focus to the dialog, or to nothing where the scope was in an `inert` subtree. The trap now waits until its node is in the tree, in the same frame, so a field outside hears no blur. A dialog outside any scope takes the focus as it did.
- 9d7a9b7: A `Row` or `Column` is measured once where it was measured twice. A column asks each item how tall it is and then asks again at that very height; a container with a definite width now keeps the lines of its first answer for the box it came out as, and the second question, with everything it asked in turn, is skipped. Opening a page of 2,000 nodes takes 2,285 measurements where it took 3,606, and laying out 100 cards after a resize takes about a sixth less time. A page that is mostly long paragraphs takes about as long as it did. It is skipped only where nothing inside would answer otherwise, so every box is where it was.
- Updated dependencies [a19cb4e]
- Updated dependencies [776b717]
- Updated dependencies [d048b77]
- Updated dependencies [88345d2]
- Updated dependencies [c4992f7]
- Updated dependencies [95137e0]
- Updated dependencies [e4a0cda]
- Updated dependencies [4df7326]
- Updated dependencies [057edce]
- Updated dependencies [dee98d6]
- Updated dependencies [7d94a32]
- Updated dependencies [8c53ef5]
- Updated dependencies [a60cbcd]
- Updated dependencies [6e4584b]
- Updated dependencies [2fd8226]
- Updated dependencies [7012407]
- Updated dependencies [4cf635b]
- Updated dependencies [bb5d940]
- Updated dependencies [5aa1811]
- Updated dependencies [8b5345a]
- Updated dependencies [e4c70d1]
- Updated dependencies [82ec9e7]
- Updated dependencies [a10f942]
- Updated dependencies [117a745]
- Updated dependencies [9d7a9b7]
- Updated dependencies [a336686]
  - gesso-core@0.12.0

## 0.11.1

### Patch Changes

- Updated dependencies [998f7eb]
  - gesso-core@0.11.1

## 0.11.0

### Patch Changes

- 9ce9d03: The agent's tool list takes `render_frame`'s picture limits from a module of their own, `agent/renderLimits.ts`, not from `agent/render.ts`. Taking them from `render.ts` put its drawing graph in a desktop app's main process, where Bun's bundler left the theme modules lazy and never set up: the app failed on start with "undefined is not an object (evaluating 'parseCache.get')".
- 4c37b4b: A declared font face can say how far it reaches above and below the baseline, as CSS `ascent-override` and `descent-override` do: `{ source, weight: 400, ascentOverride: '140.4%', descentOverride: '32.6%' }`. Lines are laid out and text placed in those metrics in every engine, WebKit's canvas included, which ignores the descriptors; Chrome is given them too. For a build of a font whose vertical metrics differ from the file the application has (an Adobe Fonts kit's Anton reaches 140.4% above the baseline, Google's 117.65%). `declaredFontMetrics` in gesso-core looks them up for a family, weight, style and size, picking the face as CSS font matching does.
- 479774a: A disposed runtime lets go of the streams its props were bound to. A prop bound to a stream that outlives the runtime, such as a theme or a clock shared by many frames, kept that stream subscribed after `dispose()`, and through it the whole tree. A worker that draws frame after frame with `renderFrame` and one shared stream grew by tens of megabytes a frame until it was stopped. `UiGraph.disconnectAll()` stops every binding of a graph, and `GessoRuntime.dispose()` calls it.
- 1c601d5: A declared font family can keep its faces under a name of their own, `faceFamily`, while text still names the family. CSS matches family names whatever their case, so a family `poppins` (an Adobe Fonts kit's) beside a `Poppins` of other files drew in either's faces; `{ family: 'poppins', faceFamily: 'poppins kit', fallback: ['Poppins', 'sans-serif'] }` draws `poppins` in its own faces and `Poppins` in its. The family's tabular twin is named from its face family.
- 2661524: `InspectionService.nodesAt` (and `UiHitTester.hitStack`) take `within`: only that node and what it holds are listed, and nothing else in the tree is looked at. The walk goes straight down to it through the clips, transforms and scrolls above it, as the whole walk would. A design tool that picks inside one frame of a board of hundreds no longer walks every frame on each pointer move only to throw them away.

  The stack under a point also passes over every subtree the point is outside of, as `hitTest` has done since subtree bounds came in. It walked the whole tree before: on a board whose content does not clip, that was every frame's subtree on every pointer move. In isolation, a stack on a board of 3,000 frames went from 13.6 ms to 0.14 ms, and on 10,000 from 63 ms to 0.6 ms.

- d98aa68: `holdUnseen`'s `onChange` is now told where a subtree stands once it is first laid out, `seen` included, and then each time that changes. It used to be told only of changes, so a subtree that could be read from the start was never told anything, and an app that waits to hear before it builds had to guess with a timer. In Mockz, every frame in view waited out its 1.5 s fallback, blank, each time a project opened: the frames in view are now drawn about 1.2 s sooner on the sample in the desktop app. A listener that only acts on `small` and `away` sees no difference; one that acts on `seen` hears it once more, at the start.
- 6bfee51: A surface's camera pan, by the wheel or by dragging, shows the input sooner. To keep each frame's step even, the page compositor showed the pan as the input was a little before the frame, as far back as the newest event could be old (about 9 ms by wheel and 6 by drag at 165 Hz). While the input is still coming, it now reads up to 8 ms nearer the frame, and continues the path along the line through the last 40 ms of events where no event has arrived yet. Measured with `pnpm bench:latency --onscreen` on a 165 Hz display, a board pan by trackpad shows the input 15–20 ms after it rather than 30 (Chromium), and by drag 6 ms rather than 15. Steps stay as even as before. When a hand stops dead, the camera passes the stop by up to 8 ms of the motion, then eases back. When the motion slows first, as hands do, the overshoot is about 1.5 px. The camera still ends exactly where the input did.
- ba9c98d: A change inside a kept subtree (`rasterize`) draws again only the part of it that changed, and a surface sends the page only that part. Typing a character into a design tool's frame used to draw the whole frame again, send all of it to the page, and have the page upload every pixel and remake every mipmap, on each key. Now the cache draws the line being typed, and the page writes that strip into the texture it already holds.

  - `RasterCache.beginFrame` takes a `KeptPlacer`. With it, a change under a kept node marks where the changed node paints and, from the layout's moves, where each moved node was and where it is. The next `draw` clears those parts and walks the subtree culled to them, at the scale and fraction the rest was drawn at, so the pixels are the ones a whole draw makes. The whole subtree is still drawn again when its own paint changed, when what an ancestor passes down changed, when a move the layout could not list happened, or when the parts would cover more than half of it. A part drawn again does not count towards drawing a subtree directly because it changes often.
  - `KeptRaster.partsSince(version)` gives what a repair drew. A surface's layer whose page copy is one version behind is sent those parts as `region` updates, not the whole layer or its bands.
  - `SurfaceHost` keeps a layer's texture storage while pixels of the same size arrive (`texSubImage2D` rather than `texImage2D`). It makes a layer's mipmaps only when the layer is drawn shrunk by more than a quarter of an octave, the first time it is drawn so after its pixels change. Until then the layer is sampled from its own pixels. A layer shown at about its own size, which is how a board shows its frames once a zoom settles, never pays for mipmaps.
  - `UNPACK_PREMULTIPLY_ALPHA_WEBGL` stays on. The bitmaps are premultiplied already, and measured on a 1280×800 layer, WebKitGTK 2.54 took the same 3.5 ms with it or without, while Chromium took 0.05 ms with it and 0.16 to 0.34 ms without.

- e83a266: `Presence` takes a `zIndex`, set on its container. A child's own `zIndex` orders it only inside the `Presence`, which wraps each child in a layer, so a tray or a sheet that slides in through a `Presence` could not be raised over what sits beside it, such as a floating bar, without an extra positioned box around the `Presence` to carry the `zIndex`. Now `zIndex` on the `Presence` does that. The order of the layers inside it is unchanged, so `leaving: 'over'` still puts a departing child over the arriving one.
- 45623fe: `renderFrame` can wait for data a tree is still waiting on. With `awaitFirstValues`, it settles only once every Observable child, and every component whose Observable has sent nothing yet, has sent its first view, up to `settleMs`: a card that fetches its brush SVG before it draws is drawn with it, where at the fast pace it was drawn empty. `GessoRuntime.childrenAwaitingFirstValue()` and `UiGraph.childrenAwaitingFirstValue()` count them, and `UiChildrenBinding.awaitingFirstValue` says it of one. Off by default.
- a714762: Text takes `fontVariantNumeric: 'tabular-nums'`, as a prop, a span field and a text style field, and it inherits. It turns on the font's `tnum` feature, so every digit takes the same width and a number that changes, such as a count, a clock or a price, keeps its width. A canvas cannot turn on a font feature, so the first time text asks for it, the font service adds the family's declared faces again under a second family name with `featureSettings: '"tnum"'`. That name goes in front of the family's stack in every font string, so measurement, Canvas2D and the WebGPU atlas use the same faces. It reaches only families declared with `useFonts`, and only fonts that have `tnum`. Other text keeps its own digit widths, as it does in CSS for a font without the feature.
- 09b98c3: `ShellService.setUiScale(scale)` draws a render worker's whole interface larger or smaller, as an IDE's View › Zoom does, from 0.25 to 4, read back as `ShellService.uiScale`. The runtime lays out at the window's size over the scale and draws at the pixel ratio times it, so text stays sharp; the worker turns what crosses to the page into the page's pixels, and a surface's camera stays the page's, so a board keeps its place and zoom on the screen. Islands take the scale as `IslandUpdate.scale`. `GessoApp` ignores it.
- 622ffab: A surface's zoom draws its layers and tiles again less often while it moves and pauses, and sharp once it rests. Each pause of a zoom used to draw every frame on the board again, and every tile in view, at the exact scale it stopped at. While a zoom moves or pauses, layers and tiles are now kept at steps of a quarter octave, counted from a zoom of 1. A pause in the step they were kept at draws nothing. Zoomed out, a layer is shrunk from the larger pixels it already has rather than walked again, a first level of detail. Once the zoom has held still for 500 ms with the page no longer moving it, layers and tiles are drawn again at the scale itself, as sharp as before. The page samples a layer from its own pixels for a shrink of up to an eighth of an octave, rather than mixing in the next mipmap. On a board of 90 screens in Chromium, a 3 s zoom out walked 42 layers rather than 80 and shrank 66, and a zoom out and back in with pauses walked 291 rather than 468.
- Updated dependencies [435600e]
- Updated dependencies [4890fdd]
- Updated dependencies [54151c1]
- Updated dependencies [4c37b4b]
- Updated dependencies [479774a]
- Updated dependencies [1c601d5]
- Updated dependencies [2661524]
- Updated dependencies [d98aa68]
- Updated dependencies [ba9c98d]
- Updated dependencies [94e82b1]
- Updated dependencies [45623fe]
- Updated dependencies [1471c29]
- Updated dependencies [a714762]
- Updated dependencies [49f763e]
- Updated dependencies [622ffab]
  - gesso-core@0.11.0

## 0.10.0

### Minor Changes

- 1e31083: What AI agents do to an app is written down and shown to the person. Every runtime has an `AgentActivityService`; the agent bridge records each call of a tool that can change something (a command, a screen action, an app's own tool that is not read-only) with the agent's name and what came of it (`changed`, `unchanged`, `declined`, `unasked`, `failed`), and leaves reads out. `gesso-components` adds `AgentActivityToast`, which says each burst of changes once the agent is quiet ("Claude Code made 9 changes: update ×8, create."), and new projects include it. `describeAgentActivity` writes that sentence for any run of entries, and `recordAgentActivity(surface, activity)` records a server's calls the same way. Tool results carry what came of them as `_meta['gesso/outcome']`.
- ae2cd97: An AI agent's `@confirm` command is put to the person in their own words, on the app's own screen, and an agent can tell a no from nobody being asked.

  - **Wording.** Text after the tag is the question, with `{parameter}` for an argument: `@confirm Delete the note {id}?`. For wording from the data, `serve(token, { confirm: { remove: id => ({ title, detail, action }) } })` (and `useChannel`'s `source`) words each command's question on the thread that owns the data. `AgentConfirmation` gains `question` and `agent`, the client's own name from MCP's `clientInfo`, which `mcpHandler` and the dev server now pass through.
  - **In-app dialog.** `renderRoot(App).useAgentConfirm(ask)` (and the single-thread builder's) asks on the canvas before the page's `window.confirm`. `gesso-components` adds `agentConfirmDialog()`, drawn with `Dialog`, and new projects use it.
  - **Answers.** `confirm` may answer `'approved' | 'declined' | 'unavailable'` or `{ unavailable: why }`, as well as a boolean. A hidden window, a browser that suppressed its dialog, an in-app question unanswered for `AGENT_CONFIRM_MS` (110 s) and an app with no way to ask now tell the agent that nobody could be asked and why, where they used to say the person declined or hold the call until it timed out.
  - `messageBoxConfirm` in `gesso-electrobun` shows the question, its detail and which agent asks, with the question's own word on its button.

- bf88d7b: Agents can hear changes without asking. A surface may `watch` (`AgentSurfaceChange`: a resource changed, or the tools did); `agentSurface` and `combineSurfaces` do. `mcpHandler` then opens MCP's GET event stream for a session, answers `resources/subscribe` and `resources/unsubscribe`, sends `notifications/resources/updated` once per burst of changes to a subscribed view and `notifications/tools/list_changed` to every open stream, and says `subscribe` and `listChanged` in its capabilities; a surface that cannot watch still declines the stream with 405. The dev server's endpoint opens the same stream and says when a window with other tools connects.
- 3028448: An agent is told how to operate a Gesso app when it connects: read a channel's `_view` first, a command answers with the view after it, a read-only query reads without moving the person's screen, and `ui_snapshot` with the screen tools covers the rest. `handleMcpMessage` adds `OPERATE_INSTRUCTIONS` after the application's own `instructions`; `operate: false` leaves it out. The dev server answers `initialize` under the name it printed (`agentName`, else the project's folder) before a page connects and after, where it said `gesso` and then the page's title, and it no longer refuses an agent's handshake before any page has opened.
- fee3339: A channel can declare queries, functions that return data, so an AI agent can read what the view does not hold without changing the person's screen. Declare them as `queries: {} as { find(filter: IssueFilter): readonly IssueRow[] }` in `defineChannel` (or as the third type argument of `channel`), and answer them in `serve(token, { queries })` or `useChannel`'s `source`, with plain data or a promise of it. Each becomes a `<channel>_<query>` agent tool marked `readOnlyHint` and `idempotentHint`, described from its JSDoc and `@returns`; it answers with what the query returns and moves nothing on the screen. The Vite plugin writes `ChannelSchema.queries`, checks each answer is plain data, and counts undescribed queries in its agent-readiness warning. New types: `Query`, `QueriesOf`, `QueryHandlers`, `QuerySchema`. `AGENTS.md` in new projects says when to use one.
- dbf00da: `mcpHandler` decides what each agent may do. `authorize(request)` returns an `AgentGrant` (`{ subject?, scopes }`) or null for a 401, and every tool says the scope it needs under `_meta['gesso/scope']`: `<channel>:read` for a view, a query or a view resource, `<channel>:write` for a command (which includes read), `screen` for `ui_*`, `design` for `tokens_view` and `render_frame`, and `app:read` or `app:write` for an app's own tools (`AgentToolDefinition.scope` overrides). `@scope name` on a command or query gives it its own; on the token, it names the channel's scopes. An agent is listed only what its grant holds, a call outside it gets HTTP 403 with `WWW-Authenticate: Bearer error="insufficient_scope"`, and `around` is told the grant. With `oauth: { resource, authorizationServers }`, a 401 points at the protected resource metadata (RFC 9728) that `mcpHandler` answers at `/.well-known/oauth-protected-resource`, also given by `protectedResourceMetadata`. `token` still works and grants every scope.
- d5baf99: The screen tools say they act as the person, and an application can mark a control an agent must not act on without the person's approval. `agentConfirm` on any element (a string is the question, `true` asks one written from the control's name, `false` lets a control inside a marked one through) puts an agent's `ui_press`, `ui_type` or acting `ui_key` on it, or on anything inside it, to the person first through the same `confirm` as a `@confirm` command, the app's own dialog included. The outline marks such a control `(asks the person first)`. A person's own clicks, and what is drawn and announced, are unchanged. `GessoRuntime.agentConfirmAt` answers which mark applies, and `uiSurface` takes `confirm`. New projects mark their Reset button.
- bf24788: `AnimatedList` is a list whose rows enter and leave in place.

  - A row that stops appearing keeps its slot for as long as its `exit` runs; then its slot closes on the clock, timed by `layout`, and the rows after it follow it up, its gap included, before the row goes. Because the close is a tween on the clock, a held clock scrubbed past the exit shows the gap close, and scrubbed back shows it open. A row that arrives pushes its neighbours aside by `animateLayout`. Props: `children` (keyed), `enter`, `exit`, `timing`, `stagger` (`{ each, start?, limit? }`: the rows that arrive in one change enter one after another, in list order), `layout` (`AnimateLayoutOptions` or `false`), `direction`, `gap`, `width`, `height`, `exitTimeout`.
  - It shares `Presence`'s keyed bookkeeping rather than copying it: a row that comes back mid-exit keeps its node, the exit's fallback runs on the clock, and on a holding clock a row scrubbed to the end of its exit is kept, so scrubbing back brings it back.
  - The inspection report gives a row's motion the list's `exit`, as it does a layer `Presence` shows.

- 902fd51: Work between frames runs in slices, after the frames and the inputs. The runtime has a background queue (`BackgroundWork`): each job does a piece of its work up to a deadline and says whether it has more, the most urgent first (`BackgroundPriority`), and the thread is given back between pieces, so an input or a frame that arrived meanwhile runs before the next one. Nothing runs while a frame is armed. While frames are coming a slice ends before the next frame is due, from the display's period as the frames show it; when they have stopped a slice is at most 8 ms. The renderer's work ahead (`prepareAhead`) is one such job. An application posts its own with `ctx.inject(BackgroundWorkService).post(job)`.
- 0b322fb: Text follows the browser's text-size setting. A person who set their browser's text size to 20 rather than 16 gets every font size, line height and letter spacing in the application drawn a quarter larger, runs of a paragraph included, and the tree is laid out again at that size; before, a canvas app drew its written sizes whatever they had asked for. The shell reads the size `medium` resolves to, so a host page's own stylesheet cannot hide it, at start-up and whenever the window comes back to the front. It reaches the tree as `textScale`, an inherited environment value (`UiEnvironmentKeys.textScale`) the runtime writes on the root; `textScale={1}` on an element keeps its subtree at its written sizes, and `createApp({ textSize: 'fixed' })` or `createSyncApp(...).textSize('fixed')` turns it off. `ShellService.textScale` reports the scale, and `GessoRuntime.setTextScale` sets it.
- d883441: Waits that change something on their own run on the clock where they are drawn, so a design tool playing a screen slowed, paused or scrubbed sees a toast leave, a tooltip open and an exit's fallback end when its motion says they would.

  - `AnimationService.after(ms, fire, { clock })` and the modifier host's `after(ms, fire)` call `fire` once `ms` have passed on the clock, and return the way to call it off. On a slowed clock the wait is slowed; while it is paused it holds and asks for no frames; a seek past it fires it; on a settled clock it never fires, so a board's picture of an open toast stays open. Without a clock it is a plain timer, as before.
  - `AnimationDriver.after(ms, fire, clock)` is the wait itself, measured from the first frame after the call.
  - `Toast`'s `duration`, `Tooltip`'s `delay` (the component and the `tooltip()` modifier) and `Presence`'s `exitTimeout` use it. They used to count real time whatever the clock: at a quarter of the speed a toast left before its entrance had finished.

- 7f93fc0: `batch(run)` holds back every computed whose sources `run` changes until it ends, then works each out once, and a computed that follows them once after them. Moving every block of a long document down a page wrote each block's place in turn, and every computed that followed the places (the document as a file, its history, its pages) was worked out again for each one. Only computeds wait: a cell written in the batch has its value at once and its own subscribers hear it at once, a computed read inside the batch works out what is waiting first so it is never stale, and a batch inside a batch ends with the outer one. In Calcwright, an edit near the top of a 1,200-region worksheet that pushed the rest down did not finish in two minutes; with the push as one batch, run once a frame, it takes 0.4 seconds.
- 457251a: A right-click opens a menu again. The browser's own is held back over the canvas, and nothing took its place, so right-clicking a field, selected text or a link did nothing. `ContextMenus`, wrapped round an app's root once, offers Cut, Copy, Paste and Select All on a text field (focusing it first, as a browser does), Copy on selected text, and Open Link in New Tab and Copy Link on a `Link`. It answers only what nothing inside answered, so a node with its own `contextMenu` keeps it. `EditingService` gains `cut`, `copy`, `paste`, `selectAll`, `copyText`, `selectedText` and `focusedField`, which it does through the shell's clipboard. Both `create-gesso-app` templates wrap their screen in it.
- 4f5fff4: A Gesso app can be one panel of a page that is not Gesso's. `embedSurface(element, options)` from the new `gesso-framework/embed` entry mounts an app with the defaults a shared page needs: history in memory, so the page keeps its address bar; the title and the leave warning sent to `onTitle` and `onLeaveWarning`, so the page keeps its own; and Tab able to leave. `hostChannels` serves channels from the page's own thread, its state as their views and its callbacks as their commands, alone or in front of an application worker that serves the rest. The new `gesso-react` package is the same as a component and a hook: `<GessoSurface>` mounts and disposes the app with the component, and `useHostChannel` gives it a component's props and callbacks.

  Tab can leave an app at either end of its tab order. `createApp({ tabExit: true })` moves the page's focus to the control beside the host when Tab passes the app's last stop, or Shift+Tab its first, and Tab from the page lands on the app's first or last stop. It used to wrap inside the app, which in a page with other controls was a keyboard trap. A trap such as a dialog still wraps. `UiFocusManager.edgeExit` and `GessoRuntime.onTabExit` are the runtime's half. `createApp` also takes `onTitle` and `onLeaveWarning`, for any app whose page is not its own.

- faf6c3d: Ctrl/Cmd+F works out of the box. The runtime tells the shell whether a `FindBar` is mounted, and the shell takes the shortcut from the browser exactly while one is, so an application with a bar no longer has to know to pass `interceptFind: true`, and one without keeps the browser's find. `interceptFind` still overrides it either way. `FindService.hasBar` says whether a bar is mounted, and `ShellService.claimFindShortcut` is the request behind it. Both `create-gesso-app` templates now mount a `FindBar`.
- 7125117: `FrameService.afterLayoutListeners(run)` runs `run` once every layout listener of the frame being laid out has been told its box, before the frame is drawn, and what it changes is laid out in the same frame. The same function asked for again before it runs runs once. For work that follows many boxes together: Calcwright pushes a worksheet's regions apart as each is measured, and a long worksheet opening has hundreds measured in one frame. Done in each region's listener, the push ran once per region, and opening a 300-region worksheet took 17 seconds; done once after them all, it takes about one.
- eaa88b3: `InspectionService.capture(node, scale)` gives a node as the window last drew it, as a PNG, at its box as drawn. A design tool's agent takes pictures of a live frame with it at moments it chose, such as a prototype's motion seeked along a held clock. Only a Canvas2D window is read back; otherwise it says why, as text. `LayoutEngine.drawnBox(node)` is the box it cuts: through the node's own transform as well as those above it, so a frame scaled to fit is taken at the size it is drawn.
- 47b87fd: `ScrollService.keepInPlace(node, { at, for })` holds a node, or a point in it, where it is on screen through the layout change you are about to make. After the next layout the scroll containers above it scroll by however far the layout moved it, on both axes, innermost first, as far as they can. The runtime already did this for the focused node, vertically; this is the same for any node and any change. In Calcwright, a click that opens a drawing folds the palette and opens the inspector, and the shape under the pointer moved 340 px away; held, it stays under the pointer. `for` keeps holding through a change animated over several frames, and the call returns a function that lets go early. `LayoutEngine.screenPoint` and `holdAdjustments` are what it is built on.
- 38a7c25: Scroll containers scroll from the keyboard. The arrow keys move the container around the focused node by 40 px, Page Up and Page Down and Space (Shift+Space back) by its height less an eighth, and Home and End to its ends; with nothing focused they move the largest container on screen, as a browser moves the document. A nested container at its end hands the key to the one around it. It is the last default a key gets, so a component that binds the same keys, a focused field moving its caret, and Space pressing a focused button are all unaffected, and a key held with Ctrl, Alt or Meta is left to the shortcut it is. Before this a keyboard-only reader could not get past the first screen of a pane that was not a list. `UiKeyboardScroller` is the default, passed as `scroll` to `UiKeyboardController`.
- 8d8fc32: `keyframes([...])` takes a motion through several stops over one duration: a press that overshoots and settles, a notice that nudges, a badge that pulses.

  - `motion({ state: keyframes([{ at: 0, scale: 1 }, { at: 0.4, scale: 1.15 }, { at: 1, scale: 1 }]), duration: 'slow' })`. Each stop is a motion state at `at` (0 to 1); a stop's `easing` is the curve to the next. A channel with no stop at 0 starts where it is, one with no stop at 1 ends at rest. `{ repeat: true }` loops it while it is the state.
  - Each channel runs as a `UiKeyframes` animation on the driver, on the clock where it is drawn, so slowed play, scrubbing (`holding` and `seek`), `endsOn` and a settled board work as they do for any tween. The modifier host has `keyframes(cell, stops, options)`.
  - The inspection report gives a keyframed motion's stops as written, `keyframes: [{ at, ...channels, easing? }]` and `repeat`, for a handoff to write as `@keyframes`, both when the state is written as keyframes and when a bound state gives them (`motionKeyframesPlaying(args)` in `gesso-core` says which a modifier is playing).

- a3912c6: A node's inspection report says how its motion modifiers move it. `UiNodeReport.motion` lists each `motion`, `animateLayout` and `sharedElement` modifier with what it was given: the channels `initial` starts from (`{ opacity: 0, y: 12 }`), a `state` that is not rest (or `'bound'` when it follows a stream), the duration and easing as written (a token name, milliseconds, or a CSS curve), a spring, a delay, the shared name. A design tool's handoff writes keyframes from it, and its checker finds timings written in milliseconds. `motionReports(modifiers)` builds it. On what `Presence` shows, the motion's `exit` is Presence's exit, which the motion is given only once the layer is leaving.
- 4102960: `stagger(index, { each })` gives a list that enters one row after another, in the design's own names.

  - `motion({ delay: stagger(i, { each: 'fast' }) })` waits `i` times the vocabulary's `fast` where the row is drawn, so a design that changes `fast` changes its lists with it. `start` is how long the first row waits; `limit` is the last index that waits its turn.
  - A motion's `delay` also takes a duration name, `delay: 'fast'`. `delayIn(motion, delay)` resolves either to milliseconds.
  - The inspection report says a staggered row's turn as written, `stagger: { index, each, start?, limit? }`, and a named delay as its name, for a handoff to write as `transition-delay`.

- c143005: `tokens_view` gives the motion as well as the theme: each duration in milliseconds, each curve as CSS, and each spring with how long it takes to settle and its move as a CSS `linear()` curve. `find` takes a `duration` in milliseconds and names the nearest. A design editor gives the motion it designs in as `motion` beside its themes (`renderThemesWith`). `springCurve(spec)` in `gesso-core` gives a spring's settle time and curve for code that has no springs.
- 6b7673e: `createApp({ opaqueCanvas: true })`, and `.opaqueCanvas()` on `createSyncApp`, ask for the canvas's 2D context opaque, so the browser may draw its text with subpixel (LCD) antialiasing, as it draws a page's text on Windows and Linux. A browser draws subpixel text into a 2D canvas only when the canvas is opaque: measured in Chrome on Linux, the same line had 1,539 colour-fringed pixels as page text and on an opaque canvas, in a worker too, and none on a see-through one. Off by default, because what the application does not paint is then black, and because on an opaque surface Canvas2D draws text every frame instead of copying it from the see-through canvases it keeps text and scrolled content in, whose copies would be grayscale. Text in an opacity group or a `rasterize` subtree, and all WebGPU text, stays grayscale. `CanvasSurface` and `createCanvasSurface` take `{ opaque }`; on an opaque surface `Canvas2DRendererOptions.textCache` and `scrollLayers` default to false.
- 4facdb3: The motion report says how an overlay panel leaves. `motion()` takes `exit` and `leavesAfter`, for the report only, and `inspectNode(node).motion` carries them. A Popover or Menu reports its exit, and a Toast also reports its duration as `leavesAfter`, so a design tool that draws the panel open can still hand off how it goes.
- 38a7c25: An application can name its page. `ShellService.setTitle(title)` writes `document.title` from either thread, and a route takes a `title`, a string or a function of the params and query it was navigated with, such as `({ params }) => 'Message ' + params.id`. The deepest route in the match that has a title names the page, so a layout's title stands for children that have none, and a match with no title at all leaves the page's own title alone. `RouterService.title` has the current one. Before this every tab, history entry and bookmark of a Gesso app had the same name.
- 9591cee: Pictures are made ahead of a scroll. After each frame, in the gap before the next, the runtime has the Canvas2D renderer record and rasterise the `paint` nodes within a screen of the view that have not been drawn yet, nearest first, for at most 4 ms a turn (`UiRenderer.prepareAhead`, `PaintPictureCache.prepare`). The frame a plot or a drawing scrolls into view in then copies a bitmap instead of running its painter, which on a long Calcwright worksheet was 1.5 to 2.5 ms of each such frame. `LayoutEngine.allPaintNodes` lists the laid-out `paint` nodes, and `LayoutReader` gains the optional `allPaintNodes` and `screenBox` a renderer reads them through.
- 37dd0d6: `Presence` takes `leaving: 'over'` to paint the departing child over the arriving one while both are on screen. The default `'under'` keeps today's order, where the arriving child slides or fades in over the one that goes, as a pushed screen or a presented sheet does. Use `'over'` when what leaves uncovers what is under it, such as a screen popped back off or a sheet dismissed. It is read each time the children change, so a player can set it for the direction of each move.
- d2f22d3: A design tool's scrubber runs springs back, and knows how far to reach.

  - On a holding `UiClock`, a spring moved back is worked out again from its start, so it runs back the way it came and forward again to the same values; moved ahead, it follows all the way there rather than 64 ms a frame. It used to hold at its end.
  - Moved back into an animation's delay on a holding clock, a tween or spring shows where it starts, not where it had got to.
  - `AnimationDriver.endsOn(clock)` and `AnimationService.endsOn(clock)` say when the last animation running on a clock ends, in its time: delays and springs included (a spring's time to rest is worked through once), repeating ones left out. Every animation gains `totalMs` and `endsAt(now)`.

- 8976f73: `InspectionService.startInputs(anchorId, inputs)` starts a live component again from new inputs, the way `StartingInputs` starts a component when it is made. The component keeps its node and its state, and each input becomes the parent's again when the parent passes a new value for it. A preview (`previewInputs`) holds the input against the parent instead. A later call replaces the earlier one, and `null` gives every input back to the parent. A design tool's player uses it when a flow's next step shows the same screen with other inputs. The screen stays, so a sheet that the step closes plays its exit, a tour glides to the step's stop, and the sheet's own Close still works afterwards.
- 6d7e31b: `swipeToDismiss` lets a person swipe an element away, and `Drawer` and `Toast` take it as a prop.

  - `swipeToDismiss({ direction, onDismiss })` is built on `draggable`. Past `distance` (half the element's size) or flicked faster than `velocity` (500 px/s), the element leaves by its edge on the clock where it is drawn and `onDismiss` is told; returning `false` keeps it, and it springs back. Short of both, a `spring` brings it back from the release velocity. `fade` fades it as it goes; `onSwipe` hears the distance. It moves the element through a motion layer of its own, so it composes with `motion`.
  - `Drawer`'s `swipeToDismiss` closes it with a swipe towards its edge, the dim following, as Escape would. `Toast`'s flicks it away towards the side it is pinned to, fading. Both are off by default and only while `dismissible`.
  - The inspection report gives a `swipeToDismiss` modifier as `{ kind: 'swipeToDismiss', direction, distance?, velocity?, fade? }` and its timing.

- c048bfe: `tokens_view` finds the token for a value. Give it `find` with a `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `color`, `spacing` or `radius`, and it answers with the tokens that match, nearest first, instead of the whole theme. A `lineHeight` under 4 is a multiple of the font size. An agent that copied a screen from code had to read every token to find the one for `14px` or `#3B82F6`, as the agent building Mockz's sign-up mocks did.
- f495c82: `Tour` takes `blocks` (`outside`, the default; `all`, which takes presses on the target too, for a step that only explains it; `none`, a dim that is only a picture), a hole `radius`, both for the tour or per step, and a `dim` colour. The hole's radius glides with the hole. While the dim takes presses, the card is modal and controls the target, and `ui_snapshot` leaves what a modal record controls in reach: an agent's outline of a tour lists the card and the lit element, not the page under the dim. What the card controls may be a plain row with no semantics of its own: a `UiHost` with `within` (Gesso's runtime has it) keeps the records inside that row in reach. `reachableRecords` is exported from `gesso-framework/agent`, so a tool that reads a screen in its own words leaves out the same records. HighGuide's walkthroughs block clicks on the target for the steps that only explain it, round a chip's hole, and dim in black at 0.7.
- d5cae5f: `AnimationService.waitsOn(clock)` says when the last wait on a clock (`after`) is due, as `endsOn` says when its last animation ends. A design tool's filmstrip reaches a toast's exit with it. A wait asked for with `after(ms, fire, { clock, fallback: true })`, an exit's safety net, is left out; Presence's and the overlays' own exit fallbacks are asked for that way.

### Patch Changes

- a978fa8: A frame that adds or removes nodes is now drawn in part. A tooltip, a menu or a select list that opens or closes used to draw the whole surface. `LayoutEngine.takeMoves` now also describes three more changes. A node laid out for the first time is drawn where it is. A node taken out of the tree is drawn over where it was, through the parent it was taken from: `UiGraph.setNodeRemovedListener` passes that parent, and `LayoutEngine.detachNode` takes it. A node whose own layout changed, such as a clip let go, is drawn over its whole extent as it was. A node whose only change is its children is not drawn as itself: each child added, removed or reordered is drawn on its own, so an overlay layer the size of the surface no longer counts as damage.
- 11adb0b: Agents now hear about errors and can look at the window.

  In a render-worker app, every agent tool's answer ends with a line naming the errors the app hit since that MCP session's last call: the newest three kinds, the same error counted once with how many times it came, each with the first source line outside Gesso and Vite, and how many more. A new session hears about the errors since the last call of any session, so a client that opens a session per call still hears them. An error the answer already names is left out. `AgentNoteCall` has the answer's `answer` text. `renderRoot(App).useAgentNote(note)` replaces that line with the app's own, and `gesso-framework/agent` exports `errorNote`, `notedSurface` and the `AgentNote`, `AgentNoteCall` and `NotedError` types to build one. `ApplicationAgentParts` takes an optional `note`.

  An element's prop that is not known, or not valid, now says where the element is written when the element has a source (as compiled for development): `The element is written at src/Chip.tsx:12:5.`

  The new `ui_screenshot` tool answers with a PNG of the window, of one control's area (by ref, or role and name), or of a region, at a scale. `GessoRuntime.capture(area, scale)` draws it from the Canvas 2D renderer, and `UiHost` has an optional `capture`. Other renderers answer that the app does not let agents look.

  Refs are now the same for every MCP session of an app, so a ref read in one call still names its control from a new session. A ref the app never gave out is refused with that said, and a ref whose control is gone says so; neither falls to another control.

  The first answer after an action, with nothing read before it and no dialog or menu open, is the area the acted control is in (its nearest group, toolbar, form, list or other landmark, else the controls beside it) instead of the whole window.

- 11adb0b: The screen tools name controls as `flow_play` does: `ui_press`, `ui_type`, `ui_focus` and `tokens_view` take `label` as well as `name`. A name alone that matches more than one thing is settled by the action, so `ui_press {"label": "Sign In"}` presses the Sign In button and not the "Sign In" title above it; matches the action could all be taken on are still an error listing each with its role and ref.

  A modal layer inside an `OverlayScope` hides only what is behind it in that scope, as its focus trap holds only that scope: a dialog open in one of a design tool's frames no longer hides the tool, and the frames before it, from an agent's outline. Several modal layers open in different scopes are each said, grouped by name, and the first answer of a session after an action is the whole window, not one frame's dialog. Any node marked `states: ['modal']` is a modal layer, as a dialog a screen draws in place is. `UiHost` has an optional `modalBound`, and `GessoRuntime` has `modalBound(id)` to serve it.

- 4fd174b: The screen tools say when the application's code threw as it loaded. When the app threw as it started, `ui_snapshot` and the others answer with what was thrown and where (`ReferenceError: Each is not defined at App (src/App.tsx:88:12)`) instead of "The application has not started yet.", and a saved fix that hot-swaps the root now starts the app, where before it stayed unstarted until the page was reloaded. When a later change threw as it loaded, the outline comes back headed with the error and a note that it is the screen from before the change. A render worker whose tree throws during `init` now has no runtime, not a disposed one.
- e7e0e70: The screen tools answer with less. `ui_snapshot` takes `ref` (a control and what is in it), `within` (what is under each control or group whose name has these words, ignoring case) and `role` (only the controls of that role), alone or together; without them it reads the whole window as before. `ui_press`, `ui_type`, `ui_focus` and `ui_key` now answer with what changed since the outline the agent's MCP session last read: each changed line with the lines it is under, the control acted on, what has focus and a `Gone:` line, up to 120 lines. With nothing read before, they answer with the dialog, menu or list open on top, else the whole window, and `full: true` gives the whole outline. While a modal layer is open, what is behind it is left out of the outline and a control there is refused, as it takes no input from a person either.

  `render_frame` sends its PNG once, as the image. Its structured content no longer carries the same PNG in base64 as `data`, which went over some clients' limits at scale 2; it carries `bytes`, the PNG's size, instead. Through WebMCP, which has no image blocks, the picture is still in the structured answer.

  `AgentCallContext` has a new `session`, the MCP session a call belongs to, and relays name it in `_meta` under the new `AGENT_SESSION_META` (`gesso/session`), as they name the agent under `AGENT_META`. The Electrobun screen relay now passes the caller on to the window, so a screen action asks the person in the agent's name there too.

- 428d174: A channel's command tools no longer carry the view's JSON Schema as `outputSchema`; the `<channel>_view` tool still does, and a command still returns the view as `structuredContent`. Repeating it on every command made the issue tracker's tool list about 200 KB, which an agent paid for in context before its first call. A command whose call leaves the view as it was now says so ("the view is the same as before"), where it used to answer as if it had done something, so an agent learns that an id it sent matched nothing.
- 0aeadf0: A `batch` that holds thousands of computeds works them out without running out of stack. Each computed it worked out could read another, and that read started working out every held computed again, one level deeper each time: Calcwright opening a worksheet of a few hundred regions threw "Maximum call stack size exceeded" from a region's computed. A read while the held computeds are being worked out now brings just itself up to date, which it did already.
- 6a135b9: A `ctx.bounds()` cell listens to layout only while something subscribes to it: a binding, a `computed`, a `ctx.effect` or a `pipe`. A cell read only with `.value`, in a pointer handler, asks the layout for the box when it is read. Every layout listener costs a box read on every frame of every scroll, and a Calcwright worksheet with a bounds cell on each of a few hundred regions spent 3 to 5 ms of its worst scroll frames telling them. `UiModifierHost.onLayout` now returns a function that removes the listener before detach, which is what lets the cell stop.
- 2b8ff6d: Canvas2D draws only what changed. When the runtime reports which nodes a frame changed and no box moved, the renderer clears and draws again only the rectangles those nodes cover, and walks only the nodes that reach them. The rest of the canvas keeps the last frame's pixels. A caret blink, a hover tint or a focus ring now costs the walk and raster of one control, not the whole screen. In `pnpm bench:frame`, one node repainted in a 5,001-node tree with every row on screen went from 2.85 ms to 0.12 ms.

  The whole canvas is still drawn when the change is not local: the first frame, a resize or a new pixel ratio, a restored canvas, a font that loaded, any box that moved (a transform or sticky node included), a change on the root (a theme), a turn above the change, the inspector's overlay, a scroll above a lifted node, a lifted node drawn at a lift boundary, or damage over half the canvas. Anything drawn by the clock rather than by a property (a video, a picture stretched while its zoom moves, a caret) is drawn again where it was on the next frame.

  A fading scrollbar redraws only its thumbs. The runtime's fade timer no longer marks the root: it asks for a frame with the new `UiScheduler.repaint()`, which runs a frame though nothing is dirty, and the renderer draws again where it drew a thumb last frame. A container is marked once, when its bars have gone, and `LayoutEngine.scrollbarsShowing(now)` lists the containers whose bars are showing. A node lifted to the top layer (a shared element in flight, a dragged item) no longer forces whole frames: a partial frame draws the lifted nodes over what it redrew, and a change to a lifted node's ancestor redraws the lifted node where it is drawn.

  `Canvas2DRendererOptions.dirtyRects: false` turns this off. `Canvas2DRenderer.damageStats` counts whole and partial frames. WebGPU still draws every frame whole.

- 5f15884: The application worker sends what changed outside a command once per task instead of once per emission. A store that wrote three view keys in a row sent three messages, and a stream that emitted ten times before the task ended paid a structural diff and a structured clone for nine values the render worker never drew; each key's newest value is now compared and sent together, by a microtask, when the task is done. A command's patches still leave together the moment it returns, and anything else sent (an error, a full resend) still goes out after everything published before it. Code that publishes outside a command and reads the port straight away, a test above all, awaits a microtask first.
- 9149554: A channel message of very many patches reaches the render thread. Queued for the next frame, its patches were spread into one `push`, and a message of more than a call takes arguments (a Calcwright worksheet of plots changing thousands of points at once) threw "Maximum call stack size exceeded" and was lost. They are queued one at a time now.
- 7539aa2: The keys that scroll a page no longer scroll it under an application that uses them. In a worker, the shell could not wait to hear whether Down was used, so with a menu open in an embedded app, Down moved the highlight and scrolled the page as well. The runtime now says ahead of time which of the arrows, Page Up and Down, Home, End and Space it will use at its focus, and the shell cancels those and no others. A key is claimed when a key handler from the focused node up is marked with it, when a role on that path owns it (a menu, a list, a grid, a tree, a slider, a tab list, a toolbar and others), or when the keyboard's own scroller would move a pane with it, only the way the pane has room to go. A key nothing will use still scrolls the page.

  `keymap` marks its handlers with their keys. `claimKeys(handler, keys)` marks one written by hand, `claimedKeysOf` reads a mark, `keysClaimedOnPath` works out the claims for a focus, `isScrollingKey` and `SCROLLING_KEYS` name the keys, and `UiKeyboardScroller.wouldScroll` says whether a key would move a pane without moving it. `GessoRuntime.onClaimedKeys` and `claimedKeys()` give the set, and the render worker posts it as a `claimedKeys` message.

- 37ff089: The Menu key and Shift+F10 open a context menu. The keyboard controller sends the focused node the `ContextMenu` event a right-click sends, so `ContextMenus` and the `contextMenu` modifier answer both without asking which. With nothing focused, it asks the text node the canvas selection ends in. A key listener that calls `preventDefault()` takes the key. The event has no buttons and no modifiers, so Shift+F10 does not read as a Shift-click.

  The runtime opens the menu from under the caret in a field, and otherwise from the focused node's lower left, kept inside the canvas. `KeyboardControllerOptions.contextMenu` takes that point (`menuAt`) and the node to ask when nothing has focus (`unfocused`), `isContextMenuKey(key, modifiers)` says which keys ask, and `UiSelectionController.endNode` is the text node a selection ends in.

  The worker shell cancels both keys on the spot, as it cancels Tab, and the editing proxy's textarea and the semantics mirror hold the browser's menu back, so the browser's menu no longer opens over the app's.

  `ContextMenus` no longer shows a blank row between Paste and Select All, or between a link's items and a field's: the rule is drawn above the item that starts a group, and there is no empty item for the arrows to stop on.

- 9c63d9a: Edges are sharp at every display scale. Layout keeps its fractions, as Chrome's does, but backgrounds, borders and clips are now painted on whole device pixels, as Chrome paints them: a box at 10.4 had a soft edge, a 1px border at 1.5x covered two half-strength pixels, and boxes that met at a fractional edge left a faint seam. Both renderers snap through the same rule, and only under a plain translation, so a node scaling or turning is left where it is. The canvas's backing store is also sized from the browser's `device-pixel-content-box` where it reports one (Chrome, Firefox), so a canvas at a fractional position or on a 125% or 150% display is no longer resampled as a whole by a pixel; the logical size is nudged by under a device pixel to match.
- cb5b0fd: DOM islands: a box in the layout that a real DOM element covers, for what a canvas cannot be. A password manager, the browser's autofill and a phone's one-time-code suggestion fill only a real `<input>`, and a map, a payment field or an embedded editor comes as DOM.

  `NativeInput` in `gesso-components` is a text field whose text is a native `<input>`. The canvas draws its label, frame, focus ring and message. Fields with the same `form` are one `<form method="post">` on the page, so Chrome sees a username field and a password field as one sign-in form. Enter submits the form with `requestSubmit()`, which a password manager watches for. A sign-in button drawn on the canvas calls `IslandService.submitForm`. The shell registers the field with `createApp({ islands: [nativeInputIsland] })`. Only the field you type in shows its DOM text, and the canvas draws every other field in the same font.

  For an island of your own, declare a token with `island<Props, Event>(kind)` in the contract module. Register a factory on the shell with `provideIsland(token, factory)`, or with a function that imports the factory when the first island of that kind mounts. Put it in the tree with `<Island of={token} props={…} onEvent={…} />`. `elementIsland(create)` makes the element once. `islandController()` posts messages to the element. The `standIn` rule hides the element while its box moves and draws the island's children in its place.

  On every frame the shell places each element over its box, snapped to device pixels. Scroll containers clip the element. Overlay entries and sticky nodes cut it away where they cover it, so a menu opened over a field shows and takes the press. A menu's transparent backdrop makes the element ignore the pointer without hiding it. An island is a tab stop. Tab, Shift+Tab and an unused Escape in the element go back to the app's focus order. A wheel over the element scrolls the canvas unless the element keeps it. The semantics mirror points at the element with `aria-owns`. The island host loads as a separate chunk, only for an app that registers islands. The element is one frame behind its box while the box moves. The islands guide has the measurements.

- aa5c02b: A frame that only scrolls no longer reads every flow layout listener (`measureFlow`, `onFlowLayout`). A scroll changes no node's place in the layout, but the notifier read each listener's record on every frame to find that only the scrolled list had changed: a few hundred reads a frame on a long Calcwright worksheet. `LayoutEngine.flowVersion` now changes with every record box written, shifted, made or dropped, and `LayoutEngine.takeScrolled` names the containers whose offset changed. When the version is the one of the last walk, `LayoutNotifier.notify` reads only those containers and the nodes given their first listener since.
- 38a7c25: A font family's faces now relay the page out once between them, not once per face. Every notice from `FontService` drops every measured width and lays the whole tree out again, about 17 ms for a 5,000-node page, and a family of four weights that arrived a frame or two apart paid that four times at start-up. The listener now hears a family once all of its faces have settled, or 100 ms after the first of them did, so one slow face cannot keep the rest of the text in the fallback.
- a2525d7: `renderFrame` draws a delayed entrance where it lands. A screen whose only animation was `motion({ initial, delay })` was drawn with that element missing: its next frame was asked for on a real timer the frame's own clock never saw, so the picture was taken after three quiet frames, before the entrance began. The frame's clock now jumps to the time an animation waits for, up to 1.5 s into the frame. `GessoRuntime.wakeForNextAnimation(now)` says when that is and asks for the frame.
- 38a7c25: A render worker no longer posts its frame metrics to the main thread when nothing there listens. Each `frame` message is a structured clone of nested timing objects, sent every frame, and a `createApp` without `onFrame` dropped every one of them. The shell now says in `init` whether it wants them (`frameMetrics`), and the devtools tap asks for them itself, since its action log closes each entry on one.
- 38a7c25: Pictures and icons are sharper. The copy of an image kept at the size it is drawn is now resampled at high quality instead of the browser's default low setting, which skipped source pixels once an image was shrunk to less than half its size, so a photo made into a thumbnail shimmered and its edges stair-stepped; the copy is made once per size, so the better filter costs nothing per frame. Icons are rasterised at the display's real pixel ratio instead of always at 2x, so they are no longer resampled, and soft, on 1.25x, 1.5x and 3x screens, and they are drawn again when a window moves to a screen with another ratio. `IconRasterizer` takes `setScale`, `pixelScale` and `onScaleChange`, and `IconSpec` an optional `scale`; a rasteriser an application supplies keeps the scale it was built with.
- 38a7c25: A text field can ask for a phone keyboard and for spellchecking. `EditableText` takes `inputMode` (`'numeric'`, `'decimal'`, `'email'`, `'tel'`, `'url'`, `'search'`) and `spellCheck`, and the shell's editing proxy sets `inputmode`, `spellcheck` and `autocorrect` from them while the field has focus; they were always off before. `TextInput` and `TextArea` take both, and spellchecking is on by default in a `TextArea`, which is for prose, and off in a `TextInput`. `NumberInput` asks for the decimal pad when its `min` is zero or more (iOS's has no minus sign), and `RichTextEditor` spellchecks its text but not its code blocks. A `secret` field is never spellchecked.
- 954fec3: `InspectionService.inspect` reads the node's semantics only when the report's `semantics` is read. The semantics tree is built for the whole scene the first time it is read after a frame changed it, which on a large scene is most of a second; an editor that reads boxes, owners and sources for many nodes (a check of a screen, an outline under the pointer) no longer pays for it on every frame.
- bf31a52: A channel marked `@hidden` on its token is written as `internal` alone, with an empty view and no commands, instead of its whole JSON Schema. An agent is offered nothing of such a channel, so nothing read the schema, and every bundle that imports the token carried it. Its contract is still read, and anything in it that cannot cross a thread is still reported. In Calcwright, whose engine and autosave channels are internal, the render worker went from 3,411 kB to 2,469 kB (838 kB to 771 kB gzipped) and the application worker from 1,589 kB to 646 kB (283 kB to 218 kB gzipped).
- a437a6e: A box on a surface that only moves, scales or fades `rasterize` subtrees no longer paints its tiles again on every frame. A box that paints nothing itself and holds only layers now moves them as layers do: the page places the pictures it already holds, and the tiles under the box are painted once, on the first frame it holds still. Before, the board's names in a design tool, each a box scaling a kept picture, painted the tiles under them and sent them to the page on every step of an ease, and a step took longer than a frame.

  A transform under a surface's content now sends the boxes a pointer can land on again only for the `surfaceHover` subtrees under it, not for every one on the surface. A name scaled beside a frame sent the boxes of every mock on the board again.

  A layer now carries the opacity of the boxes above it. `SurfaceLayerUpdate.opacity` says how opaque the page draws the layer, and `SurfaceHost` applies it, so a fade on a box above a kept picture is a number sent to the page, not the picture drawn again. A layer under a box faded to nothing, or hidden, is sent at no opacity. Before, the page drew a layer at full opacity whatever the boxes above it said.

- 38a7c25: The WebGPU renderer and the default video decoder are loaded when they are first needed instead of with every render worker. Canvas2D is the default renderer, and an app with no `Video` never decodes one, but both were in every worker's bundle: the playground's sign-in worker goes from 205 kB to 184 kB gzipped. They are new entries, `gesso-core/webgpu` and `gesso-core/video`, which the runtime imports with `import()`. The root `gesso-core` entry still exports the same names. Nothing changes for an app: a runtime drawing with WebGPU reports `pending` until the module and the device are both ready, as it already did while it waited for the device.
- f7290b4: A frame where a box moved is now drawn where the box was and where it is, instead of whole. `LayoutEngine.takeMoves` returns what moved since the last frame and where each node was drawn: a box written, a subtree shifted, a sticky node shifted, a transform changed, or a shadow that now reaches less far. The runtime hands this to the renderer as `RenderChanges.moved`. When something moved that it does not describe, such as a full layout or a node added or removed, the frame is still drawn whole. A turned or flipped node is now placed by the box that holds its corners, where before it made the frame whole. Where each lifted node was drawn is noted at the end of every frame, so a scroll, a transform or a move that carries one elsewhere draws over its old place too. Two kinds of frame benefit most: an endless transform animation, such as a spinner or a pulse, no longer draws the whole surface every frame, and neither does text that changes width. A shadow that shrinks also no longer leaves its old edge on the surface.
- 11adb0b: `render_frame` draws for a device. It takes `device` (`{ os, formFactor }`), provided to what it draws as `UiEnvironmentKeys.device`, and `pointer` (`fine` or `coarse`), which defaults to `coarse` for a phone or tablet device, so a phone-sized frame reads as a phone with a finger and its theme is turned for touch, not as the Mac it is drawn on. The frame's size is its `UiEnvironmentKeys.viewportSize`, as before.

  `render_frame` answers are smaller. A scale above 1 is lowered, in quarter steps and never below 1, to keep the picture under `maxPixels` device pixels: 1,000,000 by default, up to 8,000,000 when asked for. The answer says the scale it drew at, and the structured content carries it. `renderFrame` takes the same `maxPixels`, `pointer` and `device`, and `RenderedFrame` has the `scale` it drew at.

- 82f1f23: `render_frame` draws the theme it says it drew. A root that picks its theme from `ShellService.colorScheme`, as every new project's does, drew light whatever was asked, while the answer said dark; the frame's shell now reports the scheme asked for (`renderFrame`'s new `colorScheme`). A frame given a height that drew nothing but its background says so (`RenderedFrame.blank`), as one with no height already did. In a dev server, a component of the project drawn without an input it requires is refused before it is drawn, naming the input: the issue tracker's `NewIssueDialog` drew as an empty frame because nobody passed `open`.
- 03277ae: `renderFrame` takes `media`, the same option a runtime takes: the image resolver, icon rasteriser, SVG reader and video decoder its frame uses. Each frame used to build its own, and so fetched and decoded every picture and SVG file it showed again. A caller that draws many frames, such as a worker drawing every screen of a board, passes the same ones to each, so each file is read once: on a Mockz board that took about a quarter off each frame. They stay the caller's, and the frame does not dispose them.
- 04a60c9: `renderFrame` lays its tree out once. The runtime it made laid the tree out cold as it was built, then its first frame laid it out again in full, because building had left every node marked dirty. On the heaviest screen of a mock board that second pass was about 12 ms of an 80 ms frame. The picture is the same. `GessoRuntimeOptions.layoutOnFirstFrame` gives the same to any host that runs a frame straight after `start()`.
- b3ac274: `renderFrame` takes `pace: 'fast'` and `output: 'bitmap'`, for a worker that draws many frames one after another. A fast frame does not sleep 16 ms between frames: it goes on once the thread's other tasks have run, and while only pictures are on their way it sleeps until one lands. With `output: 'bitmap'` the frame hands back its pixels as an `ImageBitmap` in `bitmap` and skips the PNG encode. `nextMediaLoad()` in `gesso-core` settles when the next picture in the thread lands.
- a04c524: Revealing a node, a caret or a focused field, and holding the focused node in place, go by where it is drawn under a `transform`, not where it is laid out. A scroll container whose content is drawn zoomed (a page of paper laid out at full size and scaled by 2, in a box as big as the zoomed page) compared the caret's record, at zoom 1, with an offset in the zoomed space: the caret of a field low on the page was found above the view, and the first key typed sent the view to half the field's depth. `LayoutEngine.revealAdjustments`, `scrollAnchor` and `anchorAdjustment` now carry the target through each transform between it and its container, as `screenBox` does. A tree with no transform is unchanged. Found in Calcwright, where typing in a new plot zoomed in low on a page jumped the view up the page.
- 299d929: Scroll layers are built ahead of a container's first scroll. A container got a layer only after scrolling for `SCROLL_LAYER_SETTLE_FRAMES` frames running, so the first frames of its first scroll drew its whole viewport directly and then drew it again into the new layer: 4 to 8 ms each on a long Calcwright sheet, where later frames of a scroll take 1 or 2. Now `Canvas2DRenderer.prepareAhead`, in the gap after a frame, builds the layer of each scroll container that frame drew directly and that has something to scroll, largest first, while the layers waiting together cover no more than the surface. The first scroll then copies the layer and paints only the strip it exposed. A container whose layers built ahead are dropped unused three times gets no more until a scroll has used a layer there. The runtime now asks for the turn after every frame, not only when the tree has `paint` nodes.
- 2bfb9b6: Two kinds of frame that drew the whole surface now draw only what changed.

  A list with a sticky header drew every scrolled frame whole, because a sticky node that shifts counted as a moved box. A shift inside a scroll container that scrolled on the same frame is now held in that container's clip, which the frame draws again anyway, so these frames are drawn in part. A shift for any other reason still counts as a move.

  A pointer moving along a scroll container's scrollbar marked the container for repaint on every move, which for a grid that fills the surface drew all of it again each time. `LayoutEngine.revealScrollbars` now returns whether the bars change how they look, because they were hidden or fading, and the runtime repaints only then.

- 79a5d77: A selection dragged to the edge of a scrolling pane, or past it, scrolls the pane, and keeps scrolling and growing while the pointer is held still there, as a browser does past the bottom of a page; before, the pane stayed put and text beyond it could not be reached in one drag. The speed grows with how far into the 24-pixel edge band or past the edge the pointer is, and a pane already at its end hands the scroll to the one around it. It works for canvas text and for a drag inside a text field. `UiSelectionAutoScroller` is the part in `gesso-core`, and `UiPointerController` reports the drag through `selectionDrag`.
- 32353aa: A worker application's main thread parses 16.0 kB gzipped before it can draw, down from 19.2. File pickers and the audio element were imported up front though neither is needed for a first frame; the shell now loads both on an idle callback after it mounts. A file or audio request that arrives first waits for its module, audio requests keep the order they were sent in, and once the module is loaded awaiting it costs a microtask, so a file picker still opens inside the click that asked for it. The two key tests the shell makes, `isScrollingKey` and `isContextMenuKey`, moved into a module of their own, so importing them no longer brings the tables beside them.
- 867c52e: A file picker asked for right after a worker app loads now opens. The shell loads its file support after mount, and a request that came before the module did waited for it before it showed the picker; when the module took more than about five seconds, Chrome no longer counted the click and refused the picker with a `SecurityError`, which the application got as `denied`. The shell now shows the open, save and folder pickers (or the file input, in a browser without them) as the request arrives, and only reading, writing and remembering the file wait for the module. `reopenFile` and `saveFile` to a handle still wait for it, because the handle is in the module's store. The shell is 16.6 kB gzipped, from 16.0.
- 3376865: A screen reader's command for a menu opens the node's context menu. VoiceOver's VO+Shift+M asks the element it is on for its menu, and the browser hands the page that request as a `contextmenu` event, which the semantics mirror held back and dropped. The mirror now sends a new `showMenu` semantics action for the element's node, and the runtime dispatches the `ContextMenu` event the Menu key sends, from under a field's caret or the node's lower left, without moving focus. A `contextmenu` that arrives within a second of the Menu key or Shift+F10 is the browser following the key, which has already asked, and is not sent again. `UiSemanticsAction.action` takes `'showMenu'`.
- 15761ed: A wheel or a pinch over a dialog, a popover or a menu drawn over a camera surface is the overlay's, not the surface's. The page pans and zooms a surface such as a design tool's board on its own, and it hit-tested the wheel against the surface's box alone, so a scroll in a dialog over the board moved the board under it. The runtime now sends what the overlay layers cover with the surfaces (`SurfaceShellUpdate.covers`), and the page leaves a wheel or a pinch over them to the worker: it scrolls the dialog, and past the dialog's end it moves nothing. The page's hover outlines stop there too. A page an app draws over its board in the tree covers it too once marked with `IslandService.markLayer`, while it is shown and takes the pointer.
- b7b0e07: The single-thread app (`createSyncApp`, `GessoApp`) loads its file and sound support after mount, as the worker configuration already did, instead of with the app. A file request still opens its picker in the task it arrives in, before anything is awaited, so a slow load never costs the click that asked. `rememberedDirectory` and the handle stores now live in their own module, so exporting them from the package no longer keeps the rest of the file support in the first chunk. A page that used both configurations, as a playground or a docs site does, kept the file and sound modules in its first chunk, and the bundler warned that the worker's dynamic import did nothing. Now they are separate chunks, and the single-thread bundle is 2.5 kB smaller gzipped.
- 55d4a7f: Applications can be translated. `createI18n` takes catalogs of ICU messages (plural, select, selectordinal, number, currency, date and time), typed by the source catalog with `defineMessages` and `Translations`, and `provideI18n` gives them to a subtree. `i18nFrom(ctx).message(id, values)` is a cell that follows the language and any cell argument. `setLocale` switches language while the app runs, and loads a catalog first, so the old language stays until the new one is ready. `i18n.direction` mirrors the root for Arabic and Hebrew. The built-in components read their own words (`Dismiss`, `Close`, `Previous page`, and the context menu) from the `I18n` they are placed under, and show English when none is provided. `componentMessages` is the English catalog to translate them from. `DatePicker` names days and months in that language unless its `locale` says otherwise. `gesso-framework/worker` has `defineMessages` and `formatMessage` for the data layer.
- 135076f: The controls on a video with sound now drive the sound. A `VideoClock` can have `play`, `pause` and `seek`, and when it has them the transport sends those calls to the clock instead of changing only the picture. `audioClock` has all three and sends them to `AudioService`. It keeps to its own source: a pause or a seek does not touch another source's playback, and a play on a clip whose sound was replaced loads it again from where the picture stopped. A play starts the picture only when the clock says it is running, so a sound that the browser blocks does not leave a silent clip running. A clock that starts after the clip has loaded now starts the picture; before, the picture stayed on its first frame. At its end, a clip on a clock holds its last frame and does not loop alone in silence.
- 3fd5492: A video on a clock now stays with it while it plays. Before, the picture ran on its own tween and met the clock only when it started, stopped, seeked or changed rate, so over a long clip it moved away from the sound. Now each frame the picture presents is checked against the clock, and when the two are more than 80 ms apart the picture goes back to the clock. A gap of more than half the clip is a lap, not a drift, and is left alone. `audioClock` now runs on between the positions `AudioService` writes ten times a second, up to 150 ms past the last one, so the picture checks against a smooth position and not a stepped one.

  Audio requests made before a runtime has an audio listener now reach the first listener. A render worker installs its listener after the first render, so a component that loaded a track in its body sent the request nowhere. Up to 32 requests are held. A headless runtime that never listens still plays nothing.

- 49e5bb9: The rate, the loop and the volume of a video with sound now reach the sound. A `VideoClock` can have `setRate`, `setLoop` and `setVolume`. The clip gives them to the clock when it is ready and again each time the transport changes one. On a clock with `setLoop` the clip loops with its sound; on a clock without it the clip holds its last frame at the end. `audioClock` has all three and gives them to `AudioService` while its source is the one loaded, and again each time that source is loaded.

  `AudioService` has `setRate` and `setLoop`, and `AudioState` has `rate`. The shell sends the element's rate in each sample, and the position moves on at that rate between samples. A `load` puts the rate back to 1 and the loop off, as a new source on an element does, and the load request now goes to the shell before the state changes, so a subscriber that answers the new source reaches the shell after it. `AudioRequest` has `rate` and `loop`, and `AudioElementLike` has `playbackRate` and `loop`.

  `Video` draws its volume control when its `clock` has `setVolume`, as well as when it has `onVolume`.

- e7e0e70: Two new environment keys. `UiEnvironmentKeys.viewportSize` is the size of the whole surface, a `UiContainerSizeSource` that the runtime provides at its root and reports to on every resize; `containerSize` still reports the nearest container. `UiEnvironmentKeys.device` is the device a subtree is drawn for, a `UiDevice` with an `os` and a `formFactor`. It defaults to the platform the code runs on, and a host that draws a screen for another device, such as a phone frame, provides one. New exports: `UiDevice`, `UiOperatingSystem`, `UiFormFactor`, `UiUserAgentHints`, `deviceFromUserAgent`, `platformDevice` and `devicesEqual`.
- Updated dependencies [a978fa8]
- Updated dependencies [11adb0b]
- Updated dependencies [d5baf99]
- Updated dependencies [009bcd1]
- Updated dependencies [497d734]
- Updated dependencies [e7e0e70]
- Updated dependencies [ac4a8dd]
- Updated dependencies [6a135b9]
- Updated dependencies [0b322fb]
- Updated dependencies [2b8ff6d]
- Updated dependencies [7539aa2]
- Updated dependencies [e4618c1]
- Updated dependencies [d883441]
- Updated dependencies [e7e0e70]
- Updated dependencies [bed37d1]
- Updated dependencies [37ff089]
- Updated dependencies [9c63d9a]
- Updated dependencies [e7e0e70]
- Updated dependencies [4f5fff4]
- Updated dependencies [730bbec]
- Updated dependencies [af8a271]
- Updated dependencies [aa5c02b]
- Updated dependencies [e7e0e70]
- Updated dependencies [e7e0e70]
- Updated dependencies [38a7c25]
- Updated dependencies [38a7c25]
- Updated dependencies [eaa88b3]
- Updated dependencies [47b87fd]
- Updated dependencies [38a7c25]
- Updated dependencies [a437a6e]
- Updated dependencies [38a7c25]
- Updated dependencies [ab94f67]
- Updated dependencies [8d8fc32]
- Updated dependencies [4102960]
- Updated dependencies [c143005]
- Updated dependencies [f7290b4]
- Updated dependencies [6b7673e]
- Updated dependencies [45bf642]
- Updated dependencies [4facdb3]
- Updated dependencies [c2eca7b]
- Updated dependencies [5875372]
- Updated dependencies [a1b5bb6]
- Updated dependencies [2d8fef8]
- Updated dependencies [285463b]
- Updated dependencies [a052a58]
- Updated dependencies [9c63d9a]
- Updated dependencies [9591cee]
- Updated dependencies [b3ac274]
- Updated dependencies [a04c524]
- Updated dependencies [02bbb11]
- Updated dependencies [572d56b]
- Updated dependencies [2128582]
- Updated dependencies [87d5994]
- Updated dependencies [54db07c]
- Updated dependencies [299d929]
- Updated dependencies [4c8b8b3]
- Updated dependencies [2bfb9b6]
- Updated dependencies [79a5d77]
- Updated dependencies [3376865]
- Updated dependencies [fd02f4f]
- Updated dependencies [d2f22d3]
- Updated dependencies [bda8608]
- Updated dependencies [6d7e31b]
- Updated dependencies [7d45c5d]
- Updated dependencies [361f04e]
- Updated dependencies [1307e17]
- Updated dependencies [5f15884]
- Updated dependencies [135076f]
- Updated dependencies [3fd5492]
- Updated dependencies [49e5bb9]
- Updated dependencies [e7e0e70]
- Updated dependencies [d5cae5f]
- Updated dependencies [7339450]
- Updated dependencies [21f49a9]
- Updated dependencies [5f15884]
- Updated dependencies [57dd3e0]
  - gesso-core@0.10.0

## 0.9.0

### Minor Changes

- 11f0ed8: A screen in a desktop window can ask for `light` or `dark`, and the main process's appearance no longer overrides it. The shells have `setPlatformColorScheme(scheme)`: what `auto` follows in place of `prefers-color-scheme`, once a host has reported it. It leaves the preference alone. The Electrobun template and the desktop guide now pass the bridge's `onColorScheme` to it. They passed it to `setColorScheme`, so each report from the main process replaced what the screen had asked for through `ShellService.preferColorScheme`. `createDesktopApp` draws the title bar of a page asked for `auto` in the appearance `colorScheme` last pushed, which is the page's appearance, and in the system's only when there is no `colorScheme`.
- bf8cd45: A desktop window's title bar can be drawn in the appearance its page is asked for, on macOS. Give `createDesktopApp` the `bun:ffi` module (`ffi`) and each window's `nativeWindow` (Electrobun's `window.ptr`), and the frame follows the page: Light, Dark, or the system's for `auto`. The frame used to keep macOS's appearance, so a page asked for Light sat under a dark title bar whenever macOS was dark. The page's shell tells its application endpoint the appearance it is asked for (`AppLogicEndpoint.colorSchemePreference`), the remote bridge carries it, and `serveRemoteChannels` hands it to `onColorSchemePreference`. `showAppearance(window, preference, ffi)` from `gesso-electrobun/desktop` sets a window's frame directly, for an appearance that is not the page's. The Electrobun template passes both.

### Patch Changes

- 103f0fc: An optional tool argument sent as `""` where the schema needs one of an enum's words, or text matching a pattern that `""` does not match (an id such as `after: ""`), is left out, as if it had not been sent, as `null` already was. gpt-oss:20b fills every optional field this way and stops after the refusal. Free text keeps its `""`, and a required field is still refused.
- c8b7e5f: An agent tool's arguments written in the wrong JSON type are put back in the type the schema asks for before they are checked, for application tools and channel commands alike: an object or array sent as JSON text (`{"profile": "{\"id\": \"sendcutsend\"}"}`), a number sent as a string (`"quantity": "8"`) and `"true"` or `"false"` where a boolean belongs, as smaller models often write them. They used to be refused, which cost the model a turn it might not recover from. Only where the schema does not take the string as it is (no free string type, and not one of an enum's words), and only when the text is that kind of value; anything else reaches the checks as it came. Text that looks like an object or array but would not parse is refused with how to send it.
- 42f0507: Two more repairs to a tool call's arguments before they are checked, both seen from llama3.1 and qwen3 driving Mockz: an optional value sent as `null` (or as the text `"null"` where text is not taken) where the schema takes no null is left out, as if it had not been sent, rather than refused; and an object or array sent as JSON text with a line break or tab left raw inside a string (a file's contents, written out) is parsed, where it used to be refused as text.
- 8959371: `render_frame`'s example call and its module help use placeholders instead of `src/mocks/Settings`. Claude Haiku copied that path as given into a project whose mocks live in `mocks/`.
- c8226fc: `render_frame`, `tokens_view`, `library_search` and `library_get` end their descriptions with an example call, and the theme argument says it is a string as well as listing its words. Small local models copy an example's shape more reliably than they read a schema, and some clients drop a field that has no `type`.
- 444ed7f: The focused node keeps its place on screen in its scroll container. When a layout moves it within the container, because something above it grew or shrank (a list of problems in an inspector, a section opened), the container scrolls by as much before the frame paints, as CSS's `overflow-anchor` does. Before, the field being typed in slid away under the caret, and the next click landed on whatever had slid under the pointer: in Flatwright, a section's header, and once a Delete button. Only the focused node, only while it is in sight, and only vertically; nothing focused, or a node scrolled out of view, leaves the offset as it was. The engine gains `scrollAnchor` and `anchorAdjustment` (and the `ScrollAnchor` type) for the runtime to do this with. Found by Flatwright's second UI review.
- 97e544f: `render_frame` says under its picture that a model which cannot see pictures gets a note from its client in the picture's place, which says nothing about the frame, and should read the screen as text with the app's own tools. Small text-only models took that note for the tool's answer.
- 0b97f2e: A tool call whose value fits none of a tagged union's shapes now says what is wrong with the shape it was meant as, picked by its `kind` (or other tag): "input.shape.d is required." instead of "does not match any of the 14 shapes". A missing or unknown tag lists the words it may be. Repairs (a number sent as text) reach inside the meant shape too.
- Updated dependencies [d3833b9]
- Updated dependencies [17fcd3a]
- Updated dependencies [444ed7f]
- Updated dependencies [13e00a8]
  - gesso-core@0.9.0

## 0.8.4

### Patch Changes

- gesso-core@0.8.4

## 0.8.3

### Patch Changes

- gesso-core@0.8.3

## 0.8.2

### Patch Changes

- c17fddb: MCP prompts. `mcpHandler`, `handleMcpMessage` and `serveDesktopAgent` take `prompts`, and the Vite plugin `agentPrompts`: messages the application wrote, with `{{name}}` for each argument, which the person runs in their agent as slash commands. Answered by `prompts/list` and `prompts/get`, and the server says it has them as an agent connects. The dev server answers them itself, so they are offered before any page is open.
- ca21c6f: An agent that calls a tool before the app offers any is told the app is still starting, not "There is no tool called x. The tools are ." with an empty list. A desktop app's window offers its tools only once its page has loaded.
- Updated dependencies
  - gesso-core@0.8.2

## 0.8.1

### Patch Changes

- 5df787f: `EditingService.offsetNear(node, x, y)` says which caret position in a field is nearest a point, as a press there would put the caret, so a field opened over text the person pointed at can start its caret there with `select`.
- f2dc13c: `ShellService.preferColorScheme('light' | 'dark' | 'auto')` lets an application with an appearance setting of its own tell the shell which appearance to report, from the render worker too, as the host's `setColorScheme` does. A host can then start the app in a stored choice before the first frame (`createApp({ colorScheme })`) and the app can still go back to following the system.
- Hot replacement: when a module is replaced while the app runs, everything the replaced component rendered is mounted again with it. A child component from a module that was not replaced used to be kept, still holding the objects the old parent gave it, so part of the screen followed old state after a save.
- Updated dependencies
- Updated dependencies [5df787f]
- Updated dependencies
  - gesso-core@0.8.1

## 0.8.0

### Minor Changes

- cfd37de: For tools that write CSS from a live tree: `easingCss(easing)` names a curve made by `cubicBezier` or `linear` as CSS writes it, a node's `UiModifierSet.modifiers` lists what is attached with its arguments, and the inspector's node report has `interaction`, what the node draws while hovered and pressed.
- 44fc232: `InspectionService.screenBox(node)` gives where a node is seen, with every transform above it applied, so an overlay can be laid over a frame drawn scaled. `box` is unchanged.
- 2846e0b: `OverlayScope` gives a part of the tree overlays of its own: a dialog, menu or tooltip opened inside it is drawn inside it, dimmed, centred, placed, clipped and transformed with it, and what is outside stays pressable. `useOverlay` opens in the nearest scope, or the runtime's layer outside every scope. For a screen played inside another tool.
- d2d860b: What a design tool needs to save a moment of a played screen: `liveInput(name, read)` says what a component holds now, `controlled` and `ScrollArea` say it, and the inspector reports it as an owner's `live`. `StartingInputs` takes a list per name for each instance in the order made, a started input is the parent's again once the parent passes something new, and nested, the outer one wins input by input.
- 6eb71c2: `StartingInputs` draws what it holds with the components in it started from inputs named by component, over their parents': a screen at a moment, a list scrolled down or a tour at its second step, without a copy of the screen. `ScrollArea` takes `scrollY`, where it is scrolled to.
- 3ac8a63: For a design tool's keyboard view and scrubber: `FocusService.tabStops(within)` lists the Tab stops under a node in order, and a paused `UiClock` can `seek` to a time while `holding` keeps finished animations at their end, so moving the time back plays them back.
- 2846e0b: `Tour` walks a person through a screen one element at a time: everything but the element dims, through a rounded hole that follows it, and a card beside it explains it, with Back, Next and a count. Steps point at a `tourTarget()` given to the element as its `ref`. Underneath, an anchored node or overlay entry can be placed `over` its anchor, at the anchor's size grown by the offset, and such an entry leaves presses on the rest of the anchor to the anchor.
- c6b56b6: A control handed a value and no `onChange` now starts at that value and changes when it is used, as it would with `defaultValue`. A new value from the parent starts it again. Before, it stayed where it was until the application moved it. A screen written as a picture of a moment, `<Switch checked={true} />`, is now one a person can use, and a component of your own that goes through `controlled()` gets the same behavior. A control that only the application may change should say so with `readOnly` or `disabled`. A control whose `onChange` declines a change is unchanged: it still shows what the application writes back. So is a `Drawer` whose owner listens only through `onClose`. A component of your own with a second output like that names it in `controlled()`'s new `heardBy`.

### Patch Changes

- 5b5e756: A `UiClock` decides how time passes for the animations under a node: `provide={[provided(UiEnvironmentKeys.clock, clock)]}`. On a `settled` clock every animation lands where it is going the moment it starts, a spinner included; on one with a `speed`, time runs at that rate (0 is paused), and the speed can change mid-flight. Transitions, `motion` states, hover and press read the clock from their node; `AnimationService.animate` and `spring` take a `clock` option, which `Dialog`, `Drawer`, `Skeleton`, `Spinner`, the progress bar and smooth scrolling pass. An overlay now keeps the clock it was opened under, and every environment key the application provides, so a component in a dialog reads with `ctx.environment` what its opener reads.
- a304d6e: The accessibility mirror's boxes follow a pan or a zoom when it stops, not on every frame of it. The first frame of a run of moving frames sweeps every mirrored box as before; the frames after it send only the focused node's box, which the focus ring is drawn from, and the rest are swept once nothing has moved for 120 ms, or after a second of moving that never stops. In Atelier, a board of 36 screens panned at 15% spent 3 to 4 ms of each 4 to 6 ms frame sweeping the boxes and kept Chromium's main thread 62% busy writing them; it now spends 0.4 ms, and the main thread is 9% busy.
- d048f25: Motion names resolve where they are drawn. A node can provide a vocabulary with `provide={[provided(UiEnvironmentKeys.motion, motion)]}`, and a name in a `transition`, a `motion` state or `animateLayout` resolves against the nearest one; `AnimationService.setMotion` now provides the app's at the root, so it reaches those too (a `motion` state used to resolve against Gesso's defaults whatever the app installed). `transition` takes a name, `transition={{ opacity: 'fast' }}` and `tween('fast')`, and keeps it as written (`node.transitions.declared`). `defineMotion` builds a vocabulary from Gesso's with only what a design changes, and `UiDurationExtensions`, `UiEasingExtensions` and `UiSpringExtensions` add names of its own, as typography roles are added. An overlay keeps the motion it was opened under. A name the vocabulary lacks is said once and takes the default.
- 9f3f440: `InspectionService.previewInputs(anchorId, inputs)` draws a component as though its parent passed those inputs, until `endInputPreview(anchorId)` gives it back the ones it was written with. The component is the same live instance, named by an anchor from `inspect(node).owners`. This is for a design tool that jumps a component on a played screen to one of its states. Each input the preview starts or ends is handed its value again, so a control that owns its value starts again from it.
- ec41942: A key made with `createEnvironmentKey` can now be provided by any element, `provide={[provided(key, value)]}`, and read by a component under it with `ctx.environment(key)`, or its default when nothing above provides it. It is read as the component's body runs, from where the component is placed, because the builder puts a component's node under its parent before the body runs. A value that changes is provided as a source to follow, such as a cell. `ComponentResolver.resolve` is handed the slot's node as a third argument for this.
- ae9e83c: `sharedValue(ctx, name, start)` is a value a few screens share with no application behind them, such as an email typed on one screen of a prototype and shown on the next. A node provides a `SharedValues` under `SharedValuesKey`, and every component under it asking for the same name has the same cell, made at the first one's start; with none above, each component has a cell of its own. `reset()` puts every value back at its start, and `values` lists them as they are.
- 8fe90de: A `transition` now animates what is drawn, whoever changed it: the element, or a modifier writing over it, so a press or hover that `interactive` draws eases in and out on an element that declares a transition for that property, as a CSS transition follows a `:hover`. A value written by another animation's frame (a `motion` state, an `AnimationService` tween) is let through rather than chased, and `InspectionService.preview` is drawn at once both ways. `AnimationDriver.isAdvancing` says whether a frame is being written.
- Updated dependencies [cfd37de]
- Updated dependencies [00c6f8b]
- Updated dependencies [5b5e756]
- Updated dependencies [d048f25]
- Updated dependencies [33de404]
- Updated dependencies [ec41942]
- Updated dependencies [06350a6]
- Updated dependencies [33de404]
- Updated dependencies [60b4d52]
- Updated dependencies [3ac8a63]
- Updated dependencies [fdbf5be]
- Updated dependencies [2846e0b]
- Updated dependencies [8fe90de]
  - gesso-core@0.8.0

## 0.7.0

### Minor Changes

- fe71a86: An application can offer an agent tools of its own, beside its channels' and its screen's: `renderRoot(App).useAgentTools([...])`, and `useAgentTools` on the app builder. A tool is a name, a description, an input schema and a `run` that may answer with text, data and pictures (`agentText`, `agentImages`, `agentError` from `gesso-framework/agent`); its arguments are checked against the schema first. In `gesso-vite-plugin`, `agentInstructions` adds an application's own words to what an agent is told when it connects, and `catalog.exclude` leaves folders of generated code out of the component catalog, so they are not counted as uses.
- 2034818: A tree drawn under transforms no longer costs a walk of all of it on every frame. A transformed node's subtree bounds are now its box and its children's carried out through its transform, where they were left unbounded and made every ancestor unbounded too; the hit tester passes such a subtree over when the point is outside it, and the accessibility mirror passes over what a panned, zoomed parent draws off screen (`LayoutEngine.screenBounds`). `InspectionService.box(node)` gives a node's box without building the rest of its report, for an editor that measures many nodes as its view moves. On a design tool's board of a thousand frames under one camera, a pan went from about one frame in three seconds to frames of about 25 milliseconds.
- c053bc3: A length that is not one (`width: '100%'`) is refused where it is written, naming the element, instead of throwing in layout: that throw abandoned every frame, so one element's mistake stopped the whole application drawing. One that arrives bound, from an Observable, is reported once and laid out as if unset. `renderRoot(...).onError(listener)` hears every error the render worker reports to the shell, for an application that shows its errors itself with the plugin's `overlay: false`.
- 6a7c397: `InspectionService.preview(node, property, value)` draws a node as though it declared a value, over its own and over its modifiers, until `endPreview` or the node leaves the tree: what a design editor shows while a colour is hovered or a padding dragged, before writing it to the source.
- 0307034: An inspector report's owners say what each component's parent supplied for its inputs, as `inputs`: a word, a number or a flag as it is, an element (a slot the parent filled) as `{ element: true }`, and handlers or data left out. A design tool can then write a component's use back as code, `<TextField label="Email" />`, and an inspector can show a component's props. `ComponentHost.suppliedInputs()` is what it reads.
- b85d643: `rasterize` keeps what a subtree paints as pixels and copies them while only what is above it moves or scales: a design tool's frames under a zooming camera are one `drawImage` each, not every photograph and path drawn again. Canvas2D draws a kept subtree again when anything in it changes, and once a zoom settles at another scale, sharp; while the zoom moves it stretches what it has, redrawing only what fits the frame. `UiRenderer.nextRepaint` asks the runtime for that settling frame. Culling also goes through a transform that only moves and scales, so a zoomed-in camera draws only what is on screen; a node moved by its own transform is culled where it is drawn, not where its box is.
- 5b66cbf: SVG files draw. An `Image` whose source ends in `.svg` or is a `data:image/svg+xml` URL reads the file in the worker and draws it as vectors through `PaintSurface`, on either renderer, at whatever size the node is laid out at, rather than failing because `createImageBitmap` refuses SVG. `objectFit` places it, the file's own size sizes the node when nothing else does, and `currentColor` is the theme's text colour. Drawn: paths and basic shapes, groups, `<use>`, nested `<svg>`, transforms, fills and strokes with opacities, dashes, linear and radial gradients, clip paths and simple `<style>` rules; text, images, masks, filters, patterns and markers are skipped with a console note. New in `gesso-core`: `parseSvg`, `drawSvg`, `svgPaint`, `DefaultSvgResolver`, `isSvgSource`, and `imageSource`'s `vectors` argument; in `gesso-framework`, `MediaService.vectors`, `setSvgResolver` and the `media.vectors` option. `Image` is now built on a paint node rather than a box.
- 9c411b1: An application's agent tool can say it waits on purpose, for a person or for its next task, with `waitsUpToMs`: it is listed under MCP's `_meta` as `gesso/waitsUpToMs` (`WAITS_UP_TO`), and the bridges between the agent and the thread, the dev server's and the render worker's, give a call of it that long, where they gave up on every call after two minutes.
- 803a189: Touch, apart from the screen's size. What the person points with is now in the environment (`UiEnvironmentKeys.pointer`, `fine` or `coarse`): the runtime reads it from the device (CSS's `pointer` feature), keeps it on `ShellService.pointer`, and provides it at the root, and a `pointer` prop says it for a subtree, as a design tool's phone frame does. A theme provided under a coarse pointer is turned for it (`withPointer`): its `touch` values (larger type, more room, token groups of its own) are laid over it, and a token group it does not carry resolves to the group's own `coarse` values (`defineThemeExtension({ coarse })`). The controls use that: on touch a medium `Button` and a `TextInput` are at least 44 high (`TOUCH_TARGET`), a small button 36 and a large one 52. With a mouse nothing moves.

### Patch Changes

- 0e73baa: The dev server's agent endpoint now offers the project's own components, so an AI agent designing a screen uses what is there instead of drawing it again from boxes. `library_overview` lists every component in one line each, `library_search` finds the ones a few words describe, and `library_get` gives one in full: each input's type, default and meaning, examples, and the files that already use it. They are read from the files the project's tsconfig includes, a component saved in a new file is in the next answer, and they are answered on the dev server, so an agent can read them before a page is open. A library's components join only when named: `gesso({ catalog: { libraries: ['gesso-components'] } })`, and `catalog: false` leaves the tools out.

  `tokens_view` joins the screen tools: the colours, type styles, corner radii, spacing scale and shadows of the theme in force, by name and value, at a control or at the application's outermost content. An agent told the names writes `backgroundColor="surface"` rather than a colour that will not follow the theme into dark mode. `GessoRuntime.themeAt(id)` gives the same theme to anything else that asks.

- cf57c23: `tokens_view` and `render_frame` default to the themes an application designs in, when it names them with `renderThemesWith`: a design editor's project's theme rather than the editor's own, which is what an agent designing that project needs to read and draw in. Both take `theme: 'app' | 'light' | 'dark'`, `app` being the running application's own. `formatThemeTokens`'s second argument is now the sentence that names the theme ("The theme in force at …"), not only the place.
- 407cefe: A desktop app's agents get `tokens_view` and `render_frame` from its windows, as a dev server's do. The relay from a window to the main process let through only tools named `ui_*`, so the two newer screen tools never crossed; it now lets through the screen's tools by name (`SCREEN_TOOL_NAMES`). `createScreenAgent({ windowChannels: true })` lets the window's channels through as well, for an application whose state lives in its window, and takes a `confirm` for their `@confirm` commands.

  `renderRoot(App).loadModulesWith(load)` says how `render_frame` loads the module an agent names, for an application whose modules are served from somewhere other than its own root, such as an editor serving the project it designs from another folder.

- 17711c4: `InspectionService` gives a component the inspector's answers about what is on the screen: `nodesAt(x, y)` is every node under a point, topmost first, in the coordinates a pointer event carries, and `inspect(node)` is the inspector's report on one, with the line that wrote it and where each component around it was used. It is for tools built in Gesso that point at Gesso, such as a design editor whose canvas holds live frames and where a click picks what is under it instead of pressing it. Injected like any service: `ctx.inject(InspectionService)`.
- 4e0b6b7: Under `vite dev`, an element written in JSX remembers the file, line and column it was written on, and a component remembers where it was used. The inspector's report says so: a node's `source` is the line that made it, and each owner's `usedAt` is the line that used the component around it, so `formatNodeReport` now reads `written at src/Settings.tsx:12:7` and `rendered by Card (used at src/Settings.tsx:30:9)`. `UiGraphBuilder.sourceOf(node)` gives the same answer for any node. A canvas has no DOM for the browser's own inspector to point at, and this is the way back from a box on screen to the code. A production build compiles to `jsx`, which is given no location, so it costs nothing there.
- 4956e76: `renderFrame` waits for a picture still being fetched or decoded before it draws, rather than taking the tree's quiet for finished: a large image could arrive after the frame was drawn, leaving it out. `mediaLoadsInFlight()` says how many pictures the media modifiers in this thread are still loading.
- bf6cf01: `render_frame` joins the screen tools an agent gets: it draws a module of the project to a PNG, at the width asked for, and answers with it as an MCP image. It draws the module's default export, its only component, or the export named, with the inputs given, in the running application's theme unless `light` or `dark` is asked for. Without a height a frame is as tall as its content; given one, a screen fills it. The answer says when nothing was drawn, and what was thrown while it was drawn. A frame shares the application's channels and services, so a screen shows its real data.

  `renderFrame(root, { width })` is the same drawing for any other use: a tree drawn once by a runtime of its own on an `OffscreenCanvas`, run until it stops asking for frames, sized to its content and read back as PNG bytes.

  An error a frame causes is reported to the agent rather than over the person's screen. The render worker and the devtools overlay leave alone an error a frame has claimed (`claimErrors` in the framework, under a `Symbol.for` key the overlay reads).

  `ServiceRegistry` takes a parent, which `get` falls back to and `has` does not consult, so an offscreen runtime finds the application's services and still registers its own.

  A tool result's `content` can now hold an image (`AgentContent`), so code that read `content[0].text` without checking the part's type needs `resultText(result)`, which joins a result's text.

- cdca567: `renderRoot(App).renderThemesWith(() => ({ light, dark }))` says what `render_frame`'s `light` and `dark` draw in, asked on each call: an application's own themes rather than Gesso's, such as the design system of a project a design editor is designing, so an agent sees a mock in the product's colours and type.
- c35209d: A theme carries `units`, what an inch and a rem are worth in pixels: `{ pixelsPerInch: 96, rootFontSize: 16 }` on the stock themes, as in CSS. `lengths(theme.units)` gives `rem`, `inch`, `pt` and `mm` conversions to pixels, resolved where a value is written, so a theme can write its scales from the units it carries and a screen can write a print margin in millimetres or type in points. `themesEqual` compares the units. `UiTheme.units` is required, so a theme written without spreading a stock one has to add it. `tokens_view` reports the units, and tells an agent how to write a length in them.
- 688eaa2: A trackpad pinch in WebKit (Safari, and the macOS web view an Electrobun app runs in) reaches the application as the ctrl-wheel Chromium and Firefox send for one, `deltaY` being -100·ln of each step's scale. Before, WebKit's gesture events went unheard, so a canvas that zooms on a ctrl-wheel could not be pinched there and a web view that magnifies zoomed the whole page instead. The gesture is kept from the page by the same rule as a wheel: when the chain under the pointer would take it, which `overscrollBehavior="contain"` says of every wheel.
- Updated dependencies [2034818]
- Updated dependencies [c053bc3]
- Updated dependencies [85d58ae]
- Updated dependencies [ae6af9a]
- Updated dependencies [4e0b6b7]
- Updated dependencies [2c55872]
- Updated dependencies [6a7c397]
- Updated dependencies [3ababdf]
- Updated dependencies [b85d643]
- Updated dependencies [4956e76]
- Updated dependencies [6a7d6d4]
- Updated dependencies [29e3863]
- Updated dependencies [cf99e93]
- Updated dependencies [5b66cbf]
- Updated dependencies [c35209d]
- Updated dependencies [639be4a]
- Updated dependencies [9c8c730]
- Updated dependencies [803a189]
  - gesso-core@0.7.0

## 0.6.30

### Patch Changes

- Updated dependencies [82104d1]
  - gesso-core@0.6.30

## 0.6.29

### Patch Changes

- 0e62c11: An app opened at a deep link now starts on the screen that link names. The runtime builds its tree as it is constructed, and the window's address used to reach it afterwards, so for a moment every app was at `/`: its root route's screen was built and its effects ran before the real address moved it on. An app whose home screen does something on mount, such as opening the last document used, did it for a tab opened at `/d/new`.

  `GessoRuntimeOptions.url` is new: the address to start at, resolved before the routes so the first tree is the right one and no guard on `/` runs for a window that was never there. Both hosts pass it — the worker host in its `init` message, the single-thread host from its history — and `setUrl` is for every address after. A guard that redirects the starting address is still reported to the shell as a replace, held until the shell is listening as other early requests are.

- gesso-core@0.6.29

## 0.6.28

### Patch Changes

- gesso-core@0.6.28

## 0.6.27

### Patch Changes

- ff9dd85: A grid can say where its rows and cells sit in the whole of its data, not only among the ones that are mounted. Four new semantics properties carry it: `rowCount` and `columnCount` on the `grid`, `treegrid` or `table` (use -1 when the count is not known), `rowIndex` on each `row` and `columnIndex` on each cell, all counting from 1. They are carried into the semantics record under the same names, and the accessibility mirror writes them as `aria-rowcount`, `aria-colcount`, `aria-rowindex` and `aria-colindex`. A virtualized grid used to leave a screen reader counting the cells in view, so after scrolling sideways the first visible cell was announced as column 1 whatever column it was really in.
- bdc4780: A key release the application claims cancels the browser's default, as a key press already did. A lone Alt opens a Windows browser's menu when it is released, so a `MenuBar` that takes focus on Alt also had the browser's own menu open over it. On the main thread the platform adapter now passes a claimed release on to the browser event; in a render worker, `interceptKey` is asked about releases as well as presses.
- 66690b6: A `NumberInput` with a minimum can be typed into. Every keystroke used to be clamped, so with `min: 10` the "1" of "15" became "10" under the caret and the "5" made it "105". The field now keeps what is typed, reports a number only once it is one the field could hold, and bounds the text when it is left or Enter is pressed. A field left blank or holding text that is not a number goes back to the value it had, where it used to report 0, a number nobody typed and often not in range.

  A `Slider` under `textDirection: 'rtl'` agrees with what it draws. The fill already grew from the right, but a press and the arrow keys still read left to right, so a press near the right edge set nearly the maximum and Right made the fill longer. A press now counts from where the track starts, Left is more and Right is less, Up and Down are unchanged, and the thumb sits centred on the end of the fill rather than six pixels short of it.

  A `RadioGroup` marked `invalid` or given an `error` rings its circles in the danger colour, as a `Checkbox` rings its box; it used to say so only in the message under it. Its `direction` is documented as read once, when the group renders. A row of options under `textDirection: 'rtl'` takes Left as the next option and Right as the previous one, so the arrows move toward the option they point at; they used to move away from it.

  `SegmentedControl` takes a `ref`, as every other control does, and hands it the track.

  `onSubmit` on a `TextArea`, or on a multiline `TextInput`, is called on Command-Enter or Control-Enter. It was on the props and never called, since Enter alone is a new line there.

  `bind(cell, 'checked')` spreads into JSX beside other props. The handler's name defaulted to `onChange` only in principle: it was inferred from the props around the spread, so `<Switch label="Sync" {...bind(on, 'checked')} />` failed to compile with "'label' is specified more than once" and needed `'onChange'` spelled out.

- bdc4780: Overlays follow the reading direction. An overlay entry's `placement`
  now names `start` and `end` as reading edges: along the top or the
  bottom, `-start` lines the entry up with the anchor's start edge, which
  is its right under `textDirection="rtl"`, and the new sides `start`,
  `end`, `start-start`, `start-end`, `end-start` and `end-end` open beside
  the anchor toward those edges. `left` and `right` stay physical. An
  unanchored entry takes `start` and `end` edge offsets beside `left` and
  `right`. The direction is read from the entry's `environment`, or its
  anchor, the same node its theme comes from, and followed while the
  entry is open.

  So under right-to-left text a `Toast` at `bottom-start` is pinned to the
  bottom right corner and `bottom-end` to the bottom left; a `Menu` lines
  up with its button's right edge, opens a context menu leftward from the
  pointer, opens submenus to the left of their items (flipping right at
  the window edge), and swaps Left and Right for opening and closing them;
  `Combobox`, `DatePicker`, `Select` and `MenuBar` line their lists up
  with the trigger's right edge; and `Tooltip` takes `start` and `end`
  sides. Code that passed `bottom-start` to mean the left edge in a
  right-to-left tree now gets the right edge.

- bdc4780: Scrolling a `DataTable`, `LazyList` or `Tree` to a row that was never mounted lands the row in view even when the rows are taller or shorter than the estimate. The jump goes by the estimate for every row on the way, and when that was short of the real height the row it was for ended up below the bottom edge, and stayed there: nothing ran another frame to measure it. A `UiVirtualWindow` can now hold an item in view (`holdInView`) until it has been measured, the runtime runs the frame that measures it, and the window folds the correction into the scroll adjustment it already returns.
- 69e5d47: A scroll container that reads right to left can reach everything in it. Its content starts at the right edge and overflows to the left, but its horizontal offset was clamped to `[0, overflow]`, toward the right, so a wide right-to-left table, row or sheet showed its first columns and nothing a wheel, a swipe or a dragged thumb could do reached the rest. Such a container now follows CSS: `scrollX` runs from minus the overflow up to `0`, where `0` shows the start edge and is where an unscrolled container sits. Its content extent is measured from the right edge, the horizontal thumb starts at the right of its track, revealing a row scrolls left to it, a sticky column at `right: 0` holds there, and a `LazyRow` or `LazySheet` mounts what the offset shows. `scrollBounds` and `scrollsFromRight` answer the range and the direction for a record. Text fields are unchanged: a field scrolls its own text by the caret, from `0` up.
- Updated dependencies [ff9dd85]
- Updated dependencies [bdc4780]
- Updated dependencies [baf8dec]
- Updated dependencies [cbac578]
- Updated dependencies [bdc4780]
- Updated dependencies [ff9dd85]
- Updated dependencies [69e5d47]
- Updated dependencies [bdc4780]
- Updated dependencies [3daa932]
  - gesso-core@0.6.27

## 0.6.26

### Patch Changes

- 0dbea31: A notched mouse wheel scrolls without stalling. Each notch retargets the scroll's spring, and the new spring used to spend its first frame standing still where the old one stopped: a one-frame freeze at every notch, and a scroll that barely moved while a wheel was spun fast. A spring that takes over from a running one now continues its clock as well as its velocity (`UiAnimation.continueFrom`), so it moves on its first frame.
- Updated dependencies [0dbea31]
  - gesso-core@0.6.26

## 0.6.25

### Patch Changes

- `fanOut` registries have `move(key, datum)`, which points a live key at another datum and pushes what it reads there if it differs. The cell keeps its identity, so everything bound to it stays bound. It is what a grid needs to reuse the cell in a row's slot for whichever row is in that slot now, without releasing it and tearing its bindings down.
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-core@0.6.25

## 0.6.24

### Patch Changes

- d9c0e6d: A channel posts a change made outside a command as it is made again, as it did before 0.6.23, so a test that runs work synchronously and then reads the port finds the patches there. What a command publishes still crosses as one message, sent the moment the command returns rather than at the end of the turn.
- gesso-core@0.6.24

## 0.6.23

### Patch Changes

- 9ce5d36: Everything one turn of the application thread publishes to a channel now crosses as one message, and the replica tells each view key once per message. A command that moved five view keys used to post five messages and re-render between them.
- 3b6ecc0: A computed cell no longer allocates a set of its sources on every change.
- 504fe2c: An input cell handed the value it already holds no longer tells its subscribers, so a component's bindings do not run again for a value that did not change.
- Updated dependencies [ae5a84e]
- Updated dependencies [62e3bd4]
- Updated dependencies [4b92a02]
- Updated dependencies [2aecc54]
- Updated dependencies [72f7b90]
  - gesso-core@0.6.23

## 0.6.22

### Patch Changes

- Updated dependencies [02f186e]
  - gesso-core@0.6.22

## 0.6.21

### Patch Changes

- 42c06c1: A render worker draws the frames it asks for while its page is hidden or behind another window, paced by a timer, rather than waiting for a refresh that a hidden page never gets. A channel's patches are applied on a frame, so until now an answer the application thread sent while the page was hidden reached nothing: a request awaiting it never settled, and the screen and its semantics mirror kept what they last showed, until the page was shown again. The runtime still asks for no frame on a hidden page's account, so no caret blink or animation runs there.
- c99b972: `MenuItem` takes `items`, a submenu: it opens beside its item on a press, the pointer resting on it, Enter or Right, Left or Escape goes back, and a choice in it is the menu's own, closing both. `Menu` takes `compact`, for shorter rows in a long context menu, as `Select`'s.

  `FocusService.releaseTrap` (and `UiFocusManager.popScope`) take the node trapped in, and end only that trap: none, when it ended already. A trap ends by itself when its subtree is removed, and a menu that released its trap after closing ended the trap under it as well, a submenu's menu's, leaving the keyboard nowhere.

- 856bc51: `TextInput` takes `secret`, and `EditableText` a `secret` property, for a password or a passphrase. The field draws a bullet for every character, copy and cut take nothing from it, and while it has focus the shell edits it through a hidden `<input type="password">`, so the browser and the platform treat it as a password: secure input on macOS, no autocorrect, and a screen reader that calls it a secure text field. The value still reaches `onChange`; the shell's element, the semantics record and the accessibility mirror only ever hold the bullets. A secret field is one line.
- 47d9cc1: `ShellService.readText()` reads the system clipboard's text, for a Paste chosen from a menu: a key's paste brings its text with it, a menu's has to ask. It resolves to null where the browser refuses (it wants a secure context and focus, and may ask the person first) or no shell is installed, and never rejects. Both shells answer it, the worker's through a `clipboardRead` message and its `clipboardReadResult`.
- Updated dependencies [499d7ae]
- Updated dependencies [42c06c1]
- Updated dependencies [c99b972]
- Updated dependencies [e612a33]
- Updated dependencies [856bc51]
- Updated dependencies [211e791]
  - gesso-core@0.6.21

## 0.6.20

### Patch Changes

- `FrameMetrics`, the worker's frame message and the proof recording carry the display time a frame was drawn for and the scroll offset of the container the wheel last scrolled, which together show how evenly a scroll moves from one refresh to the next. `durationMs` now counts the phases before a frame's changes are collected (ticks, patches, trackpad pacing, lazy-list mounting); a frame that mounted rows for four milliseconds reported two.
- A render worker whose own refreshes keep no display's time draws on the display's beat. WebKit gives a worker a `requestAnimationFrame` from a timer near 65 Hz, so on a 120 Hz display frames fell 15 to 16.4 ms apart and a scroll juddered. The shell now measures the display's interval and sends it to the worker; once the worker's refreshes show themselves slower, the frame clock follows the shell's refreshes, stamps each frame with its refresh on the worker's own clock, and gives a frame too costly for one refresh an even two, so the pace does not change mid-scroll.

  The stride between refreshes also follows the typical frame rather than the slow ones: it lengthens when the median frame passes three quarters of its refreshes and shortens once the median of the last thirty fits in six tenths of one fewer. It held Easel at 82 frames a second on a 165 Hz display whose typical frame took under half a refresh; measured since, 861 of 1,018 frames come a refresh apart, against 15.

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-core@0.6.20

## 0.6.19

### Patch Changes

- Updated dependencies [c047559]
- Updated dependencies
  - gesso-core@0.6.19

## 0.6.18

### Patch Changes

- cd5b2c2: The semantics mirror keeps the words of a container with no role in step with its label. A labelled row whose label was written before its children arrived kept its first words as text beside them, and the mirror, which leaves a container's children alone, never wrote them again: a list's header said "Changes, 0 files" to a screen reader while drawing 18. Its leading text node is now updated in place.
- 70d3f9e: A file opens even when the shell can't remember it. Opening a file, or saving one through the save picker, kept its handle for the recent files first, and a store that refused (storage blocked for the site, a spent quota, a private window) failed the whole request though the file had been read, or already written. Such a file now arrives with `handle: null`, as a file input's does, and reopening or saving to a remembered file no longer fails when only noting the time it was used does. A folder still fails to open if it can't be kept, since its number is the only way a worker reaches it.
- 4a73051: `orientation` says which way a tablist, toolbar, list or separator runs when it is not the way its role assumes, and the semantics mirror sets `aria-orientation` from it. A column of tabs, as an activity bar is, was announced as horizontal, so a screen reader told its user to press Left and Right; with `orientation: 'vertical'` it says Up and Down.
- de60c5e: The shell opens folders. `ShellService.openDirectory` shows the folder picker and remembers the folder under a number, as it does a file, and `reopenDirectory` asks for it again after a reload. Nothing in the folder crosses the barrier: the thread that reads it (an app worker, typically) takes the handle with the new `rememberedDirectory(handle)`, from the IndexedDB store every thread of the page shares. `ShellFileResult` gains `directory`, and `ShellRecentFile` gains `kind`.
- 72a8dc3: `SupervisedWorker` and `superviseSelf`, from `gesso-framework/worker`, run a worker whose code the application does not trust to behave: a plugin, a user's script, a parser fed whatever a file holds. The starting side asks the worker every second whether it is there, and ends it if it has not answered for five seconds or not said it is ready within ten, so a loop in it costs a core and holds up no thread; `status$` says where it is and why it stopped. The worker's side answers as messages come, says when it is ready or that it could not start, and reports what nothing in it caught. Their own messages carry a field of their own, so the application's protocol passes through `post` and `onMessage` untouched.
- c7dd7d2: `ShellService.warnOnLeave(on)` says whether leaving the page would lose work. While it is on, the shell has the browser ask before the page is closed, reloaded or left, in both the worker and the single-thread configurations; the `beforeunload` listener exists only while it is on, so the page stays in the back/forward cache otherwise. A shell that connects after it was turned on is told, and an app that is disposed takes the warning with it. The render worker sends it as a new `leaveWarning` message.
- Updated dependencies [3ca92f7]
- Updated dependencies [7da31d2]
- Updated dependencies [32f00f4]
- Updated dependencies [4a73051]
- Updated dependencies [95a6503]
- Updated dependencies [1b6e6a7]
  - gesso-core@0.6.18

## 0.6.17

### Patch Changes

- Updated dependencies [fcf0d04]
  - gesso-core@0.6.17

## 0.6.16

### Patch Changes

- d67e80b: `Inputs` types a member declared as an Observable by the values it holds. The host subscribes to an Observable a parent passes and feeds the cell its values, so a cell never holds the stream; `Inputs<{ items: Observable<Item[]> }>` used to type `inputs.items.value` as the Observable, and `inputs.items.value.pipe(...)` compiled and then threw on mount. It is now typed as `Item[]`, and the new `InputValue` type says how. A member that mixes values and streams, such as `UiChild` or `Reactive<T>`, is unchanged.
- 1f60081: A channel's view may hold a `SharedArrayBuffer`. It is a handle on memory, so reference equality is the right comparison for it, and posted to another thread it is shared rather than copied: the app worker and the render worker can read one large document without sending it, and what changes is a small plain value saying which version to read. It needs a cross-origin isolated page. A desktop window's channels refuse it by name rather than sending `{}`, an agent is shown its size, and `gesso-vite-plugin` describes it in a view's schema instead of warning. A command still may not take one from an agent.
- 4eed2fd: A node can take text without being a field: `textInput` makes it a surface that keeps and draws its own text, such as a code editor, and receives typed text through `onBeforeInput`, IME composition through the new `onCompositionStart`, `onCompositionUpdate` and `onCompositionEnd`, and the clipboard through `onPaste` and its state's `clipboard`. Keys belonging to an open IME composition (the Enter that commits a candidate, the arrows that choose one) are no longer forwarded as keys, which inserted a line on commit in a field too. A key whose `onKeyDown` called `preventDefault()` now keeps its text out, as in a browser; `UiKeyboardEvent.textFollows` says whether text follows a key at all. `fireEvent` gains `beforeInput`, the composition events, `copy` and `cut`.

  Key events carry `code`, the physical key (`KeyZ`), so a shortcut can match Option+Z on a Mac, where the key is `Ω`.

- 548a3b0: A worker whose script never loads is now reported with the reason to look for. A render worker refused by the browser (a 404, a MIME type, or the page's `Cross-Origin-Embedder-Policy`, including a copy cached before the policy was turned on) used to be reported as "the render worker failed to start: undefined"; it now says the script did not load, that the network panel has the reason, and what the usual reasons are. An app worker that never loaded used to say nothing at all and leave the screen waiting on its channels; it is now reported the same way.
- Updated dependencies [dd5c789]
- Updated dependencies [b681046]
- Updated dependencies [8149ae2]
- Updated dependencies [4eed2fd]
  - gesso-core@0.6.16

## 0.6.15

### Patch Changes

- dd812b3: A window moved to a display of another density is redrawn sharp. Its size in CSS pixels does not change, so no resize was heard, and the canvas kept the old device pixel ratio, blurred or scaled, until something else resized it. Both app shells now listen for the ratio itself (`watchPixelRatio`).
- Updated dependencies [9872957]
  - gesso-core@0.6.15

## 0.6.14

### Patch Changes

- gesso-core@0.6.14

## 0.6.13

### Patch Changes

- 0020afa: `mcpHandler` keeps sessions: `initialize` is answered with an `Mcp-Session-Id`, which remembers the client's `clientInfo`, and a new `around` option runs around every request with that caller (`McpCaller`), so an application can tell which agent asked. `DELETE` with the id ends a session. The bearer token is now compared in constant time.
- gesso-core@0.6.13

## 0.6.12

### Patch Changes

- gesso-core@0.6.12

## 0.6.11

### Patch Changes

- `ShellService.windowActive` says whether the window is the one the person is using: shown, and holding the keyboard focus. It is false while the window is behind another, minimised or in a background tab, and the shell reports it once at start-up and on every focus, blur and visibility change, on the main thread and over the render worker protocol (a new `windowActive` message). It is for work that should happen when the person comes back rather than on a clock, such as reading again what may have changed while they were away: `ctx.effect(shell.windowActive.pipe(filter(Boolean)), () => channel.send.refresh())`. A document that cannot say where the focus is is taken to have it.
- Updated dependencies
  - gesso-core@0.6.11

## 0.6.10

### Patch Changes

- gesso-core@0.6.10

## 0.6.9

### Patch Changes

- 7af6f56: `@hidden` on a view key keeps it from AI agents. The Vite plugin lists such keys in `ChannelSchema.hidden`, and the agent surface leaves them out of every tool result, the view resource and the output schema, so an application can keep geometry, clipboard text and the like out of an agent's context. A tool's text result is now compact JSON rather than indented, as the same view is in its structured content.
- gesso-core@0.6.9

## 0.6.8

### Patch Changes

- a7bb34e: `ShellService.saveFile` takes `remember: false`, for a file made to keep rather than to open again — an exported picture, a report. It is written where the picker says, as any save is, but does not join the recent files, and its answer has no handle to save back to.
- gesso-core@0.6.8

## 0.6.7

### Patch Changes

- 6493881: An agent that sends a command now gets the view after the command's effect, even when that effect takes longer than `quietMs` to arrive. Before, the call returned as soon as the view had been quiet for `quietMs` (50 ms by default), and a command that waits on a request (a fetch, a subprocess, a database) had usually changed nothing by then, so the agent was handed the view from before its own command and could conclude it had done nothing. Quiet now counts only once the view has changed since the command was sent. The cost is that a command which changes nothing in the view at all now returns at `settleMs` (1000 ms by default) rather than at `quietMs`.
- 4f622ec: Channels can now be served from another process without Electrobun. The bridge that carried a desktop window's channels to and from the main process has moved to `gesso-framework/remote`, under names that say what it is: `createRemoteBridge` in the page and `serveRemoteChannels` in the process that owns the data, with the frame format (`GessoFrame`, `frameData`, `FrameAssembler`, `isGessoFrame`, `DEFAULT_CHUNK_BYTES`) beside them. Neither half knows its transport; each takes a `send` function and has a `receive` method, so a web application whose data lives in a server on the person's machine can carry its channels over a WebSocket. The new page "Channels from another process" shows it end to end.

  `gesso-electrobun` keeps every name it had: `createElectrobunBridge`, `serveChannelsToWindow`, `ChannelHost`, `ElectrobunBridge` and the frame exports are now re-exports of the same code, so a desktop application needs no change.

- gesso-core@0.6.7

## 0.6.6

### Patch Changes

- gesso-core@0.6.6

## 0.6.5

### Patch Changes

- e93e0ee: A `Link` can now name an in-app destination with `to`, and a Cmd-click opens it somewhere new, the way a browser treats an anchor. `to` takes one of the application's own urls (`/epic/BUD-12?story=BUD-13`) or a `RouteTarget` from `to(route, params)`. A plain click, Enter or Space runs `onPress` and then navigates the router in place. A click with Command or Control held (either one, on any platform), a middle click, or Cmd-Enter / Ctrl-Enter runs `onPress` and then asks the shell to open the app at that url somewhere new, leaving the current screen where it is. An `href` link is unchanged: it opens through `openUrl` however it is clicked. When a link has both, `to` wins. `Breadcrumb` items take the same `to`.

  The request is the new `ShellService.openRoute(url)`, and what "somewhere new" means is the shell's decision. `createApp` and `GessoApp` take an `onOpenRoute(url)` for a host with its own idea of a new tab, such as an app inside Jira opening one through Forge's `router.open`. Without one, a browser shell opens a tab at the app's own address for that url: the path on the same origin in `path` mode, the same page with the fragment set in `hash` mode. In `memory` mode there is no address, so the link is followed in place. A handed-in `ShellHistory` can answer the new optional `href(url)` to give the address itself; without it, such a link is also followed in place.

  In `gesso-electrobun`, the view bridge has `openRoute(url)` to pass as `onOpenRoute`, and `createDesktopApp` answers it by opening a new window of the application at that route: `openWindow({ route })`, and an `onOpenRoute(url, window)` option to do something else. A window learns its route from the page it loads: `open` reads `window.route`, `withWindowRoute` puts it in the view url's fragment, and `windowRoute()` reads it back as the window's starting url. An `open` that ignores it keeps working. The Electrobun template does all three.

- gesso-core@0.6.5

## 0.6.4

### Patch Changes

- 2f6a858: The `history` option now also takes a ready-made `ShellHistory`, for an app embedded in a page whose address bar belongs to its host. An app in an iframe inside another product, such as an Atlassian Forge Custom UI app in Jira, can reach the host's address only through a history object the host hands out. Adapt that object to `ShellHistory` and pass it to `createApp`, `createSyncApp(...).useHistory` or `GessoApp` in place of `{ mode }`, and the router reads its starting url from it, pushes and replaces through it, and follows the changes it reports. A history passed in stays the caller's: disposing the app stops listening to it but does not dispose it, so it survives a remount. Options work exactly as before.
- gesso-core@0.6.4

## 0.6.3

### Patch Changes

- An app whose WebGPU device is lost gets a new one and carries on. The fallback it used to take, Canvas2D on the same canvas, could never work: that canvas already holds a WebGPU context, so `getContext('2d')` answers null and the fallback threw on every frame. The runtime now asks the renderer to recover on a new device, and the loss itself requests the frame that starts it. Each renderer listens to its own device's loss rather than to every device on the page. `WebGPURenderer` gains `recover()` and an `onLost` option.
- Updated dependencies
  - gesso-core@0.6.3

## 0.6.2

### Patch Changes

- 0304a05: A canvas the browser empties and hands back is repainted. Chrome reclaims the canvas of a tab left hidden long enough, and a GPU process restart (a Mac waking from sleep) empties every canvas; nothing in the tree had changed, so no frame came and the app sat as a blank rectangle. The runtime now repaints the whole tree on `contextrestored`, and on the way back from hidden for engines that do not fire it. `UiRenderer` gains an optional `surfaceRestored()`, which `Canvas2DRenderer` implements by dropping its scroll layers.
- gesso-core@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies [45f3ffe]
  - gesso-core@0.6.1

## 0.6.0

### Minor Changes

- bf21b17: A `Dialog` dims the page behind it, as a browser draws `<dialog>::backdrop`. Palettes have a new `scrim` token, a colour with alpha: the light page's ink at 40% in `lightColors`, black at 60% in `darkColors`, and left alone by high contrast. A custom palette written out in full needs one. Overlay entries take `scrim`, on by default for a `modal` entry and off for every other, so a menu or a list of suggestions never dims the page; the scrim takes its theme from the entry's `environment` and fades in at a dialog's pace, or appears at once under reduced motion. `Dialog` takes `scrim={false}` to leave the page undimmed; its backdrop still keeps the page from presses.
- 684b59a: A `Dialog` that can't be dismissed now keeps the page from presses, as one that can does: every dialog has a backdrop over the whole page, positioned panels with a `zIndex` included, and `dismissible` decides only whether a press or a wheel on it closes the dialog. Before, a dialog with `dismissible={false}` had no backdrop, so a press beside it reached a button in the page under the modal. Overlay entries take a new `modal` option for the same backdrop.
- b085707: `ShellService.redirect(url)` sends the page to a url, leaving the app: what a full-page sign-in or sign-out needs, which a component in a worker could not do. Relative urls resolve against the page, only `http:`, `https:` or the page's own scheme are followed (a `javascript:`, `data:` or `blob:` url is refused with a warning), and `createApp({ onRedirect })` lets a host such as a desktop window decide what a redirect means. It differs from the router's `navigate`, which moves within the app.

### Patch Changes

- e9f86a2: An anchored overlay (a tooltip, a menu, a popover) now opens beside where its anchor is drawn when an ancestor of the anchor has a `transform`. A card on a panned and zoomed canvas used to get its tooltip where the card would be at zoom 1 with no pan, often nowhere near it; the anchor is now carried through every ancestor's translate, scale and rotation, as well as the scroll offsets it already followed, and an overlay that lives under a transform of its own is placed in that space. The accessibility mirror puts its elements over the same drawn boxes, so a screen reader's outline and touch exploration find the card where it is. A node's own transform still takes no part, so a turning spinner neither shakes its tooltip nor moves its element. `LayoutEngine.screenBox(node)` answers the question for anything else that needs it.
- b0233fa: A channel's `view` lists its declared keys: `Object.keys`, `in` and a spread now see them. With only a `get` trap, walking a view found nothing, and an app that snapshotted one by its keys got an empty object.
- 013e064: `color` cascades, as the property reference always said it did: text that names no colour takes the `color` of the nearest ancestor that set one, unless a nearer `textStyle` brings its own. A theme token travels as a name and is resolved where the text is painted, so `<box theme={darkTheme} color="text">` draws its plain text in the dark palette's `text`, and a card inside it that provides another theme draws in that theme's. Until now a node's own `color` reached nothing below it, and plain text under a dark root drew in the default style's near-black on the dark background. Text that already names a colour or a role is unchanged; text that names neither, under a container that sets a `color`, now takes that colour. Changing a cascaded colour repaints the subtree without laying it out again. `UiEnvironmentKeys.color` is the new key the colour travels on, and an overlay carries it from where it was declared.
- 820aee8: Everything that measures a node against the canvas now takes the `transform` of every ancestor into account, as painting and hit testing always have. Under a panned and zoomed parent (cards on a map inside a "camera" box) several things used to work from where the node would be drawn at zoom 1 with no pan:

  - A press from the accessibility mirror or an automation tool, and Enter or Space on a focused button, now click the centre the node is drawn at rather than a point that could be off the node entirely.
  - A modifier's `layoutBox()` and the box `onLayout` reports are the drawn box, so a slider, split pane or colour picker on a zoomed card turns a press into the right value, and `onLayout` hears when a pan above the node moves it on screen. Its size is the drawn size, so a fraction of it stays a fraction; `flowBox()` keeps the laid-out size, and the motion pivot, `breakpoint`, `sizeContainer` and `publishInset` now read that, so a zoom neither shifts a pivot nor crosses a breakpoint. The new `measureFlow` modifier is `measure` for the laid-out box; a virtual list's reveal and a `DataTable`'s sticky header use it, so they scroll by the right amount under a zoom.
  - The caret rectangle handed to the shell, which positions the hidden text field and the IME candidate window, follows the caret where it is drawn.
  - A press beside the fields of an editing group, a drag across them, and a text selection dragged past the end of a line find the field or line nearest the pointer on screen.
  - The mirror's box for a focused node that is scrolled out of view, and the layout inspector's highlight and heatmap, are drawn over the node where it is.

  `LayoutEngine.screenBox(node, part?)` takes an optional rectangle in the node's own coordinates and answers where that part of it is drawn. `EditingHost` and `SelectionHost` take an optional `screenBox`; a host without one behaves as before. With no transform above a node, every answer is the same as before.

- cc9e62b: The router writes `match` before `url`, so a subscriber to `url` that reads `match` sees the match for the url it was handed, not the previous one.
- Updated dependencies [bf21b17]
- Updated dependencies [3b20918]
- Updated dependencies [e9f86a2]
- Updated dependencies [013e064]
- Updated dependencies [a81d551]
- Updated dependencies [820aee8]
- Updated dependencies [684d68a]
  - gesso-core@0.6.0

## 0.5.1

### Patch Changes

- 77195a4: Two more semantics properties, for a field that opens a list of suggestions. `controls` is a relation, like `activeDescendant`: the node this one shows or changes, such as the list a combobox's field has open, held on the record as that node's id and written by the mirror as `aria-controls` naming its element. `autocomplete` (`'list' | 'inline' | 'both'`, the new `UiAutocomplete`) says what a field offers as it's typed into, written as `aria-autocomplete`. The editing proxy writes both while a field has focus, so `EditingMirrorTarget.describe` takes the controlled element's DOM id after the active descendant's. `Combobox` uses them: its field controls the list while it's open, and its autocomplete is `list`.
- 6b71716: An overlay can open beside a part of its anchor: `anchorRect` on an overlay entry (and on `useOverlay`'s options), and the layout property of the same name, is a rectangle in the anchor's own coordinates that the entry is placed against, with the same flip and shift, and that it follows through scrolling and layout as it follows the anchor. It can be an Observable, so it moves without the entry opening again. `EditingService.caretRectOf(node, offset)` (and `UiEditingController.caretRectOf`) answers for a character other than the caret's, so a list opened by `@` sits under the `@` as the name is typed, and goes to the next line with it when it wraps. A point opened beside the caret stayed behind when the page scrolled.
- 581cf89: An open overlay now follows the theme of the place it was declared. The overlay layer read the theme, text style and content colour once, as the entry opened, so a dialog or menu open when the system turned dark, or when a theme the person chose arrived from another worker a moment after they opened it, stayed in the old theme over a page in the new one until it closed. Underneath, a modifier's `host.environment(key, of?)` and `host.onEnvironment(listener, of?)` can read and follow another node's environment, and an environment provided by a node whose own environment changed in the same frame is rebuilt in that frame.
- Updated dependencies [77195a4]
- Updated dependencies [6b71716]
- Updated dependencies [581cf89]
- Updated dependencies [13c096f]
- Updated dependencies [db7040b]
  - gesso-core@0.5.1

## 0.5.0

### Minor Changes

- 5a27b40: `activeDescendant` names the node that's active while another keeps focus, such as the highlighted option of a combobox whose field holds the caret, or the cell a grid's cursor is on. The semantics record carries it as the node's id, and the accessibility mirror writes `aria-activedescendant` from it, both on the node's element and on the editing proxy while a field has focus. Every mirrored element now has a DOM id for it to point at. The proxy also says `aria-expanded` for a field whose record is expanded or collapsed.
- f265910: An AI agent can drive a web application while it runs in development. `gesso-vite-plugin` serves MCP at `/__gesso/mcp` on the dev server and prints the `claude mcp add` line to connect; the agent then sees every channel the open page can reach, the ones its render worker feeds and the ones its application and channel workers serve, and its commands change the page as a click would. Messages travel down the HMR socket to the page, which answers them against the render worker, which asks each worker behind it over a `gesso:agent` port. A command marked `@confirm` is put to the person with the browser's dialog first. The endpoint refuses requests from browser pages, the newest open tab answers, and `agent: false` turns it off. A build carries none of it.

  `gesso-framework/agent` gains what the bridge is made of: `serveAgentPort`, `remoteSurface` and `combineSurfaces` for a surface across threads, `connectDevAgent` for the page's half, and `AgentSurfaceLike` for a surface whose answers are promises, which `handleMcpMessage` and `mcpHandler` now accept. `WorkerApp.openRenderPort(key)` opens a port to the render worker. The scaffolded `AGENTS.md` says how to connect.

- d36a2fa: `gesso-framework/agent` hands an application to an AI agent. `agentSurface(channels)` takes the same `{ token, source }` registrations an application already serves and offers each channel as a resource holding its view, a read-only `<channel>_view` tool, and a `<channel>_<command>` tool per command that sends it and returns the view once it has settled. Tool descriptions, input schemas and hints come from the schema `gesso-vite-plugin` writes from the contract's JSDoc; arguments that do not fit are refused with a sentence naming the field, `@hidden` commands are not offered, and `@confirm` commands are sent only once the `confirm` option says the person approved.

  `mcpHandler(surface)` serves it over MCP's Streamable HTTP transport as a `fetch` handler, ready for `Bun.serve`, refusing unknown browser origins and optionally requiring a bearer token. `handleMcpMessage` is the same server without the transport, for stdio or a relay.

- c38f97e: A single-thread app can be driven by an AI agent too. `createSyncApp(...)` builders now answer `openRenderPort('gesso:agent')` from the page, with the channels fed there, whatever their channel workers serve, and the screen tools, so the dev server endpoint and WebMCP work exactly as they do for `createApp`. `useWebMcp(true | false | { confirm })` is the builder's form of `createApp({ webmcp })`. In a dev server, `gesso-vite-plugin` now hands a `createSyncApp` builder to the agent bridge and turns WebMCP on unless the app's own `useWebMcp(false)` says otherwise. The screen tools run a pending frame after each action on the main thread as they do in the render worker, so a background tab still reports what changed. `serveApplicationAgent` in `gesso-framework/agent` is the assembly both configurations share.
- b90ecb2: An agent can operate the interface, not only the channels. Beside the channel tools, the page now offers `ui_snapshot`, the screen as an outline of what a screen reader announces with a short ref per control, and `ui_press`, `ui_type`, `ui_focus` and `ui_key`, which act on a control named by ref or by role and name and answer with the outline afterwards. They go through the accessibility mirror's own path, so a press is a click, a value is a keyboard edit, a disabled control refuses, and a focus trap holds. Available in the dev server endpoint and through WebMCP. `GessoRuntime.focusedNodeId()` reports which node holds focus.

  The dev bridge also announces the page again whenever its HMR socket reconnects, so a restarted dev server no longer tells an agent that no page is open while one is.

- 96f4bdc: A channel can describe itself. `describeChannel(token, schema)` attaches a JSON Schema of the channel's view and of each command, and `channelSchema(token)` reads it back, so anything that meets an application only at run time can ask a channel what it holds and what its commands take: an AI agent being handed the channel as tools, a devtools panel, a test that drives an app by its commands.

  `gesso-vite-plugin` writes the schema for you. It reads each contract with TypeScript 7's checker and takes the descriptions from the JSDoc you already wrote: on the token, on each view key, on each command, and `@param` for its parameters. Four tags annotate a command for an agent: `@destructive`, `@idempotent`, `@confirm` and `@hidden`. A value that cannot cross a channel, such as a `Date`, a `Map` or an untyped `[]`, is reported as a build warning naming its path. The plugin needs `typescript` 7 or later installed, says so once if it is not, and `channelSchemas: false` turns the whole thing off.

- 88d93b3: A command may carry bytes. An `ArrayBuffer` or a typed array in a command's parameters is no longer reported as unable to cross a channel, because a command's argument is structured-cloned and bytes clone as themselves; a file can be sent as its bytes, with no base64 pass on the render thread. The schema describes such a field as a base64 string tagged `x-gesso-binary` with the type it becomes, and the agent surface decodes an agent's base64 back into that type before the command is sent. Bytes in a view key are still a warning, since a view is diffed.
- dc7f199: `ShellService.copyText` now returns a promise of whether the text reached the clipboard, so an application that says "Copied" after a command or a shortcut can say so only when it's true. Callers that ignore it are unaffected. The `clipboard` request carries an `id`, the shell answers it with a `clipboardResult` message, `GessoRuntime.settleClipboard` settles it, and `writeClipboard` resolves `false` when both the async clipboard and the `execCommand` fallback refuse. A runtime with no shell answers `false` at once.
- 8fb3607: A `current` semantic state, mirrored as `aria-current`, for the current item of a set such as the navigation link to the open page. `selected` was the only way to say it, and on a link or a button a screen reader ignores `aria-selected`, so which page was open went unsaid.

  `Pagination` marks the page you're on `current` instead of `selected`.

- 53b4c46: A copy can put HTML on the clipboard beside the text. An editing group's new `copyHtml(start, end)` gives it, for a selection across fields or inside one field of the group, and `EditingState.html` carries it to the shell, whose copy and cut set `text/html` as well as `text/plain`. A rich editor's copy into a document or an email keeps its formatting. What a group makes of a selection is kept until the selection or its text changes, so `copyText` and `copyHtml` are no longer asked every frame.
- f0ade22: Editables can select as one. Set `editingGroup` on a container and a selection can start in one field and end in another: arrows move between fields at their edges (up and down keep the column), Shift extends across them, a drag or a Shift and press reaches into other fields, and select all takes the whole group. Every field in the range draws its part. Typing, deleting, Enter, paste and cut over such a selection go to the group's `onEdit` with both ends, since only the application knows how its blocks join, and copy and cut take the whole selection, as the group's `copyText` if it gives one.
- 29a36ac: `EditingService.select(anchor, focus)` sets a selection from code, in one field or across the fields of an editing group, and focuses the field its focus end is in. An editor needs it to leave a selection selected after a command over it, since its fields can only select their own text.
- fac08c0: Focus from code can leave the page where it is, as `element.focus({ preventScroll: true })` does: `autoFocus({ preventScroll: true })`, `FocusService.focus(node, { preventScroll: true })` and `UiFocusManager.focus(node, source, { preventScroll: true })`. For focus placed for a screen reader, such as a page's content region focused as it opens, which a reveal scrolled to a few pixels short of its own top. The options reach `onFocusChange` listeners as a third argument, and a key pressed later that makes the focus visible doesn't scroll to it either. The default is unchanged.
- 979053a: A layout listener that changes layout is painted on the same frame. `breakpoint`, `sizeContainer` (and so `Responsive`), `autoFocus` and anything else on `host.onLayout` hear a box after layout, and what they wrote used to be laid out on the next frame, so a page whose breakpoint gave it wide padding was drawn with its narrow padding first and jumped. The runtime now lays out again before it paints, as a browser does after a `ResizeObserver` callback: only what the listeners dirtied, telling only the listeners whose boxes then changed, until they write nothing more that lays out. The loop is bounded at 8 layout passes a frame; past it the frame paints what it has and a warning says so once. A frame whose listeners write nothing that lays out runs one pass. A scroll into view asked for while the listeners run (an `autoFocus` revealing its node) waits until the boxes are final. `FrameMetrics.layoutPasses` counts the passes, and `measured` and `relayoutRoots` count every pass. A geometry `sharedElement` morph lands on the frame of the change instead of being covered by a transform for one frame. `UiScheduler.recollect`, `UiFrame.merged` and `DirtyNodeSet.anyFlags` are what the runtime builds this from.
- 99538fa: A `multiselectable` semantic state, mirrored as `aria-multiselectable`. A list whose rows are selected as a set had no way to say so, and Chrome took the option under its active descendant to be the selected one: a screen reader announced a row as selected that wasn't.
- 28f5b72: `createApp({ pageKeys: true })` says the application is the page: a key pressed while nothing on the page has focus goes to the app, and the canvas takes focus. Keys only reached the app through its canvas, so a page that loads with focus on its body ignored every shortcut until the first click. The templates `create-gesso-app` writes turn it on; an app embedded in a larger page leaves it off.
- b7c9514: A paste carries the clipboard's HTML along with its text. The shell read only the plain text, so a copy from a web page or a document arrived without its headings, lists and links. `UiBeforeInputEvent`, `UiPasteEvent` and an editing group's edit now have `html` (null when the clipboard had none); the field still inserts the plain text, and an editor that keeps structure can cancel that and convert the HTML. `fireEvent.paste` takes the HTML as a second argument.
- 68b01e0: `ScrollService.scrollIntoView(node, padding?)` scrolls the containers above a node until it's in view, for a component whose highlight moves without focus: a combobox walking its list while the caret stays in the field, a grid's cursor. Focus moved from the keyboard already did this; a highlight had no way to.
- 62883e0: `ShellService.contrast` reports the platform's contrast preference: `high` while the person has asked for more contrast (`prefers-contrast: more`) or turned on forced colours (Windows' contrast themes, which a canvas doesn't get from the browser), `standard` otherwise. Reported once at start and on every change, by both the worker and the single-thread shell. `withContrast(theme, contrast)` is the theme that answers it.
- f02740f: A tooltip opens for focus the keyboard can see and not for the focus a press gives, so clicking a button no longer leaves its tooltip over whatever the click opened. A tooltip whose element is removed closes with it, even while the component that rendered the element stays, as when a Run button turns into Cancel. The `Tooltip` component now follows keyboard focus anywhere inside its wrapper, which it could not before because a focus event does not bubble. `FocusService.focusVisible` says whether the focus held is focus the keyboard can see.
- cf3b16a: `createApp({ webmcp: true })` offers an application's channels to an AI agent in the browser through WebMCP. Once the app mounts, every tool the agent surface offers, a view tool per channel and a tool per command, is registered with `document.modelContext.registerTool` (or the older `navigator.modelContext`), and removed when the app is disposed. View tools carry `readOnlyHint`, `@destructive` commands carry `consequentialHint`, a call answers with the view it left or rejects with the sentence that says why, and a `@confirm` command is put to the person with `window.confirm` unless `webmcp: { confirm }` supplies the application's own dialog. In a browser without WebMCP nothing is registered and nothing fails. The code loads on demand, so the shell is no bigger for an app that does not ask.

  `gesso-framework/agent` adds `registerWebMcpTools`, `connectWebMcp`, `pageModelContext` and `confirmInWindow`. `gesso-vite-plugin` turns `webmcp` on in a dev server; the app's own setting still decides.

### Patch Changes

- 8c1b8ed: `FrameMetrics.measured` and `relayoutRoots` are 0 for a frame that ran no layout. They used to repeat the last layout pass's numbers, so a caret blink or a scroll looked like a full re-measure to every profiler and proof panel that reads them.
- 2bfedcd: A component no longer receives the same input value again when its parent re-renders. A prop built as a new Observable in the parent's render re-subscribed and replayed its current value, which re-ran every binding derived from that input even though nothing had changed. In a 2,868-block editor, inserting one block re-measured 12,912 nodes; it now re-measures 488. A changed value, or a new object, still arrives as before.
- 1dfb6c2: The accessibility mirror can no longer be scrolled by the browser. A browser scrolls even an `overflow: hidden` box to bring something into view, as Tab focus, a screen reader or an automation tool does, and a region whose content reached past its box was left scrolled. Every element in it was then described tens of pixels from where it is drawn, so activating one by position activated its neighbour. The mirror now uses `overflow: clip`, which cannot be scrolled.
- fb2a6d8: A precision device's wheel steps are paced over frames. A trackpad sends on its own clock, so a frame got one, two or three of its steps and a steady flick moved unevenly; the runtime now moves each frame by the rate the steps have been arriving at, never more than a frame behind, and applies the rest when the input stops. `UiWheelController` takes a `pace` option and an `advance()` a host calls once a frame; the runtime turns it on.
- 0bef08b: A precision device's scroll is predicted to the frame rather than paced behind it. Each frame puts the page where the input will have reached when the frame is shown, from the steps' velocity and their timestamps, which the shells now pass with each wheel event; the page stays as even as pacing made it without trailing the hand by a frame. `UiWheelController.wheel` takes the event's time, and `advance` the frame's.
- af33f45: `formatUrl` leaves `,` `:` `@` and `/` unencoded in a query, so a list of values reads as written (`?status=todo,done`, not `?status=todo%2Cdone`). What would change how the query parses (`&`, `=`, `+`, `#`) is still encoded, and `parseUrl` reads both forms the same.
- 93d580b: `router.params(route)`, `router.observeParams(route)` and `router.isActive(route)` now recognise a route by its path as well as by identity. Under Vite's dev server, a route table that imports its screens, with screens that import the table, could load twice after a hot edit. The screens then held route objects the router had never seen, and every param read `null`, so a page for one team silently showed the default team.
- 5d67836: The runtime keeps the accessibility tree as records by id plus each record's children in order, and works out a record's index only when it sends that record or the tree is asked for. A structural change used to renumber every record after it and rebuild the whole tree's order, a pass over the whole document on every Enter in a long editor. An Enter in a 5,000-line document now spends about 3 ms on semantics where it spent 7 to 10. The structural rebuild goes through `rewalkSemantics`, and `SemanticsMemory` is what each walk leaves for the next.
- acad77f: Finding the accessibility boxes that moved after a layout now walks only what is on screen. It used to work out every mirrored node's box to learn whether it was visible, which cost a keystroke in a 5,000-line document 4 to 24 ms. Subtrees whose bounds are off screen are passed over whole.
- 444371c: A change in the shape of the tree no longer rebuilds the whole accessibility tree, and no longer sends every later sibling an update. The tree is rebuilt from the nearest record above the change, and anything inside it that nothing touched is taken back as it was: renumbered if it moved, never described again, and a transparent subtree (a block of a long document) taken back as a run without being walked. Updates that only renumber a record whose siblings kept their order are no longer sent, since a mirror that applies removals and adds in order already has it in place: inserting a paragraph in a 5,000-line document sent 4,266 patches to the main thread, and now sends 2. `diffSemantics` gains a companion, `dropIndexShifts`.
- 5b59d13: Every wheel step between two frames counts. Each was added to the offset the last layout settled on, so when a device sent faster than the display drew, as a trackpad does, each step overwrote the one before and a flick moved about half as far as it should, unevenly. A scroll now starts from where the container is going, clamped to its range.
- Updated dependencies [5a27b40]
- Updated dependencies [8d25c04]
- Updated dependencies [20ac739]
- Updated dependencies [303e85a]
- Updated dependencies [0f02fc2]
- Updated dependencies [8fb3607]
- Updated dependencies [4450c5c]
- Updated dependencies [53b4c46]
- Updated dependencies [d356006]
- Updated dependencies [101ea8a]
- Updated dependencies [839011e]
- Updated dependencies [f0ade22]
- Updated dependencies [29a36ac]
- Updated dependencies [7753bdc]
- Updated dependencies [47aba08]
- Updated dependencies [fac08c0]
- Updated dependencies [5b3508d]
- Updated dependencies [fe0c1e0]
- Updated dependencies [2ce079c]
- Updated dependencies [b502e0e]
- Updated dependencies [be3e274]
- Updated dependencies [979053a]
- Updated dependencies [b2dddbc]
- Updated dependencies [ab0c1a6]
- Updated dependencies [80a3577]
- Updated dependencies [47aba08]
- Updated dependencies [99538fa]
- Updated dependencies [fb2a6d8]
- Updated dependencies [94a9f13]
- Updated dependencies [427ce99]
- Updated dependencies [b7c9514]
- Updated dependencies [d3ab865]
- Updated dependencies [0bef08b]
- Updated dependencies [aa33728]
- Updated dependencies [6d51def]
- Updated dependencies [8c4f475]
- Updated dependencies [1d61bae]
- Updated dependencies [5d67836]
- Updated dependencies [444371c]
- Updated dependencies [d617d34]
- Updated dependencies [6f03f61]
- Updated dependencies [2c572e3]
- Updated dependencies [84fe6d5]
- Updated dependencies [e73a5fc]
- Updated dependencies [1de054a]
- Updated dependencies [9341d31]
- Updated dependencies [2e3e56d]
- Updated dependencies [db1a6a1]
  - gesso-core@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [d27e076]
- Updated dependencies [d6c52da]
  - gesso-core@0.4.2

## 0.4.1

### Patch Changes

- **A patch batch copies each container once.** `applyPatches` copied every
  container on a patch's path once per patch, so a batch of N patches into one
  K-key object cost N × K — a store publishing a wide keyed map at 60 Hz could fall
  minutes behind. A batch now copies each container once and writes into its own
  copy in place. It never writes into the value it was handed nor into a value a
  patch carried.
- Updated dependencies
  - gesso-core@0.4.1

## 0.4.0

### Minor Changes

- **The browser shells post OS file drops.** The `fileDrop` message, its shape and
  the session that turns it into an ordinary drag have existed since drop targets
  did, and nothing posted one: a zone accepting `gesso/files` could be written and
  never reached.

  `attachFileDrop` is the shell half, shared by `createApp`'s worker shell and
  `createSyncApp`'s single-thread one because it is the same four DOM events
  either way. It answers drags that carry files and no others, prevents the
  default on every `dragover` (which is what tells a browser the drop is wanted)
  and on `drop` (or the tab is replaced by the file), and reads the bytes before
  posting the drop. The worker shell transfers the buffers rather than copying
  them; a drop whose files cannot be read is reported as a leave, so no zone stays
  lit waiting. `GessoRuntime.applyFileDrop` hands the message to the tree's drag
  session.

  The core half was wrong in a way no spec could have caught: `applyFileDrop` began
  a drag with the files of `enter` and, on `drop`, only moved it, so a zone
  received the payload the drag started with. A browser lets a page see the _types_
  of dragged files and nothing else until they are let go, so that payload has
  empty names and no bytes — every file dropped from a desktop would have arrived
  unopenable. The spec that covered it sent the same files on both phases, which is
  the one shape a browser never produces. It now sends what one does.

- **`interceptKey`, for a shortcut the app takes from the browser.**
  `interceptFind` cancelled one browser default so an app's own find bar could
  have Ctrl+F. An app with a Save of its own needs the same for Ctrl+S, or
  Chrome's "Save page as" opens over it, and one with an Open for Ctrl+O.

  The shell has to decide before the worker has heard of the key, so the decision
  stays the application's and is made on the main thread: a predicate over the
  `KeyboardEvent`, which can say "Ctrl or Cmd" in one line where a list could not.
  The key is still forwarded; only the browser's default is cancelled. The
  single-thread shell needs nothing, since its platform adapter already cancels
  whatever the app's own listener claimed.

- **Files through the shell — open, save, reopen, recent.** A picker, a download
  and a `FileSystemFileHandle` are all the window's, so an application in a render
  worker could read a dropped file and do nothing else with files at all.
  `ShellService` now asks the shell, in the shape a popup and a storage request
  already have: a request with an id, and one `ShellFileResult` back on every path.

  ```
  openFiles    showOpenFilePicker, or a file input where there is none
  saveFile     to a handle (Save), a picker (Save As), or a download
  reopenFile   a remembered file, asking permission again if it lapsed
  recentFiles  the remembered files, most recently used first
  forgetFile   stop remembering one
  ```

  A handle crosses as a number. The `FileSystemFileHandle` is not plain data, so
  the shell keeps it — in IndexedDB, which can hold one — and a number handed out
  yesterday still names yesterday's file, which is the whole of how "recent files"
  survives a reload. The same file picked twice is one entry (`isSameEntry`, not
  identity), and past fifty the least recently used is let go. What does not
  survive a reload is the permission, and asking needs a gesture, so reopening
  belongs in a click handler as much as a picker does.

  `cancelled` is its own outcome because closing a picker is a decision, not a
  failure; `denied` is the browser refusing; `unsupported` is a shell with no way
  to do it. Without the File System Access API files come back with `handle` null
  and a save is a download, and the answer says so rather than leaving the
  application to feature-test.

  `saveFile` takes bytes as well as text, for a file that is not text — a zip, an
  image. Bytes cross the barrier on the way out as they already do on the way in,
  in `ShellFile.bytes`, and are written to the handle, the picked file or the
  download in place of the text when given.

### Patch Changes

- **A key typed before the editing proxy has focus keeps its text.** The proxy
  takes DOM focus when the worker reports a focused editable, a round trip; a key
  typed in that gap reaches the canvas, and the text it would have made never
  exists.

  The `keyDown` message now says whether it came through the proxy (`textFollows`),
  and a key that did not is inserted by the runtime when an editable has the focus.

  Typing a word quickly into a spreadsheet cell the first letter opens kept only
  the first letter.

- **A shell request made while the root is built is held, not dropped.** The root
  is built in the runtime's constructor, so a component that reads a stored
  preference as it mounts asked before `onShellRequest` could have been called,
  and the request went nowhere — for a storage or file request, a promise that
  never settled.

  The runtime now holds what is asked before a listener attaches, up to 256, and
  hands it over when one does.

  Found by a spreadsheet's status-bar figures that never came back after a reload.

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-core@0.4.0

## 0.3.0

### Minor Changes

- 025321a: **Breaking: the single-thread configuration is `createSyncApp`.** `createApp` now
  builds the worker configuration and nothing else.

  ```diff
  -createApp(AppRoot).useChannel(Catalog, { source }).mountSync('#app');
  +createSyncApp(AppRoot).useChannel(Catalog, { source }).mountSync('#app');
  ```

  Nothing else changes: same builder, same methods, same `mountSync`. The worker
  form, `createApp({ renderWorker })` and the form `gesso-vite-plugin` writes, is
  untouched, so an application that mounts into a render worker needs no edit.
  `createApp` given a component throws and names `createSyncApp`, because the fix
  is one identifier and a message that does not say which one turns a rename into
  an afternoon.

  The reason is what it costs on the wire. `createApp` took either the options or
  a root component, and the overload that took a component reached
  `GessoAppBuilder` → `GessoApp` → `GessoRuntime`: the layout engine, both
  renderers and the hit-tester, statically, in every shell. A bundler cannot see
  which half of one function a given call reaches, so every worker application
  shipped the whole engine to the thread whose entire job is to create a canvas
  and forward input.

  Measured on the smallest honest shell, built from source:

  |        | raw      | gzipped  |
  | ------ | -------- | -------- |
  | before | 662.9 kB | 169.3 kB |
  | after  | 46.2 kB  | 12.3 kB  |

  And on a real application, gessosheet's shell: 524.9 kB to 152.9 kB raw, 152.7 kB
  to 45.0 kB gzipped. `check-bundle-size.ts` holds the line in CI with a budget and
  with a look for Canvas2D calls in the shell's bytes, because the number alone
  would pass a build that kept the rasterizer and got lucky.

  Two names cost one line in the configuration that was always the exception, and
  take 120 kB off the main thread of every other kind.

- 025321a: **`fanOut`, for when every node wants its own slice.** One source, N things on
  screen, each reading one part of it: a grid, a timeline, a log viewer all arrive
  at this shape, and the natural spelling does not scale. A pipe per slice runs N
  pipelines on every emission whatever changed, and RxJS removes an observer from a
  Subject by scanning its list, so tearing down a window of N is quadratic.

  `fanOut(source, read, { initial })` holds one subscription for the whole registry
  and hands out a stable cell per key. Its `changed` hint is where a frame is won: a
  source that knows which keys a patch touched reads only those. Ten thousand live
  keys, measured against a pipe per key: mount 29.8 ms to 10.7 ms, teardown 9.7 ms
  to 3.7 ms, and one key changing 2.2 ms to 0.1 ms.

  Reach for it when N is large _and each emission touches few of them_. A source
  that republishes its whole window on every scroll gets the cheaper mount and
  teardown and nothing from `changed`, because every key really did change.

  It compares by reference where `select` and `derive` compare by content, which is
  the opposite default for the opposite reason: those run once per emission and this
  runs once per live key per emission. And a registry that has grown past a couple
  of thousand keys having released none of them says so once, because `release` is
  the caller's and forgetting it is the one thing here that goes wrong silently.

  **`tabStop`, which is `tabindex="-1"`.** Focusable, reachable by a press and by
  `focus()`, skipped by the Tab cycle. `focusable` only ever answered "may this node
  hold focus", which is the wrong question for a container: `UiFocusManager.settleScope`
  blurred when a scope held nothing focusable, so a `Dialog` whose content is a
  sentence handed the keyboard to nothing and could not be dismissed with Escape.
  `settleScope` now falls back to the scope root before blurring, and `Dialog` sets
  `focusable: true, tabStop: false` on its body. Both halves are needed and neither
  is enough alone.

  **`borders()`, a border per edge, as paint.** `borderWidth` is one number and
  `borderColor` one colour, so a node could not have a heavy bottom edge and a
  hairline top. A border here is paint-only and a decoration is already a coloured
  rectangle in the node's own paint pass, so four edges are four draw instances and
  no extra nodes. `DecorationBox` gains `right` and `bottom` to put them: any two of
  near edge, size and far edge fix an axis, which is CSS's rule for an absolutely
  positioned box, and the only one that can express a side edge spanning between two
  horizontal ones.

  **`menuBarStep`, a menu bar's keyboard, as a peer of `Menu`.** `Menu` traps focus,
  which is right for a popup opened by a button and wrong for a bar: with focus in
  the panel, ArrowLeft cannot reach the bar to move to the menu next door, and that
  is most of what makes a bar a bar. A pure function, generic in the command type,
  that returns null for a key it does not claim, so a bar can still be tabbed out of.

### Patch Changes

- Updated dependencies [025321a]
- Updated dependencies [025321a]
  - gesso-core@0.3.0

## 0.2.1

### Patch Changes

- gesso-core@0.2.1

## 0.2.0

### Patch Changes

- be07839: **Sound a picture can follow, and a screen it can fill.** Two things
  the render thread cannot do for itself.

  `audioClock` reads where `AudioService` has got to and hands it to
  `videoSource` as a `VideoClock`, so a clip's picture follows the sound
  rather than a tween of its own. `AudioContext` does not exist on a
  worker, so the sound is the shell's to play and this is the adapter
  between them. The source is checked on every read, because one
  `AudioService` serves the whole application and a screen that starts a
  podcast while a clip is mounted would otherwise drive the picture from
  the podcast's position.

  `ShellService.requestFullscreen` asks whichever shell is in front to
  fill the screen with the canvas, and `ShellService.fullscreen` reports
  what actually happened, because a browser only grants fullscreen during
  a gesture and can refuse, and the person can leave with Escape, which
  no request hears about.

  The part that took measuring is the size. A `ResizeObserver` watches
  the host, and the host does not change when the canvas is lifted out of
  it; it reflows _because_ the canvas left. The runtime kept laying out
  at the old size and the browser stretched the result: a canvas whose
  CSS box was 800x600 still had a 768x448 backing store, and every
  coordinate was wrong by the ratio between the two, so a press near the
  bottom of a fullscreen clip landed near the middle of the layout. The
  size now comes from the canvas while it is fullscreen and from the host
  when it is not, read a frame late, because `fullscreenchange` fires
  before the new geometry is in the layout.

- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
  - gesso-core@0.2.0

## 0.1.0

First public release.

Components, cells, the frame runtime, channels, routing and the worker
barrier.

A component body runs once and an `Observable` binds straight into the
retained graph, so there is no re-render pass, no virtual DOM diff and no
`useEffect`. An application is three files across three threads joined by one
contract module: `channel()` names the shapes, `serveChannels` serves them
from the application worker, `renderRoot` draws on the render worker, and
`createApp` on the main thread spawns both and then holds neither end.

`createApp(App).mountSync('#app')` runs the same contract in a single thread,
for tests, headless rendering and environments without `OffscreenCanvas`.

**The accessibility mirror.** The shell writes the semantics tree into an
off-screen DOM over the canvas, so a screen reader, an OS accessibility API or
an automated testing tool sees real elements where before it saw one empty
canvas. On by default in both configurations; `accessibility: false` opts out.
Presses, focus moves and value sets come back as ordinary input.

**Failures reach the shell.** `renderRoot` listens for `error` and
`unhandledrejection` on the worker global, so a component that throws during a
frame is reported rather than lost; `UiInputDispatcher.onListenerError` reports
the exceptions it has to swallow, so an `onClick` that throws is no longer
logged only to a worker console. The protocol's `error` carries a `source` of
`message`, `uncaught`, `renderer`, `channel` or `listener`.

Entry points: the root, `/worker`, `/jsx-runtime`, `/jsx-dev-runtime` and
`/testing`.
