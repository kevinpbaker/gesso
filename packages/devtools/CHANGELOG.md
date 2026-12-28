# gesso-devtools

## 0.14.1

### Patch Changes

- Updated dependencies [ab79459]
- Updated dependencies [f47eeab]
- Updated dependencies [3179efc]
- Updated dependencies [3f3ed73]
  - gesso-framework@0.14.1

## 0.14.0

### Minor Changes

- 678b0a7: The devtools panel opens inside your app while you develop it. Press `Alt+Shift+D`, or the button in the corner, and the node tree, a node's report, the streams, the workers' consoles and the frame profiler open beside the app, which gets smaller to make room. Before, the panel had to be put on the page by hand, or loaded as an extension built from the repository, and a desktop window could not have the extension at all.

  - **With `gesso-vite-plugin`** there is nothing to add: a dev server puts the panel in the page of a project that has `gesso-devtools` installed. `gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } })` changes the corner and the key, and `devtools: false` leaves it out. A browser that a test drives has no button.
  - **In a desktop window** made from the Electrobun template, `hutch run dev` and `hutch run start` have it. An app you already have needs `gesso-devtools`, a few lines in its view and `--mode development` on two scripts; [the devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel#in-a-desktop-window) has them.
  - **Anywhere else**, `mountDevtools(app)` from `gesso-devtools` is the one call.

  A production build has no trace of it. The panel in the page listens to nothing from outside the page; only `connectDevtools`, which the Chrome extension needs, still does.

  The frame profiler also says how often the display refreshes, beside the frames the app drew. `createApp` and `createSyncApp` apps say which `element` they are mounted in.

### Patch Changes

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
- Updated dependencies [446615c]
- Updated dependencies [63009c4]
- Updated dependencies [a631ffa]
- Updated dependencies [4de73c8]
- Updated dependencies [f539fbe]
- Updated dependencies [6f40c18]
- Updated dependencies [a631ffa]
- Updated dependencies [1e2725a]
- Updated dependencies [cab0008]
  - gesso-framework@0.14.0

## 0.13.0

### Patch Changes

- a43bf7a: `onError` hears what fails to build. A stream bound to a property or to a node's children that threw, a screen whose component threw as the router showed it, and a modifier that threw reached only the console of the thread they happened on, so a route that never opened looked like a button that did nothing. Each now arrives with the new source `build`, naming the part and the node, in the error overlay as well.

  A single-thread app's `onError` also hears a frame that threw, which only a render worker's did. Its listener's `source` is now `'renderer' | 'listener' | 'build' | 'frame'`, exported as `SyncErrorListener`. A `switch` over every `RuntimeErrorSource` needs a case for `build`.

- 7c06fdf: In development, a render-worker task that takes longer than 50 ms is now reported, with what took the time: each component that built or reconciled in it (and the line that used it), each frame phase, each font face parsed and each picture drawn, the most first, with the time spent in each alone. The render worker's console says it at most once in two seconds, the devtools panel shows it in its console, and `InspectionService.slowTasks` emits each one. Gesso watches tasks once the JSX development runtime is used, which a production build never does: a production build does not carry the code that times tasks, and each frame and component reads one empty field. `watchSlowTasks(true)` or `watchSlowTasks({ thresholdMs })` turns the reports on in any build, and `globalThis.__GESSO_SLOW_TASKS__ = false`, set before the first element is made, keeps them off in development.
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

### Patch Changes

- 38a7c25: A render worker no longer posts its frame metrics to the main thread when nothing there listens. Each `frame` message is a structured clone of nested timing objects, sent every frame, and a `createApp` without `onFrame` dropped every one of them. The shell now says in `init` whether it wants them (`frameMetrics`), and the devtools tap asks for them itself, since its action log closes each entry on one.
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

### Patch Changes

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

- bf6cf01: `render_frame` joins the screen tools an agent gets: it draws a module of the project to a PNG, at the width asked for, and answers with it as an MCP image. It draws the module's default export, its only component, or the export named, with the inputs given, in the running application's theme unless `light` or `dark` is asked for. Without a height a frame is as tall as its content; given one, a screen fills it. The answer says when nothing was drawn, and what was thrown while it was drawn. A frame shares the application's channels and services, so a screen shows its real data.

  `renderFrame(root, { width })` is the same drawing for any other use: a tree drawn once by a runtime of its own on an `OffscreenCanvas`, run until it stops asking for frames, sized to its content and read back as PNG bytes.

  An error a frame causes is reported to the agent rather than over the person's screen. The render worker and the devtools overlay leave alone an error a frame has claimed (`claimErrors` in the framework, under a `Symbol.for` key the overlay reads).

  `ServiceRegistry` takes a parent, which `get` falls back to and `has` does not consult, so an offscreen runtime finds the application's services and still registers its own.

  A tool result's `content` can now hold an image (`AgentContent`), so code that read `content[0].text` without checking the part's type needs `resultText(result)`, which joins a result's text.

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

- `FrameMetrics`, the worker's frame message and the proof recording carry the display time a frame was drawn for and the scroll offset of the container the wheel last scrolled, which together show how evenly a scroll moves from one refresh to the next. `durationMs` now counts the phases before a frame's changes are collected (ticks, patches, trackpad pacing, lazy-list mounting); a frame that mounted rows for four milliseconds reported two.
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

- Updated dependencies [dd812b3]
  - gesso-framework@0.6.15

## 0.6.14

### Patch Changes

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

- Updated dependencies [a7bb34e]
  - gesso-framework@0.6.8

## 0.6.7

### Patch Changes

- Updated dependencies [6493881]
- Updated dependencies [4f622ec]
  - gesso-framework@0.6.7

## 0.6.6

### Patch Changes

- gesso-framework@0.6.6

## 0.6.5

### Patch Changes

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

- **`proofPanel`, the main-thread strip a worker app is judged by.** A pulse on the
  main thread's own animation frame, a button that blocks the thread and records
  when on the render worker's clock, and the render worker's rate, worst gap and
  median frame work — with `layout`, the layout heatmap and re-measure count too.
  The recording is published on a global for a budget script to read, including
  the last block's window. The arithmetic is `ProofRecording`, usable without a
  DOM.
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

**The error overlay.** A canvas application that throws leaves its last good
frame on screen, looking exactly like one that works. `mountErrorOverlay(host)`
returns a `report` matching `WorkerAppOptions.onError`, so wiring it is one
line. It draws the message over the application, says which of five sources it
came from and what that costs the running app, quotes the original source line
with a caret under the column, and maps every stack frame back through the
source maps -- decoded in this package, with no dependency. A repeat counts
instead of stacking up, and a dismissal survives an error that throws every
frame.

**The panels**, each written against a port and hosted either by the Chrome
devtools extension or by a pane in the page: the node tree with owners, a
node's report (props with their sources, `listens`, `beneath`, and the layout
explanation), the frame profiler, the action log, and the render and
application workers' consoles with the thread named.
