# gesso-components

## 0.14.1

### Patch Changes

- 142b664: Undo in `CodeEditor` could delete or scramble the text, in two ways:

  - Text with Windows line breaks put in through `edit()`, the find bar, a completion or a browser's correction was counted by two characters for each break, where the document has one. Undo then took that many characters too many: `a\r\nb\r\nc\r\n` put in before `keep1` and taken back left `p1`. The carets after it were as far out.
  - Tab with several carets put the later ones in the wrong place, some past the end of the text, and undoing what was typed next scrambled the lines. Each caret now lands after its own spaces, and two on one line both reach a tab stop.

- 6d34a84: `RichTextEditor`: inline code made plain and then code again is what it was, also with a space at its edge. The space was left outside the marks, and code of only spaces became an empty pair after them. Code made from a selection now holds the spaces selected with it; bold, italic and strikethrough still leave them out, since they don't read as marked with a space at their edge.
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

- 2c0dcfe: `CodeEditor` folds and completes. An arrow beside a line folds the lines that start further in than it does, with Ctrl+Shift+`[` and `]` (Cmd+Option on a Mac) for the block the caret is in, and `fold`, `unfold` and `foldedLines` on its handle. `folding={false}` leaves the arrows out.

  `completions` lists what can be written as a word is typed, after a `.` and at Ctrl+Space. Give it `wordCompletions`, the words of the file and the language, or a function of your own that answers with a list or a promise of one:

  ```tsx
  <CodeEditor
    value={source}
    language={typescriptLanguage}
    completions={({ word, before }) => server.complete(word, before)}
  />
  ```

  A third press on the last line of a file now selects it. It selected nothing.

- 501597a: `CodeEditor` edits source code: line numbers, colours for TypeScript, JavaScript and JSON (or a language of your own), several carets, undo, soft wrap, and the keys that comment, move, copy and delete lines. It draws only the lines in view, so a key takes as long in a file of 100,000 lines as in one of ten. Its handle selects, edits and scrolls, and gives `FindService` the text, so the find bar finds and replaces in the whole file. `codeTokens` holds its font and colours.

  ```tsx
  <CodeEditor label="main.ts" value={source} language={typescriptLanguage} onChange={save} height={400} />
  ```

  A focused `textInput` surface that scrolls now has Space typed into it. The key scrolled the surface by a page instead, and was never typed.

- 446615c: `DockLayout` holds panels that the reader arranges. A tab is dragged onto other tabs to join them, to a side of a group to split it, or to an edge to take the whole side, and dividers resize what is between them. A tab's menu and the arrow keys do the same without a pointer. Where the panels are is plain data to save and give back (`dockRow`, `dockColumn`, `dockTabs`, `reviveDock`), and a panel keeps its text, scroll and state wherever it is moved.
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

### Patch Changes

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

- 602860a: The canvas editing kit snaps a move to equal spacing as well as to edges and centres, draws its guides from end to end of what lines up with the size of each equal gap, and shows the distances to another shape while Alt is held. A shape can be turned (`CanvasShape.rotation`): its outline and handles turn with it, and a resize keeps the far side still. `CanvasSnapOptions.whole` moves, resizes and draws in whole steps. A box under 28 pixels across shows its corner handles only.
- 5280625: `Image`, `Video` and `Picture` take `objectPosition`, as CSS's `object-position`: where the picture sits when `objectFit` leaves room or cuts some off. Each of `x` and `y` is a share of that room, 0 at the start, 0.5 in the middle and 1 at the end, so CSS's `right` is `{ x: 1, y: 0.5 }` and `center bottom` is `{ x: 0.5, y: 1 }`. Any box with a picture takes it as a property, and an SVG picture is placed by it too. Unset, a picture is placed as before: centered for `contain` and `cover`, at the top left for `none`.
- 065c39a: `Menu` takes `maxHeight`, so a long list scrolls in it rather than covering what it was opened over, and an item takes `foot`, which keeps it at the menu's foot, in sight under the list as it scrolls and as it is searched.
- e141e72: Named pictures can be drawn on a picture worker. `definePictures` names the picture components, `pictureRoot` is the picture worker's entry, and `createApp({ pictureWorker })` starts it beside the render worker with a channel between them. `Picture` asks for one by name when it is in view, at its size in device pixels, in the theme, scheme and fonts where it is shown. It keeps drawn pictures within `PICTURE_MEMORY_BUDGET`. With no picture worker, `renderRoot(App).usePictures` lets the render worker draw them itself, one picture per task.
- 0d18aef: An anchored node can move along its anchor's edge from where its placement lines it up: `anchorAlignOffset` on a node, `alignOffset` on an overlay entry and on `Popover`. A positive value moves it in from a `-start` or `-end` edge, toward the anchor's middle; a negative one moves it out past that edge. A menu that opens from a button inside a bar can now line up with the bar's edge rather than the button's, as Mockz's menu does from the mark inside its Find pill. It has no effect when centred, and the node is still kept inside its containing block. In right-to-left text it moves the same way from the edge it lines up with.
- 68b9977: `Toast` takes `maxWidth`: a longer message wraps onto more lines instead of stretching the toast across the page. Without it a toast is as wide as its message, as before.

### Patch Changes

- 602860a: A dialog that is fading out lets the next press through; the click right after Escape was lost. It also grows from its centre as it opens, not from its top edge. A `Tour` gives the keyboard to its Next button, not to its close button. A `Select` takes its corner radius from the theme's `radius.field`, as the other fields do.
- 6a94859: An `Image` or `Picture` with an empty `alt=""` is decorative, as in HTML: no role and no name, so a screen reader skips it. Before, it was an `image` with an empty name.
- 069bf15: `CommandPalette` and a searchable `Menu` find a word in an item's keywords, detail or group only as a run of its letters or as the initials of its words (`sm` for "Steps method"), no longer as letters scattered anywhere in them. The label still takes a loose subsequence. Calcwright's command search listed every command under "Format → Steps method · off" for `pdf`, for the p, d and f in it.
- 2c3496e: A Select, a DatePicker or a ColorPalette opened and closed in a dialog gives the keyboard back to the dialog. Its focus trap ended as the list left the tree, and the release that came after ended the dialog's trap under it, so Escape then closed nothing.
- 12d6110: `Image`, `Video`, `Picture` and `VideoPlayer` take a theme radius name for `borderRadius`, and `Skeleton` for `radius`, as a box does: `<Image borderRadius="small" />` type-checks. They took only a number in their types, while what they draw always took the name.
- c4f64a9: A `Popover` with `framed={false}` no longer cuts the shadow of the frame its content brings. The scroll that holds the content reached only to the panel's edge, so a card's `boxShadows` was clipped away. It now reaches 24 pixels past the panel on every side. A press there is still outside the panel and closes it.
- bcabdfc: `TextInput` and `TextArea` take `onBlur`, called when the field loses focus: Tab, a click elsewhere, or the window left. A field whose value is taken as it is left, as a design tool's number fields are, writes it there as well as on `onSubmit`, so what was typed is not lost when the person moves on without Enter.
- 0b90ecd: `TextInput` and `TextArea` take `onCancel`, called on Escape after the field puts back the value it held when it got focus (`onChange` hears it). A field whose value is taken as it is left uses it to write nothing, as a design tool's number fields drop what was typed on Escape. Without `onCancel`, Escape is left to what holds the field.
- Updated dependencies [2669018]
- Updated dependencies [9ee8a21]
- Updated dependencies [3ab0f3e]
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
- Updated dependencies [b7cdaf1]
- Updated dependencies [010b041]
- Updated dependencies [f8aa521]
- Updated dependencies [b12d60b]
- Updated dependencies [602860a]
- Updated dependencies [9401cb9]
- Updated dependencies [11970a3]
- Updated dependencies [30a797b]
- Updated dependencies [c23cbde]
- Updated dependencies [b4d68f0]
- Updated dependencies [a8f6bf4]
- Updated dependencies [87b1567]
- Updated dependencies [eca62da]
- Updated dependencies [46c3f0a]
- Updated dependencies [88f667f]
- Updated dependencies [b337001]
- Updated dependencies [ed5591e]
- Updated dependencies [4147807]
- Updated dependencies [9ab40a8]
- Updated dependencies [78c51c4]
- Updated dependencies [0be62d9]
- Updated dependencies [27a73db]
- Updated dependencies [f7c9f4b]
- Updated dependencies [4cd804a]
- Updated dependencies [4805dfd]
- Updated dependencies [2684bd1]
- Updated dependencies [66a8132]
- Updated dependencies [bf3a242]
- Updated dependencies [d9813fc]
- Updated dependencies [7ede2e1]
- Updated dependencies [eda3041]
- Updated dependencies [869a307]
- Updated dependencies [20549c4]
- Updated dependencies [52c1ade]
- Updated dependencies [f70007e]
- Updated dependencies [976a126]
- Updated dependencies [7b044f5]
- Updated dependencies [74c668c]
- Updated dependencies [602860a]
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
- Updated dependencies [0a842f4]
- Updated dependencies [07a8ad0]
- Updated dependencies [cf30adb]
- Updated dependencies [82198a2]
- Updated dependencies [7c06fdf]
- Updated dependencies [1b4adf0]
- Updated dependencies [4bfe766]
- Updated dependencies [88f4b01]
- Updated dependencies [1dc4493]
- Updated dependencies [7b044f5]
- Updated dependencies [fd3c6e9]
- Updated dependencies [f71be4b]
- Updated dependencies [df58fa9]
- Updated dependencies [b2675fb]
- Updated dependencies [7e38897]
- Updated dependencies [a069ca4]
- Updated dependencies [32da08c]
- Updated dependencies [602860a]
- Updated dependencies [f892dc5]
- Updated dependencies [3ab0f3e]
- Updated dependencies [946df94]
- Updated dependencies [003e598]
- Updated dependencies [df48d9f]
- Updated dependencies [7b5e082]
- Updated dependencies [72d4ab5]
  - gesso-framework@0.13.0
  - gesso-core@0.13.0

## 0.12.0

### Minor Changes

- 6e4584b: A box sized by `aspectRatio` gives its children a definite height. A box `width={160} aspectRatio={16 / 9}` is 90 high, and a child at `percent(100)` height now fills those 90, as in Chrome. Before, the child was 0 high, because the ratio was applied only after the children were laid out. `Image`, and every other control, now takes `aspectRatio`. The docs for `textWrap` name the CSS each value stands for (`word-break: break-all` is `char`; `overflow-wrap: break-word` is `break-word`). The docs for `borderWidth` point to `borders()` for a border on one side.

### Patch Changes

- a2c1815: Radio groups, segmented controls, native inputs and pagination derive their properties with `mapped` and `combined` in place of RxJS's `map` and `combineLatest`, as buttons and text inputs already do. Held by each, measured on a page of two hundred: a `RadioGroup` of three goes from 108.5 to 79.4 KB, a `SegmentedControl` of three from 84.8 to 68.4, a `NativeInput` from 75.5 to 62.5, and a `Pagination` of nine pages from 477.8 to 335.4, which also mounts in 676 µs where it took 891.
- 057edce: Buttons, text inputs, number inputs, selects, checkboxes and switches derive their properties with one small object where they had a chain of RxJS operators, and a binding listens with one object in place of two functions. With their tokens under one subscription as well, a `TextInput` goes from 82.6 to 61.2 KB and each card of a page of sixty from 509 to 387 KB; opening that page is about 6% faster, and a theme switch over 24,600 nodes about 17%.
- Updated dependencies [a19cb4e]
- Updated dependencies [776b717]
- Updated dependencies [7edbcd1]
- Updated dependencies [5e8168e]
- Updated dependencies [d048b77]
- Updated dependencies [88345d2]
- Updated dependencies [4c2e811]
- Updated dependencies [c4992f7]
- Updated dependencies [95137e0]
- Updated dependencies [e4a0cda]
- Updated dependencies [4df7326]
- Updated dependencies [057edce]
- Updated dependencies [dee98d6]
- Updated dependencies [c5772f1]
- Updated dependencies [7d94a32]
- Updated dependencies [8c53ef5]
- Updated dependencies [079d884]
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
  - gesso-framework@0.12.0

## 0.11.1

### Patch Changes

- Updated dependencies [998f7eb]
  - gesso-core@0.11.1
  - gesso-framework@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [9ce9d03]
- Updated dependencies [435600e]
- Updated dependencies [4890fdd]
- Updated dependencies [54151c1]
- Updated dependencies [4c37b4b]
- Updated dependencies [479774a]
- Updated dependencies [1c601d5]
- Updated dependencies [2661524]
- Updated dependencies [d98aa68]
- Updated dependencies [6bfee51]
- Updated dependencies [ba9c98d]
- Updated dependencies [94e82b1]
- Updated dependencies [e83a266]
- Updated dependencies [45623fe]
- Updated dependencies [1471c29]
- Updated dependencies [a714762]
- Updated dependencies [49f763e]
- Updated dependencies [09b98c3]
- Updated dependencies [622ffab]
  - gesso-framework@0.11.0
  - gesso-core@0.11.0

## 0.10.0

### Minor Changes

- 1e31083: What AI agents do to an app is written down and shown to the person. Every runtime has an `AgentActivityService`; the agent bridge records each call of a tool that can change something (a command, a screen action, an app's own tool that is not read-only) with the agent's name and what came of it (`changed`, `unchanged`, `declined`, `unasked`, `failed`), and leaves reads out. `gesso-components` adds `AgentActivityToast`, which says each burst of changes once the agent is quiet ("Claude Code made 9 changes: update ×8, create."), and new projects include it. `describeAgentActivity` writes that sentence for any run of entries, and `recordAgentActivity(surface, activity)` records a server's calls the same way. Tool results carry what came of them as `_meta['gesso/outcome']`.
- ae2cd97: An AI agent's `@confirm` command is put to the person in their own words, on the app's own screen, and an agent can tell a no from nobody being asked.

  - **Wording.** Text after the tag is the question, with `{parameter}` for an argument: `@confirm Delete the note {id}?`. For wording from the data, `serve(token, { confirm: { remove: id => ({ title, detail, action }) } })` (and `useChannel`'s `source`) words each command's question on the thread that owns the data. `AgentConfirmation` gains `question` and `agent`, the client's own name from MCP's `clientInfo`, which `mcpHandler` and the dev server now pass through.
  - **In-app dialog.** `renderRoot(App).useAgentConfirm(ask)` (and the single-thread builder's) asks on the canvas before the page's `window.confirm`. `gesso-components` adds `agentConfirmDialog()`, drawn with `Dialog`, and new projects use it.
  - **Answers.** `confirm` may answer `'approved' | 'declined' | 'unavailable'` or `{ unavailable: why }`, as well as a boolean. A hidden window, a browser that suppressed its dialog, an in-app question unanswered for `AGENT_CONFIRM_MS` (110 s) and an app with no way to ask now tell the agent that nobody could be asked and why, where they used to say the person declined or hold the call until it timed out.
  - `messageBoxConfirm` in `gesso-electrobun` shows the question, its detail and which agent asks, with the question's own word on its button.

- 54b2444: Canvas editing kit: what a drag snaps to is taken when it begins, so a shape that moves with what is dragged (a dimension glued to a corner) is never snapped to. A shape's `anchor` is the point a move snaps to the grid by, and `snap.gridOrigin` is where the grid's lines cross, so an application's numbers stay round. A handle can be `snaps: false`, dragged freely for a turning handle that steps by its own rule, and `look: 'none'`, drawn by the application. Every edit carries `modifiers`, whether Shift and Alt were held. `snapMove` and `snapPoint` take the same grid origin and anchor, and a shape's `movesWith` (a dimension glued to a corner) keeps it from being snapped to while what it follows moves. Calcwright's whole drawing editor runs on the kit with these.
- 7b48a10: Canvas editing kit: `clickToDraw` lets a click begin a shape and the next press end it, with the shape following the pointer between; a drag still draws. `typedValue` takes a size typed while a shape is drawn or anything is dragged (`480`, `480<30`, `300,200`, `Ø100`): a digit opens the readout as a field, the application makes the edit exact from the text, and Enter ends it there. With shapes chosen, a typed value and an arrow move them by it. `commitTyped` commits a value from elsewhere, `typed` is the text being typed, and `handle.pointerUp` and `handle.pointerMove` say whether they began or moved a clicked shape.
- 15b47cd: Canvas editing kit: `focusRing` draws a ring round the canvas while it has the keyboard, after a click as well as after Tab, and none while a field beside it has it, so it is always clear where the next key goes. `CanvasEditor` takes it as a prop. A canvas built on `canvasEditing` calls the new `handlers.onFocus` and `handlers.onBlur` from its focusable node, and `focused` says whether it has the keyboard.
- 081cb60: Canvas editing kit: a `SnapHit` can carry a `label`, and the overlay writes it in small type beside the snap mark (`end`, `center`, `tangent`, `grid`), at the place nearest the mark that is clear of the readout. A `SnapTarget` can carry one too, and `snapPoint` and `snapMove` pass it to the hit. `CanvasOverlayState` takes an optional `snapLabel`, and `show` takes one for an application's own drags.
- 7b48a10: Canvas editing kit: while a point is dragged or drawn, Tab moves it to the next snap in reach and Shift+Tab to the one before, as in AutoCAD, for two snaps close together (a hole's centre and a tangent to it). `snap.candidates` gives the application's snaps in reach, best first; without it, Tab steps through the shapes' `snapPoints` in reach. `toPoint` and `candidates` are told `reach`, in canvas pixels at the zoom now (`CanvasSnapContext`).
- a3cb0c8: The canvas editing kit: `CanvasEditor`, and `canvasEditing(ctx, options)` under it, for a canvas whose shapes the application owns. The application describes its shapes (an id, a box, a name, optionally its own handles, hit test and snap points) and paints them; the kit chooses by click, Shift-click and marquee, outlines the shape under the pointer, puts eight handles on a chosen box (a side handle moves one side, Shift on a corner keeps the proportions) or a shape's own handles, snaps to points, edges, centres and a grid with guides and a mark, shows a measured readout beside the pointer, answers the arrows, Alt+arrows, Tab, ⌘A, Delete and Escape, and puts each shape in the semantics tree as an option a screen reader or an agent chooses. Edits (`move`, `resize`, `handle`, `draw`) go `start`, `live`, `end` or `cancel`, each value a total since `start`, so one drag is one undo step and Escape rolls it back. The pure parts (`resizeRect`, `snapPoint`, `snapMove`, `holdAngle`, `readoutText`, `paintCanvasOverlay`, `paintReadout`) work without a canvas. Designed against Calcwright's drawings, Flatwright's parts and Mockz's screens.
- 84d5070: `Chart` draws line, area, bar and scatter charts of plain rows. `x` names the field that places a row (on a linear, time or band axis), and each of `series` names a field to draw. Ticks are round numbers or calendar steps, written in the locale of the `I18n` the chart is under. Series take the eight colours of `chartTokens`, a light list and a dark one, chosen by the theme's background. The pointer shows a crosshair and one tooltip with every series. The arrow keys move through the points, and the plot is a `slider` whose value text reads each point out. The chart is a `group` whose description says what it shows, and "Show as table" shows the rows in a read-only `DataGrid`. A line of 100,000 points keeps at most four points for each pixel column, and a hover does not draw the series again. `describeChart` writes the same description for an app's own channel.
- d883441: Waits that change something on their own run on the clock where they are drawn, so a design tool playing a screen slowed, paused or scrubbed sees a toast leave, a tooltip open and an exit's fallback end when its motion says they would.

  - `AnimationService.after(ms, fire, { clock })` and the modifier host's `after(ms, fire)` call `fire` once `ms` have passed on the clock, and return the way to call it off. On a slowed clock the wait is slowed; while it is paused it holds and asks for no frames; a seek past it fires it; on a settled clock it never fires, so a board's picture of an open toast stays open. Without a clock it is a plain timer, as before.
  - `AnimationDriver.after(ms, fire, clock)` is the wait itself, measured from the first frame after the call.
  - `Toast`'s `duration`, `Tooltip`'s `delay` (the component and the `tooltip()` modifier) and `Presence`'s `exitTimeout` use it. They used to count real time whatever the clock: at a quarter of the speed a toast left before its entrance had finished.

- 457251a: A right-click opens a menu again. The browser's own is held back over the canvas, and nothing took its place, so right-clicking a field, selected text or a link did nothing. `ContextMenus`, wrapped round an app's root once, offers Cut, Copy, Paste and Select All on a text field (focusing it first, as a browser does), Copy on selected text, and Open Link in New Tab and Copy Link on a `Link`. It answers only what nothing inside answered, so a node with its own `contextMenu` keeps it. `EditingService` gains `cut`, `copy`, `paste`, `selectAll`, `copyText`, `selectedText` and `focusedField`, which it does through the shell's clipboard. Both `create-gesso-app` templates wrap their screen in it.
- 38a7c25: A text field can ask for a phone keyboard and for spellchecking. `EditableText` takes `inputMode` (`'numeric'`, `'decimal'`, `'email'`, `'tel'`, `'url'`, `'search'`) and `spellCheck`, and the shell's editing proxy sets `inputmode`, `spellcheck` and `autocorrect` from them while the field has focus; they were always off before. `TextInput` and `TextArea` take both, and spellchecking is on by default in a `TextArea`, which is for prose, and off in a `TextInput`. `NumberInput` asks for the decimal pad when its `min` is zero or more (iOS's has no minus sign), and `RichTextEditor` spellchecks its text but not its code blocks. A `secret` field is never spellchecked.
- c9689b1: The pieces of a property inspector. `InspectorSection` is a heading that folds the rows under it, and `InspectorRow` is a label and its value, the labels in one column so a section's values line up. `UnitField` is a number with a unit: typed (in another unit it knows too, `2 in` in a field in mm), stepped with the arrows (Shift ten, Alt a tenth) or scrubbed by dragging its label, live through `onChange` and committed once through `onCommit`. `mixed` shows `Mixed` for a selection whose values differ, and `onNudge` reports how far an arrow or a scrub moved instead of a value, so each chosen thing moves from its own, or a formula `b/2` scrubbed by 20 becomes `b/2+20`. `sharedValue(values)` is the value several things share, or mixed. Calcwright, Mockz and Flatwright each built these by hand.
- 4facdb3: The motion report says how an overlay panel leaves. `motion()` takes `exit` and `leavesAfter`, for the report only, and `inspectNode(node).motion` carries them. A Popover or Menu reports its exit, and a Toast also reports its duration as `leavesAfter`, so a design tool that draws the panel open can still hand off how it goes.
- c2eca7b: Popover, Menu and Toast enter and leave with motion of their own, and a Dialog leaves the way it came, on the clock where they are drawn.

  - `Popover` and `Menu` fade and grow a little out of their anchor's side, and leave the same way. `Toast` fades in rising 8 pixels, and leaves the same way. Each takes `enter` and `exit` (a motion state, or `null` for none), read when it opens and closes. A panel stays in the overlay layer until its exit has played; opened again on its way out, it turns round where it stands. A press on a menu's backdrop still closes it at once.
  - `Dialog` fades and shrinks out after Escape, its close button or `open` going false, and reports `onClose` once it has gone. A press on the backdrop still closes it at once.
  - On a settled clock (a design tool's board) every panel is drawn open at rest and goes at once; under reduced motion it comes and goes at once.
  - The default fades start from an opacity of 0.001, not 0: the focus manager treats a node at opacity 0 as inert, and a panel has to take focus on the frame it opens.
  - `motion()` set to a state and back before a frame had passed no longer ends at the first state: the way back cancels what was still driving a channel away.

- 6d7e31b: `swipeToDismiss` lets a person swipe an element away, and `Drawer` and `Toast` take it as a prop.

  - `swipeToDismiss({ direction, onDismiss })` is built on `draggable`. Past `distance` (half the element's size) or flicked faster than `velocity` (500 px/s), the element leaves by its edge on the clock where it is drawn and `onDismiss` is told; returning `false` keeps it, and it springs back. Short of both, a `spring` brings it back from the release velocity. `fade` fades it as it goes; `onSwipe` hears the distance. It moves the element through a motion layer of its own, so it composes with `motion`.
  - `Drawer`'s `swipeToDismiss` closes it with a swipe towards its edge, the dim following, as Escape would. `Toast`'s flicks it away towards the side it is pinned to, fading. Both are off by default and only while `dismissible`.
  - The inspection report gives a `swipeToDismiss` modifier as `{ kind: 'swipeToDismiss', direction, distance?, velocity?, fade? }` and its timing.

- d3b7efe: `Toolbar` takes `items`: tools it draws itself, each with a tooltip that says its label and shortcut. The tools that do not fit the toolbar's width fold, from the end, into a ⋯ menu at its end and come back when there is room. The toolbar becomes one tab stop that the arrows walk, ⋯ included. An item can be `pressed`, `disabled` or start a group with `separator`. `shortcutBadges` draws a short shortcut in its button's corner, and `keepFocus` lets a pointer press leave keyboard focus on a canvas that takes the tool keys. A toolbar with children only is unchanged. Calcwright's drawing toolbar was hand-built at a fixed 460 px and ran past the page on a drawing near its right edge.
- e388acd: `Toolbar` takes `wrap` with `items`: the tools that do not fit go onto more rows instead of into the ⋯ menu, and nothing folds. It is still one tab stop. Left and Right walk every tool across the rows, and Up and Down go to the nearest tool in the row above or below.
- b048960: A `Tour` step can be done by doing it. `advance: 'action'` moves the tour on when the step's target is pressed, after the target has acted on the press, and takes Next off the card; `'both'` takes either. `onEnter` and `onLeave` run as a step opens and closes, to open the sheet or tray its target is in, and are given `next`, `back` and `end` for a step that completes itself another way. HighGuide's quality-filters walkthrough asks for a filter to be picked, and its surface steps open the Filters sheet before they point into it.
- 2a395af: `Tour` steps can point at an element by name. Give the element `modifiers={[tourAnchor('quality-filters')]}`, wherever it is drawn, and the step `target: 'quality-filters'`: no ref is passed down from the screen. A tour takes the holder of the name nearest to it in the tree, so a screen drawn twice, as a design tool's board draws a walkthrough's steps, points each copy's tour at its own copy's elements. `toursUnder(root)` reads the tours under a node as plain data (steps, anchor names, side, padding, the step shown), with each step's target, the card as shown and where the `Tour` is drawn, for a design tool. Mockz's HighGuide walkthrough needed about 25 changed lines in two shared components to pass refs down to its targets.
- f495c82: `Tour` takes `blocks` (`outside`, the default; `all`, which takes presses on the target too, for a step that only explains it; `none`, a dim that is only a picture), a hole `radius`, both for the tour or per step, and a `dim` colour. The hole's radius glides with the hole. While the dim takes presses, the card is modal and controls the target, and `ui_snapshot` leaves what a modal record controls in reach: an agent's outline of a tour lists the card and the lit element, not the page under the dim. What the card controls may be a plain row with no semantics of its own: a `UiHost` with `within` (Gesso's runtime has it) keeps the records inside that row in reach. `reachableRecords` is exported from `gesso-framework/agent`, so a tool that reads a screen in its own words leaves out the same records. HighGuide's walkthroughs block clicks on the target for the steps that only explain it, round a chip's hole, and dim in black at 0.7.
- 6a862ca: A `Tour`'s card glides with the hole from one step to the next, instead of jumping to the next target ahead of it. `arrow` points it at the target from the edge that faces it, on whichever side the card ended up. `card` draws the inside of the card for a design whose card is not Gesso's, from a `TourCard` (the step's words, the count, and `next`, `back` and `end`); `counter` words the count, such as "2 / 6"; and `cardWidth` sizes it. HighGuide's walkthrough card is 320 wide, with text buttons and chevrons, a "2 / 6" count and a 12 px arrow, and glides with its cutout.
- 7f9618f: `TourReport` has `motion`: how the tour moves, by the names it plays them with. The hole and card glide `normal`/`standard` between steps, the dim fades in `slow`/`decelerate`, and the card fades in `fast`/`decelerate`. A design tool can hand off a walkthrough's motion with its steps.

### Patch Changes

- dfea675: Canvas editing kit: `groupHandles: false` keeps several chosen shapes from sharing eight handles, for an application that resizes one shape at a time; the dashed box round several chosen shapes is drawn either way. `colors` takes the readout's plate, ink and font (`readout`, `readoutText`, `readoutFont`), and so does `paintReadout`, so an application's own palette and type carry over.
- ef60aef: `canvasEditing` paints its overlay again only when the zoom scale changes, not on every frame of a scroll. The overlay followed the canvas's screen box, which a scroll moves on every frame, and drew the same overlay each time.
- 7539aa2: The keys that scroll a page no longer scroll it under an application that uses them. In a worker, the shell could not wait to hear whether Down was used, so with a menu open in an embedded app, Down moved the highlight and scrolled the page as well. The runtime now says ahead of time which of the arrows, Page Up and Down, Home, End and Space it will use at its focus, and the shell cancels those and no others. A key is claimed when a key handler from the focused node up is marked with it, when a role on that path owns it (a menu, a list, a grid, a tree, a slider, a tab list, a toolbar and others), or when the keyboard's own scroller would move a pane with it, only the way the pane has room to go. A key nothing will use still scrolls the page.

  `keymap` marks its handlers with their keys. `claimKeys(handler, keys)` marks one written by hand, `claimedKeysOf` reads a mark, `keysClaimedOnPath` works out the claims for a focus, `isScrollingKey` and `SCROLLING_KEYS` name the keys, and `UiKeyboardScroller.wouldScroll` says whether a key would move a pane without moving it. `GessoRuntime.onClaimedKeys` and `claimedKeys()` give the set, and the render worker posts it as a `claimedKeys` message.

- e4618c1: A frame where only a leaf was laid out again, and no box moved, is now drawn in part. Before, any layout pass counted as moving a box, so a label whose text changed in a box of the same size drew the whole surface. The layout engine still counts a pass as a move when a node with children, a sticky node or an anchored node was laid out, because those can change what is drawn without writing a box.

  The video controls' time label keeps one width while the clip plays. A canvas cannot ask for tabular figures, and in `system-ui` on macOS the label was up to 6 px narrower or wider from one second to the next, which moved the volume and fullscreen buttons. The label's width is now held by hidden copies of it written with each digit, so the clock ticks without moving anything, and a playing clip draws no whole frames.

- 611e9b1: `ColorPalette`: a `PaletteColor` takes `swatch`, what it is painted when its `value` is not itself a colour, so an app can offer colours it names its own way (a drawing's `blue`, drawn as its own blue). A recent colour the grid has is named and painted as the grid does it ("recent red", not "recent #ff0000"). `customLabel` names the "Custom colour…" row, for a page in US English. `Button` takes `onFocusChange`, told from its own focus and blur, as `InspectorSection`'s is.
- 37ff089: The Menu key and Shift+F10 open a context menu. The keyboard controller sends the focused node the `ContextMenu` event a right-click sends, so `ContextMenus` and the `contextMenu` modifier answer both without asking which. With nothing focused, it asks the text node the canvas selection ends in. A key listener that calls `preventDefault()` takes the key. The event has no buttons and no modifiers, so Shift+F10 does not read as a Shift-click.

  The runtime opens the menu from under the caret in a field, and otherwise from the focused node's lower left, kept inside the canvas. `KeyboardControllerOptions.contextMenu` takes that point (`menuAt`) and the node to ask when nothing has focus (`unfocused`), `isContextMenuKey(key, modifiers)` says which keys ask, and `UiSelectionController.endNode` is the text node a selection ends in.

  The worker shell cancels both keys on the spot, as it cancels Tab, and the editing proxy's textarea and the semantics mirror hold the browser's menu back, so the browser's menu no longer opens over the app's.

  `ContextMenus` no longer shows a blank row between Paste and Select All, or between a link's items and a field's: the rule is drawn above the item that starts a group, and there is no empty item for the arrows to stop on.

- cb5b0fd: DOM islands: a box in the layout that a real DOM element covers, for what a canvas cannot be. A password manager, the browser's autofill and a phone's one-time-code suggestion fill only a real `<input>`, and a map, a payment field or an embedded editor comes as DOM.

  `NativeInput` in `gesso-components` is a text field whose text is a native `<input>`. The canvas draws its label, frame, focus ring and message. Fields with the same `form` are one `<form method="post">` on the page, so Chrome sees a username field and a password field as one sign-in form. Enter submits the form with `requestSubmit()`, which a password manager watches for. A sign-in button drawn on the canvas calls `IslandService.submitForm`. The shell registers the field with `createApp({ islands: [nativeInputIsland] })`. Only the field you type in shows its DOM text, and the canvas draws every other field in the same font.

  For an island of your own, declare a token with `island<Props, Event>(kind)` in the contract module. Register a factory on the shell with `provideIsland(token, factory)`, or with a function that imports the factory when the first island of that kind mounts. Put it in the tree with `<Island of={token} props={…} onEvent={…} />`. `elementIsland(create)` makes the element once. `islandController()` posts messages to the element. The `standIn` rule hides the element while its box moves and draws the island's children in its place.

  On every frame the shell places each element over its box, snapped to device pixels. Scroll containers clip the element. Overlay entries and sticky nodes cut it away where they cover it, so a menu opened over a field shows and takes the press. A menu's transparent backdrop makes the element ignore the pointer without hiding it. An island is a tab stop. Tab, Shift+Tab and an unused Escape in the element go back to the app's focus order. A wheel over the element scrolls the canvas unless the element keeps it. The semantics mirror points at the element with `aria-owns`. The island host loads as a separate chunk, only for an app that registers islands. The element is one frame behind its box while the box moves. The islands guide has the measurements.

- faf6c3d: Ctrl/Cmd+F works out of the box. The runtime tells the shell whether a `FindBar` is mounted, and the shell takes the shortcut from the browser exactly while one is, so an application with a bar no longer has to know to pass `interceptFind: true`, and one without keeps the browser's find. `interceptFind` still overrides it either way. `FindService.hasBar` says whether a bar is mounted, and `ShellService.claimFindShortcut` is the request behind it. Both `create-gesso-app` templates now mount a `FindBar`.
- ea3d56a: `UnitField` and `InspectorSection` take `onFocusChange`, told from the control's own focus and blur, so moving focus from one control to the next is told as this one's blur before the next one's focus. A focus event does not bubble, so a box round the control could not hear it, and Calcwright's inspector closed its diagram when a unit field took focus.
- 0536e09: `ProgressBar` paints its fill and its indeterminate sweep at a fraction of the track instead of laying them out there, as `Slider` with `paintedFill` does. Each step of the sweep, and each new value, was a layout change, so it drew the whole surface. Now it is a new picture of a box that does not move, and the frame draws only the track. The edges are snapped to device pixels as a laid-out box's are.
- 5dc690b: A playing clip's seek bar moves without a layout change, so its frames are drawn in part on both renderers. The fill and thumb were laid out at the position, and every step of it (ten a second) was a layout change, which draws the whole surface. `Slider` has a new `paintedFill` prop that draws the fill and thumb at the value instead, on whole device pixels as a laid-out box is; `VideoControls` turns it on for the seek bar. A slider with its label hidden also stops giving the hidden label new text, which was laid out once a second for a seek bar.
- 1307e17: Text that can be selected shows the I-beam under the pointer, as a paragraph does in a browser, unless a box around it sets a cursor of its own; before, only an editable did. `DatePicker` starts its weeks on the day the platform's locale does, Sunday in the US and Canada and Monday in most of Europe, where it always started on Monday; `weekStart` still overrides it, and `localeWeekStart(locale)` is exported.
- 135ba41: `Toolbar` with `keepFocus`: a mouse press now chooses the tool, and opens ⋯, on the press itself. A press whose default is prevented is followed by no click, so tools did nothing under the mouse. ⋯ keeps focus where it was too. `onFocusChange` says when focus comes into the toolbar, its ⋯ menu included, and when it leaves, for a panel that stays open while its own controls have focus.
- 55d4a7f: Applications can be translated. `createI18n` takes catalogs of ICU messages (plural, select, selectordinal, number, currency, date and time), typed by the source catalog with `defineMessages` and `Translations`, and `provideI18n` gives them to a subtree. `i18nFrom(ctx).message(id, values)` is a cell that follows the language and any cell argument. `setLocale` switches language while the app runs, and loads a catalog first, so the old language stays until the new one is ready. `i18n.direction` mirrors the root for Arabic and Hebrew. The built-in components read their own words (`Dismiss`, `Close`, `Previous page`, and the context menu) from the `I18n` they are placed under, and show English when none is provided. `componentMessages` is the English catalog to translate them from. `DatePicker` names days and months in that language unless its `locale` says otherwise. `gesso-framework/worker` has `defineMessages` and `formatMessage` for the data layer.
- 49e5bb9: The rate, the loop and the volume of a video with sound now reach the sound. A `VideoClock` can have `setRate`, `setLoop` and `setVolume`. The clip gives them to the clock when it is ready and again each time the transport changes one. On a clock with `setLoop` the clip loops with its sound; on a clock without it the clip holds its last frame at the end. `audioClock` has all three and gives them to `AudioService` while its source is the one loaded, and again each time that source is loaded.

  `AudioService` has `setRate` and `setLoop`, and `AudioState` has `rate`. The shell sends the element's rate in each sample, and the position moves on at that rate between samples. A `load` puts the rate back to 1 and the loop off, as a new source on an element does, and the load request now goes to the shell before the state changes, so a subscriber that answers the new source reaches the shell after it. `AudioRequest` has `rate` and `loop`, and `AudioElementLike` has `playbackRate` and `loop`.

  `Video` draws its volume control when its `clock` has `setVolume`, as well as when it has `onVolume`.

- d5cae5f: `AnimationService.waitsOn(clock)` says when the last wait on a clock (`after`) is due, as `endsOn` says when its last animation ends. A design tool's filmstrip reaches a toast's exit with it. A wait asked for with `after(ms, fire, { clock, fallback: true })`, an exit's safety net, is left out; Presence's and the overlays' own exit fallbacks are asked for that way.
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
- Updated dependencies [009bcd1]
- Updated dependencies [497d734]
- Updated dependencies [bf24788]
- Updated dependencies [e7e0e70]
- Updated dependencies [902fd51]
- Updated dependencies [0aeadf0]
- Updated dependencies [ac4a8dd]
- Updated dependencies [6a135b9]
- Updated dependencies [0b322fb]
- Updated dependencies [2b8ff6d]
- Updated dependencies [5f15884]
- Updated dependencies [9149554]
- Updated dependencies [7539aa2]
- Updated dependencies [e4618c1]
- Updated dependencies [d883441]
- Updated dependencies [e7e0e70]
- Updated dependencies [bed37d1]
- Updated dependencies [7f93fc0]
- Updated dependencies [37ff089]
- Updated dependencies [457251a]
- Updated dependencies [9c63d9a]
- Updated dependencies [cb5b0fd]
- Updated dependencies [e7e0e70]
- Updated dependencies [4f5fff4]
- Updated dependencies [730bbec]
- Updated dependencies [af8a271]
- Updated dependencies [faf6c3d]
- Updated dependencies [aa5c02b]
- Updated dependencies [38a7c25]
- Updated dependencies [a2525d7]
- Updated dependencies [38a7c25]
- Updated dependencies [7125117]
- Updated dependencies [e7e0e70]
- Updated dependencies [e7e0e70]
- Updated dependencies [38a7c25]
- Updated dependencies [38a7c25]
- Updated dependencies [954fec3]
- Updated dependencies [eaa88b3]
- Updated dependencies [bf31a52]
- Updated dependencies [47b87fd]
- Updated dependencies [38a7c25]
- Updated dependencies [a437a6e]
- Updated dependencies [38a7c25]
- Updated dependencies [ab94f67]
- Updated dependencies [8d8fc32]
- Updated dependencies [a3912c6]
- Updated dependencies [4102960]
- Updated dependencies [c143005]
- Updated dependencies [f7290b4]
- Updated dependencies [6b7673e]
- Updated dependencies [45bf642]
- Updated dependencies [4facdb3]
- Updated dependencies [c2eca7b]
- Updated dependencies [38a7c25]
- Updated dependencies [5875372]
- Updated dependencies [a1b5bb6]
- Updated dependencies [2d8fef8]
- Updated dependencies [285463b]
- Updated dependencies [a052a58]
- Updated dependencies [9c63d9a]
- Updated dependencies [9591cee]
- Updated dependencies [37dd0d6]
- Updated dependencies [11adb0b]
- Updated dependencies [82f1f23]
- Updated dependencies [03277ae]
- Updated dependencies [04a60c9]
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
- Updated dependencies [32353aa]
- Updated dependencies [867c52e]
- Updated dependencies [3376865]
- Updated dependencies [fd02f4f]
- Updated dependencies [d2f22d3]
- Updated dependencies [bda8608]
- Updated dependencies [8976f73]
- Updated dependencies [15761ed]
- Updated dependencies [6d7e31b]
- Updated dependencies [b7b0e07]
- Updated dependencies [7d45c5d]
- Updated dependencies [361f04e]
- Updated dependencies [1307e17]
- Updated dependencies [5f15884]
- Updated dependencies [c048bfe]
- Updated dependencies [f495c82]
- Updated dependencies [55d4a7f]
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
  - gesso-framework@0.10.0

## 0.9.0

### Minor Changes

- 927d1b4: A `MenuBar` menu can hold submenus, as a `Menu` can. An entry `{ label, submenu: entries }` shows `›` and opens its entries beside it: Right, Enter or Space opens it from the keyboard, the pointer resting on it opens it, and Left or Escape goes back to it. A command chosen in a submenu goes to `onChoose` and closes everything. `MenuBarState` has an optional `trail` for the submenus open, and `isMenuBarSubmenu`, `menuBarLevels` and `MenuBarSubmenu` are exported. `MenuBarEntry` now includes `MenuBarSubmenu`.
- 927d1b4: A `Select` can put its options in groups under headings. Give options next to each other the same `group` ("Your machines", "Cutting services"), and the list draws them under that heading as a `group` named by it, which a screen reader announces. The heading is not an option: the arrows, `Home`, `End` and type-ahead pass it by.
- ed789a5: `Select` says which option its open list highlights: `onHighlight` hears the option's value each time the arrows, a typed letter or the pointer move the highlight, and `null` when the list closes, for showing what choosing an option would do before it is chosen. The highlight now follows the pointer too, as `Menu`'s does, so Enter takes the option under the pointer; a disabled option still never takes it. Found by Flatwright, whose "Flange on an edge…" list lights up on the drawing the edge each option names.

### Patch Changes

- beff1b6: An open `MenuBar` menu closes when focus goes somewhere outside the bar and its menu, as when a shortcut opens a dialog or a field is clicked into, the way a press outside closes it. It used to stay open and draw over the dialog.
- 393fae5: A `MenuBar`'s titles follow its `menus`: a menu added, taken away or renamed after the bar is built gets its title, and opens. The bar used to build its titles from the first value only, and warned that it had read `menus` with `.value`.
- 288971f: A `NumberInput`'s step buttons are named for its field, `Increase Guests` and `Decrease Guests`, so two number fields in one form no longer offer two buttons both called Increase.
- 422b2f4: A `Toast` kept up while its `message` changes shows the new notice whole: its action button, tone and screen-reader label follow their inputs, and the new message gets the whole `duration` from when it arrives. The toast used to build its body from the values it opened with, so a second notice before the first had gone showed the new words with the old button, tone and label, and closed on the first notice's timer.
- 1184c81: A `Tour` that is not modal gives the keyboard to the card on every step, not only the first: the overlay keeps the card's node from step to step, so the card took it once and, after Next or Back, nothing had it. A step whose target holds the place the person last worked in gives the keyboard back there instead, so after typing on a step and pressing Next, by pointer or by key, the next keys go where they typed. Found by Calcwright, whose tutorials have the person type on the worksheet step after step.
- Updated dependencies [103f0fc]
- Updated dependencies [c8b7e5f]
- Updated dependencies [42f0507]
- Updated dependencies [8959371]
- Updated dependencies [c8226fc]
- Updated dependencies [d3833b9]
- Updated dependencies [17fcd3a]
- Updated dependencies [444ed7f]
- Updated dependencies [13e00a8]
- Updated dependencies [11f0ed8]
- Updated dependencies [97e544f]
- Updated dependencies [0b97f2e]
- Updated dependencies [bf8cd45]
  - gesso-framework@0.9.0
  - gesso-core@0.9.0

## 0.8.4

### Patch Changes

- 465a6cc: `Tour` takes `modal: false` for a tutorial that has the person do each step: the card takes the keyboard as a step opens, but the target can take it from there, so a field in the lit hole can be typed in and a control that opens something by taking focus opens it. Presses outside the hole are still the dim's. The default, `modal: true`, keeps the keyboard in the card as before.
- gesso-core@0.8.4
  - gesso-framework@0.8.4

## 0.8.3

### Patch Changes

- 3eb2d34: A `MenuBar`'s titles are menu items now, named and marked `expanded` or `collapsed`, as the menubar pattern has them. They were rows with no role, so a screen reader read them as text and an agent's `ui_press` could not open a menu.
- gesso-core@0.8.3
  - gesso-framework@0.8.3

## 0.8.2

### Patch Changes

- Updated dependencies [c17fddb]
- Updated dependencies
- Updated dependencies [ca21c6f]
  - gesso-framework@0.8.2
  - gesso-core@0.8.2

## 0.8.1

### Patch Changes

- 34a7ee4: Markdown: a nested list item whose text spells a task's box over two lines (`[`, then `] a` on the next line) is written escaped, so it reads back as the bullet it was instead of a task.
- Updated dependencies
- Updated dependencies [5df787f]
- Updated dependencies [f2dc13c]
- Updated dependencies
  - gesso-core@0.8.1
  - gesso-framework@0.8.1

## 0.8.0

### Minor Changes

- 6eb71c2: `StartingInputs` draws what it holds with the components in it started from inputs named by component, over their parents': a screen at a moment, a list scrolled down or a tour at its second step, without a copy of the screen. `ScrollArea` takes `scrollY`, where it is scrolled to.
- 2846e0b: `Tour` walks a person through a screen one element at a time: everything but the element dims, through a rounded hole that follows it, and a card beside it explains it, with Back, Next and a count. Steps point at a `tourTarget()` given to the element as its `ref`. Underneath, an anchored node or overlay entry can be placed `over` its anchor, at the anchor's size grown by the offset, and such an entry leaves presses on the rest of the anchor to the anchor.
- c6b56b6: A control handed a value and no `onChange` now starts at that value and changes when it is used, as it would with `defaultValue`. A new value from the parent starts it again. Before, it stayed where it was until the application moved it. A screen written as a picture of a moment, `<Switch checked={true} />`, is now one a person can use, and a component of your own that goes through `controlled()` gets the same behavior. A control that only the application may change should say so with `readOnly` or `disabled`. A control whose `onChange` declines a change is unchanged: it still shows what the application writes back. So is a `Drawer` whose owner listens only through `onClose`. A component of your own with a second output like that names it in `controlled()`'s new `heardBy`.

### Patch Changes

- 5b5e756: A `UiClock` decides how time passes for the animations under a node: `provide={[provided(UiEnvironmentKeys.clock, clock)]}`. On a `settled` clock every animation lands where it is going the moment it starts, a spinner included; on one with a `speed`, time runs at that rate (0 is paused), and the speed can change mid-flight. Transitions, `motion` states, hover and press read the clock from their node; `AnimationService.animate` and `spring` take a `clock` option, which `Dialog`, `Drawer`, `Skeleton`, `Spinner`, the progress bar and smooth scrolling pass. An overlay now keeps the clock it was opened under, and every environment key the application provides, so a component in a dialog reads with `ctx.environment` what its opener reads.
- 2846e0b: `OverlayScope` gives a part of the tree overlays of its own: a dialog, menu or tooltip opened inside it is drawn inside it, dimmed, centred, placed, clipped and transformed with it, and what is outside stays pressable. `useOverlay` opens in the nearest scope, or the runtime's layer outside every scope. For a screen played inside another tool.
- 1477361: `RichTextView` keeps a list's marker at its width: beside an item that wrapped it shrank to its glyph, so a wrapping item began further left than one that fit on a line.
- d2d860b: What a design tool needs to save a moment of a played screen: `liveInput(name, read)` says what a component holds now, `controlled` and `ScrollArea` say it, and the inspector reports it as an owner's `live`. `StartingInputs` takes a list per name for each instance in the order made, a started input is the parent's again once the parent passes something new, and nested, the outer one wins input by input.
- 06350a6: `ScrollArea` is a scrolling region that says where it is: the bottom edge fades while there is more below, the top once it has moved off the start, and past `backToTopAfter` pixels a button eases in that scrolls it back smoothly, on the clock where it is drawn. The fades blend into `fadeColor` (`background` unless said), and `backToTop` takes the design's own drawing of the button. Its `padding` (and `paddingX`, `paddingY`) pads the content inside the scroll bar, so the area can run to the edges with its bar there. A gradient stop takes an `opacity`, applied once its palette name is resolved, so a fade to nothing stays its own colour rather than passing through grey on the way to transparent black.
- 60f80ee: A `Tour`'s hole glides from one step's target to the next over the design's `normal` motion, rather than jumping; a step with no target shrinks it to a point, and it is there at once on a settled clock.
- Updated dependencies [cfd37de]
- Updated dependencies [00c6f8b]
- Updated dependencies [5b5e756]
- Updated dependencies [44fc232]
- Updated dependencies [a304d6e]
- Updated dependencies [d048f25]
- Updated dependencies [33de404]
- Updated dependencies [2846e0b]
- Updated dependencies [9f3f440]
- Updated dependencies [ec41942]
- Updated dependencies [d2d860b]
- Updated dependencies [06350a6]
- Updated dependencies [33de404]
- Updated dependencies [ae9e83c]
- Updated dependencies [60b4d52]
- Updated dependencies [6eb71c2]
- Updated dependencies [3ac8a63]
- Updated dependencies [fdbf5be]
- Updated dependencies [2846e0b]
- Updated dependencies [8fe90de]
- Updated dependencies [c6b56b6]
  - gesso-core@0.8.0
  - gesso-framework@0.8.0

## 0.7.0

### Minor Changes

- 5b66cbf: SVG files draw. An `Image` whose source ends in `.svg` or is a `data:image/svg+xml` URL reads the file in the worker and draws it as vectors through `PaintSurface`, on either renderer, at whatever size the node is laid out at, rather than failing because `createImageBitmap` refuses SVG. `objectFit` places it, the file's own size sizes the node when nothing else does, and `currentColor` is the theme's text colour. Drawn: paths and basic shapes, groups, `<use>`, nested `<svg>`, transforms, fills and strokes with opacities, dashes, linear and radial gradients, clip paths and simple `<style>` rules; text, images, masks, filters, patterns and markers are skipped with a console note. New in `gesso-core`: `parseSvg`, `drawSvg`, `svgPaint`, `DefaultSvgResolver`, `isSvgSource`, and `imageSource`'s `vectors` argument; in `gesso-framework`, `MediaService.vectors`, `setSvgResolver` and the `media.vectors` option. `Image` is now built on a paint node rather than a box.
- 803a189: Touch, apart from the screen's size. What the person points with is now in the environment (`UiEnvironmentKeys.pointer`, `fine` or `coarse`): the runtime reads it from the device (CSS's `pointer` feature), keeps it on `ShellService.pointer`, and provides it at the root, and a `pointer` prop says it for a subtree, as a design tool's phone frame does. A theme provided under a coarse pointer is turned for it (`withPointer`): its `touch` values (larger type, more room, token groups of its own) are laid over it, and a token group it does not carry resolves to the group's own `coarse` values (`defineThemeExtension({ coarse })`). The controls use that: on touch a medium `Button` and a `TextInput` are at least 44 high (`TOUCH_TARGET`), a small button 36 and a large one 52. With a mouse nothing moves.

### Patch Changes

- 4a13fb4: `ContractReader.readComponents(file)` describes every component a module exports, as the channel reader already describes channels: what each one is for, from its JSDoc, and each input as JSON Schema with its TypeScript type, its description, its `@default`, and whether it is required. A callback, a child and a value only code can make are named for what they are rather than rejected. A type several inputs share, such as `UiLength`, is described once under `$defs`, and an input inherited from a shared props type says which one. Point it at a library's index and it reads the whole library: all 55 of `gesso-components` in under half a second. It is the catalog an AI agent designing with the library reads, so that it reaches for `Badge` instead of drawing one from boxes.

  Every component in `gesso-components` now opens with a one-line JSDoc summary, so hovering one in an editor says what it is. Twelve had their description only in the design note at the top of the file, which attached to whatever was declared under it.

- 0ded944: A `Menu` made already open (a right-click's, declared as it opens) opened before its placeholder was in the tree, and drew in the root's palette rather than the one it was declared in: light over a dark editor. It is shown again in its own theme as soon as its placeholder arrives, as `Dialog` already was.
- bef0d1f: `Select` says the chosen option's label when its value is `''` and an option holds it ("No folder"), instead of the placeholder, which is for an empty value no option holds.
- b597ec1: `Select` draws its placeholder in the theme's muted text colour, as `TextInput` does, so what it says to choose reads apart from a value that was chosen.
- aa2db11: A `TextArea`, or a multiline `TextInput`, with no `onSubmit` leaves Command-Enter and Control-Enter to what holds it again. Since `onSubmit` was called from one, the field took those keys whether or not it had an `onSubmit`, so a form that submits from its own key handler, as a commit message's box does, never heard them.
- 639be4a: Palettes gain `tooltipBackground` and `tooltipForeground`, and a tooltip is drawn in them. It used to be the control colours swapped round, which is dark on a light page but turned near-white on a dark one; both stock palettes now keep it dark, the dark one a step lighter than its panels. A custom `UiColors` needs the two names.
- Updated dependencies [fe71a86]
- Updated dependencies [2034818]
- Updated dependencies [0e73baa]
- Updated dependencies [c053bc3]
- Updated dependencies [cf57c23]
- Updated dependencies [407cefe]
- Updated dependencies [85d58ae]
- Updated dependencies [ae6af9a]
- Updated dependencies [6a7c397]
- Updated dependencies [17711c4]
- Updated dependencies [4e0b6b7]
- Updated dependencies [2c55872]
- Updated dependencies [6a7c397]
- Updated dependencies [3ababdf]
- Updated dependencies [0307034]
- Updated dependencies [b85d643]
- Updated dependencies [4956e76]
- Updated dependencies [bf6cf01]
- Updated dependencies [cdca567]
- Updated dependencies [6a7d6d4]
- Updated dependencies [29e3863]
- Updated dependencies [cf99e93]
- Updated dependencies [5b66cbf]
- Updated dependencies [c35209d]
- Updated dependencies [9c411b1]
- Updated dependencies [639be4a]
- Updated dependencies [9c8c730]
- Updated dependencies [803a189]
- Updated dependencies [688eaa2]
  - gesso-framework@0.7.0
  - gesso-core@0.7.0

## 0.6.30

### Patch Changes

- Updated dependencies [82104d1]
  - gesso-core@0.6.30
  - gesso-framework@0.6.30

## 0.6.29

### Patch Changes

- 8d6e02c: `RichTextEditor` is new: a markdown editor drawn as formatted text. It grew in the issue tracker built on Gesso, where it writes issue descriptions and comments, and moves here now that it has been proven there.

  The document is a list of blocks (paragraphs, headings, bulleted, numbered and task lists, quotes, code and dividers), and what it stores is markdown. A document nobody edited is written back byte for byte, whatever it holds, including tables and HTML the editor does not model, which it keeps and saves as written; an edited block is written in a consistent house style. Markdown typed at the start of a line becomes its block (`# `, `- `, `1. `, `[ ] `, `> `, three backticks, `---`), Mod+B, I, E, K and Shift+X format the selection, Tab and Shift+Tab nest list items, and Escape then Tab leaves the editor. Typing `/` on an empty line opens a menu of block kinds; `slashCommands` changes its list. A selection can run across blocks, undo covers the whole document, copying puts markdown and HTML on the clipboard, and pasting HTML from a page or a document converts it to markdown, with the converter loaded on the first paste that needs it. Mod+Shift+M shows the markdown itself for editing. Long documents stay fast: a 5,000-line document re-measures a handful of nodes per keystroke.

  What can be completed as it's typed is the application's to say, through `completions`. A source names what opens its list (a character such as `@` at the start of a word, or one of a set of prefixes followed by a separator, such as `WEB-`), where its suggestions come from (options the editor filters as typed, or a search that answers when it's ready, as an Observable or a Promise) and what a pick writes, which is then drawn as a chip. `mentionCompletions(people)` and `referenceCompletions({ prefixes, search })` are the two the tracker uses, ready-made. `richTextShortcuts` lists the keys the editor handles itself, for an application's shortcut sheet.

  `value` is followed: a different value from outside replaces the document, and the one `onChange` last reported coming back changes nothing. `defaultValue` starts a document nothing outside follows. `fit` grows the editor with its content for a comment box, and `placeholder`, `onSubmit` (Mod+Enter) and `onBlur` are there for the same use.

  `RichTextView` draws markdown read-only with the same parser and styles, and draws the tokens of the completion sources it is given as chips.

- Updated dependencies [0e62c11]
  - gesso-framework@0.6.29
  - gesso-core@0.6.29

## 0.6.28

### Patch Changes

- 6c4a7cc: Escape in a text field reaches the field when a tooltip is open over it. Since 0.6.27 an open tooltip took Escape for itself, so in a field whose focus opened its tooltip, cancelling an edit took two presses and the first only closed the tooltip. The tooltip still closes on that Escape; the field now hears it as well.
- gesso-core@0.6.28
  - gesso-framework@0.6.28

## 0.6.27

### Patch Changes

- bdc4780: `Button` can be the trigger of a popup. It takes `expanded`, announced as expanded or collapsed as it changes, and `controls`, the node it opens, such as a `Popover`'s panel from `panelRef`. A button given neither says neither, so an ordinary button is not announced as collapsed. A popover's trigger used to have to be a raw `<button>` element to say what it opened; the Popover page and its example now use `Button`.
- bdc4780: `ColorPicker` can pick an opacity. With the new `alpha` prop, a strip under the hue bar fades the colour into a checkerboard, and dragging or pressing it sets how opaque the colour is. It is a slider named "opacity" that reads its value as a percentage, and it takes the arrows like the square and the hue bar: 1% a press, 10% with Shift. The swatch beside the field shows the colour over the same checkerboard, the field takes `#rrggbbaa` and the `#rgba` shorthand as well as the six- and three-digit forms, and `onChange` always reports `#rrggbbaa`. A value without alpha is read as fully opaque. Without `alpha` the picker is exactly as it was: no strip, `#rrggbb` in and out, and an eight-digit value is still not a colour to it.
- bdc4780: Every component's text now takes its size from a role of the theme's typography (`textStyle`) instead of a raw `fontSize`, so a theme that changes its type scale restyles the whole library. Field labels, helper and error text, tooltips, menu bar commands, compact menu and select rows and table headers use `bodySmall` (headers as `label` at weight 600); cell values, tree and navigation rows, toast messages and dialog and drawer descriptions use `body`; a card's heading is `bodyLarge` at weight 600; dialog and drawer titles use `title`.

  There is a small visible change with the stock scale: text that was 13px is now 14px `body`, dialog and drawer titles are 20px rather than 18px, and every moved text takes its role's line height (16, 20, 24 or 28) rather than 1.2 times its size, so some rows and headings are a few pixels taller. Glyphs that are really icons (a tick, a sort arrow, a stepper's − and +, a close cross, a navigation rail's monogram) and an avatar's initials keep sizes of their own.

- 08f3995: `DataGrid` is new: an editable spreadsheet grid of any size, built on `LazySheet`, so a grid of a hundred thousand rows by fifty columns mounts only the cells in view. You give it the columns (a key, a header and a pixel width each, optionally `editable`, `align` and a display `format`), a `rowCount` and a `getValue(row, column)`; it never holds the data, asks only for what is on screen, and reports a committed edit through `onCellChange(row, column, value)`, reading the cells in view again straight after. A `revision` prop re-reads them when the data changes for any other reason.

  The header stays while the rows scroll, and `frozenColumns` keeps columns at the start in view while the rest scroll sideways, on the right under a right-to-left reading. One active cell, controlled through `activeCell` and `onActiveCellChange` or left to the grid with `defaultActiveCell`, is walked with the arrows (mirrored right to left), Home and End, Ctrl or Cmd with Home and End, Page Up and Page Down, and Tab across a row; Tab off the end of a row leaves the grid rather than trapping the keyboard. Enter or F2 edits a cell, typing a character replaces it, Enter commits and moves down, Tab commits and moves across, Escape puts the old value back, and Delete clears it. Cells in columns that are not `editable`, or in a `readOnly` grid, refuse all of these. A click makes a cell active and a double click edits it.

  The grid is announced as a `grid` whose active cell is its `activeDescendant` and is `selected`, with `columnheader` header cells, `gridcell` cells marked `readonly` where they cannot be edited, and rows that give their place in the whole data with `posInSet` and `setSize`.

- ff9dd85: `DataGrid` selects ranges, copies and pastes, and jumps faster.

  A range of cells grows from the active cell with Shift and the arrows, Home, End, Page Up and Page Down (with Ctrl or Cmd for the corners), with a drag across cells, or with a Shift+click; Ctrl+A or Cmd+A selects every cell and Escape collapses the range back onto the active cell. The range is drawn with the theme's selection fill and a border round it, and every cell in it is announced as `selected`. It can be left to the grid, started with `defaultSelection`, or owned by the application through `selection` and `onSelectionChange`, with a `DataGridRange` of two corner cells. Whatever moves the active cell collapses the range onto it, and typing or Enter still edits the active cell.

  Ctrl+C or Cmd+C copies the range as tab-separated text, a line per row, through `ShellService.copyText`, taking the stored values rather than the formatted ones and quoting any value with a tab, a line break or a quote in it. A paste writes a block from the active cell across and down through `onCellChange`, stops at the grid's edges, keeps every read-only cell's value, and selects what landed. Ctrl+X copies and then clears the range's editable cells, and Delete and Backspace now clear every editable cell in the range rather than the active cell alone.

  After a commit, a clear or a paste the grid now reads back only the cell that changed, where it used to read every cell in view. An application whose other cells follow from an edited one (a total) should move `revision` on in `onCellChange`, as the docs example now does.

  Keys typed between the one that opens the editor and the editor taking the keyboard are kept, in order: typing a word quickly over a cell no longer loses its second letter, and an Enter typed in the same moment commits it.

  The grid recycles its rows, so a jump that replaces every row in view (a scrollbar drag down a long sheet, Ctrl+End, an active cell sent far away) reuses the cell nodes instead of building new ones: about 11 ms a frame for a 1200 by 800 grid in the test runtime, down from about 30.

- ff9dd85: `DataGrid` resizes columns, freezes rows, shows row headers, works out formulas, and tells a screen reader where each cell sits in the whole data.

  Columns can be resized by dragging the edge at the end of a header, down to a column's new `minWidth` (40 pixels by default), by double-clicking that edge to fit the column to its widest value in view, or with Alt+Shift and Left or Right on the active cell's column. Under right to left the end edge is the left one, so a drag or Alt+Shift+Left the other way widens it. `onColumnResize(key, width)` reports every new width, and `columnWidths`, a record of widths by key, makes the widths the application's to own. A column with `resizable: false` keeps its width.

  `frozenRows` keeps rows at the top below the header while the rest scroll under them, with a heavier line under the last one. `rowHeader` adds a column of row headers at the start that stays while the rest scroll sideways: `true` numbers the rows, or a function names them, in a column `rowHeaderWidth` wide. A click on a row header selects that row, a Shift+click a run of rows, and a click on the corner above them selects everything. Home and Ctrl+Home now also scroll the columns, and with Ctrl the rows, back to their start, so going home past a frozen pane no longer leaves the sheet scrolled.

  With `formulas`, a value that starts with `=` is worked out as a formula with A1 references by column position and row number, and the cell shows its result through the column's `format` while the editor shows the formula. Every formula in view is worked out again after a commit, clear, cut or paste, and on a new `revision`. Errors are shown by their code in the danger colour, a copy takes a formula's result rather than its text, and each column header shows its letter.

  The grid now says how many rows and columns it has (`rowCount` and `columnCount`, the header row and row headers counted), each row its `rowIndex` and each cell its `columnIndex`, which the mirror writes as `aria-rowcount`, `aria-colcount`, `aria-rowindex` and `aria-colindex`. Rows no longer carry `posInSet` and `setSize`, which belong to the items of a list or tree, not to the rows of a grid.

- bdc4780: `DataTable` takes `revealSelected`, as `LazyList` does. With it, a row the application chooses by writing `selectedRow` (a record opened from a search, a link to one line of a long log) is scrolled into view clear of the sticky header, including a row far from the window that has never been mounted. A row chosen before the table has been laid out is revealed once it has a height. The table follows the row rather than its position, so a sort that carries the chosen row elsewhere does not scroll after it. Without the prop a written row is drawn as chosen and nothing more, as before, and rows reached from the keyboard scroll into view either way.
- ed7b54a: `DatePicker` fixes, all found in the component workbench. Days that `min` or `max` leave out are now disabled while the calendar is open. Before, they were worked out once for each month shown, so moving a bound (a due date's `min` following its start, say) left the wrong days dimmed and announced. The cursor's ring on the chosen day now uses the focus ring colour. It used to be the accent on an accent fill, so it disappeared. In a narrow row the trigger gives way: a long placeholder is cut short with an ellipsis before the chevron instead of running past the border. A value that isn't a real date shows the placeholder muted, the same as an empty one.

  `ColorPicker` now shows a colour typed into its field in the swatch beside the field. Before, the square and `onChange` followed it but the swatch kept the old colour. `width` is now documented as read once, when the picker is built.

  `ColorPalette` rings and opens on the swatch a value names however it is written, so `#F00` finds red the way `#FF0000` already did.

- 08f3995: `Drawer` is new: a panel that slides in from an edge of the window. `side` is `start`, `end`, `top` or `bottom`, with `start` and `end` following the reading direction, so a `start` drawer comes in from the right in right-to-left text and its content is laid out right to left too. `size` is its width (or height for `top` and `bottom`) and is clamped to the window, so a drawer never runs off the far side of a phone.

  It is modal by default: the page is dimmed and kept from presses, a press on the dimmed page closes it, Tab cycles inside it, and closing gives the keyboard back to whatever opened it. It releases only its own focus trap, so it can be opened from inside a `Dialog` and closed under an open `Menu` without taking the keyboard from either. `modal={false}` is a panel beside the page instead: nothing dimmed, nothing trapped, and the page stays usable. Escape closes either while focus is inside it.

  `open` and `onOpenChange` make it controlled, `defaultOpen` lets it own its state, and `onClose` is there under the name `Dialog` uses. It slides in and back out through `AnimationService`, takes no presses or keys while it is leaving, and simply appears and disappears under reduced motion. It is a `dialog` named by its `title` (or `label`), with the `modal` state when modal.

- ff9dd85: A spreadsheet formula engine for the grid, in `formula.ts`, with no dependencies. A cell's raw string that starts with `=` is a formula; anything else is a number when the whole of it reads as one, blank when it is empty, and text otherwise. Formulas take A1 references (`B3`, `$B$3`, `AA10`) and ranges (`A1:C3`), the operators `+ - * / ^ &` and `= <> < <= > >=`, and the functions SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, IF, AND, OR, NOT, ROUND, ABS, CONCAT, LEN, UPPER and LOWER, in any case. Precedence follows the sheets people already use: `-2^2` is 4 and `2^3^2` is 64.

  `createFormulaEvaluator(resolve)` never holds the data. It asks `resolve(row, column)` for the raw string of only the cells a formula reads, and an `undefined` answer, past the end of the data, becomes `#REF!`. `evaluate(row, column)` gives a cell's value and `display(row, column)` its text; values are kept until `invalidate()`, which a grid calls after an edit or when its data changes, so scrolling recomputes nothing. A running total fifty thousand rows long evaluates without overflowing the stack.

  Errors are values, as in a sheet, and flow through whatever reads them: `#DIV/0!`, `#REF!`, `#NAME?` for an unknown function, `#VALUE!` for the wrong type or number of arguments, `#NUM!` for a result that is not a finite number, `#CYCLE!` for every cell on a circular reference, and `#ERROR!` for a formula that does not parse. They are objects, so text that happens to read `#REF!` is never taken for one. `formatFormulaNumber` shows a number to the fifteen digits a double really carries, so `0.1 + 0.2` reads `0.3`, and `columnLetters`, `columnIndex`, `cellName` and `parseCellName` convert between positions and A1 names.

- cbac578: A `DataTable`, or any `LazyGrid`, whose columns are wider than it is scrolls sideways to reach them. The grid that holds the header and the rows was exactly as wide as the list, however far its tracks ran past it, and a scroll container measures its content by its children's boxes, so the columns past the edge were cut off with nothing to scroll to. The grid is now at least as wide as its fixed tracks, the floors of its `minmax` tracks and the gaps between them, so a sideways wheel or swipe moves the header and the rows together until the last column is in view. A table of `fr`, `auto` or `percent` columns still fits its box. Under right-to-left the overflowing columns are still out of reach, because scroll containers do not yet scroll toward their start side.
- fd3adc4: Media and status components follow the values they are given instead of freezing the first one.

  - `VideoPlayer` shows captions that arrive after it mounted. A track is usually fetched once the player is already on screen, and an empty list at mount used to mean no captions ever. `Captions` also follows a track that changes while a paused clip's position stands still.
  - `VideoPlayer` now passes `onState`, `poster`, `placeholderColor`, `volume`, `muted` and `rate` through to its `Video`, so an application can say why a clip will not play.
  - `ProgressBar` switches between sweeping and filling as its `value` comes and goes, rather than deciding once at build. A bar that started without a value kept sweeping after one arrived, and a bar whose value went away reported a NaN. It also follows a change to `min` or `max` alone.
  - `ProgressBar` and `Meter` fill from the right under a right-to-left reading.
  - `Spinner` follows a `size` or `color` that changes.
  - A `Video` whose controls have `hideAfterMs: 0` puts the bar away when the pointer leaves, as documented, instead of keeping it up for good.
  - The fullscreen copy of a `Video` starts at the inline clip's volume and mute, keeps its `clock` and `poster`, and a level changed in fullscreen is still there after leaving it.
  - `Image` has an `onState` prop, like `Video`'s, and `Avatar` uses it: a picture that fails to load falls back to the initials (or the glyph) instead of leaving an empty disc. A new `src` is tried again.
  - `Alert` draws no blank title line while a bound `title` is empty, and the line appears when the title does. The same holds for `message`.
  - `Chip` draws a `count` or `icon` that arrives after the chip was built; the accessible name already included the count, so a screen reader and the screen now agree.
  - `Skeleton`'s and `SkeletonText`'s `shimmer` are documented as read once.

- bdc4780: A `MenuBar` can be reached from anywhere in the application, not only by tabbing to it. F10 moves focus to the bar, on the title it was last left on, and F10 again, Escape on the closed bar or choosing a command puts focus back on the control that had it. Alt pressed and released with no other key between does the same, and Alt with a menu's mnemonic opens that menu from wherever focus is, as in a Windows application. The keys are heard after the focused control has had them, so a control that binds F10 or an Alt chord keeps it, and Shift+F10 is left to context menus. Two new props turn them off for an application with its own use for them: `f10Key` (default true) and `altKey` (default true, except on macOS, where Option types characters and no such convention exists).

  `menuBarStep` keeps the bar's focused title when Escape or Tab gives the keyboard back, and treats F10 as leaving the bar in one press, open or closed. Escape and Tab used to reset the bar to its first menu.

- 08f3995: `NavigationRail` is new: the column of destinations an application keeps down its side, with one of them active. Rows take an optional icon and a badge, groups of rows open and close, and `collapsed` narrows the rail to a column of icons whose labels show as tooltips and stay the rows' accessible names. It is controlled by default, so the router can own where the application is: compute `value` from `router.isActive` and call `router.go` from `onChange`, and Back, Forward and links elsewhere move the rail with no code of their own. It is one tab stop; the arrows move focus between rows without navigating, Enter or Space activates, Right and Left open, close and walk groups (mirrored when the rail reads right to left), Home and End reach the ends, a letter jumps to the next row starting with it, and disabled rows are skipped. A screen reader finds a `navigation` landmark holding a `tree`, with the active row marked `current` and each group `expanded` or `collapsed`. A rail taller than its box scrolls, and the active row is kept in view.
- ff9dd85: `NavigationRail` can open a destination somewhere new. A Cmd-click (Ctrl-click off a Mac), a middle click, or Cmd-Enter or Ctrl-Enter on a focused row is reported to the new `onOpenElsewhere(key)` instead of `onChange`, and the active value does not move. A destination can also carry `to`, a router url or a `RouteTarget` as `Link` takes one: a plain press then navigates there after `onChange`, and a modified one asks the shell to open it somewhere new (`ShellService.openRoute`). It is opt-in: a rail with neither answers a modified press as a plain one, as before.

  A `NavigationGroup` can be `disabled`: its heading and every row under it are announced as unavailable, drawn in the disabled ink, skipped by the arrows and type-ahead, and inert to the pointer, and the group no longer opens or closes from the rail.

  An icon can be drawn as lines. `icon` now takes a `NavigationIcon`: a path string, filled exactly as before, or `{ path, style: 'stroke', strokeWidth }` for an outline icon set, where `path` may be several paths laid over each other and `fillRule` is passed through for a filled one.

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

- fb803f1: A `Dialog` closed by its owner while a menu or another dialog is open over it no longer takes the keyboard from that one. It used to release whichever focus trap was innermost, so a dialog closed by a timer or a finished save under an open `Menu` ended the menu's trap instead of its own, and focus left the window still on top. It now releases only its own, as `Menu` already did.

  `Tooltip` and the `tooltip()` modifier close on Escape, wherever focus is and whether the pointer or the keyboard opened them, and stay closed until the pointer or focus arrives again (WCAG 1.4.13). With no tooltip open, Escape goes on to the page as before.

  A `Toast` waits while the pointer is on it or focus is in it, and starts its time again from the whole `duration` when they leave. Tabbing to Undo as the four seconds ran out used to close the toast under the focus, and focus went with it. Writing `open` true again while a toast is up is not a change and does not restart the timer, which is now said in its docs, as is that `bottom-start` is the left corner in right-to-left text too.

  `MenuBar` marks the title the arrows are on with the focus ring's colour while the bar has keyboard focus, so Left and Right visibly move along a closed bar. A command chosen with the pointer is followed by `onDismiss`, as one chosen with the keys always was and as the docs say.

  A `Menu` whose items are all disabled opens with no row highlighted, rather than the first painted as if Enter would choose it.

- 08f3995: A new `Popover`: a panel anchored to the control that opened it, for a filter panel, a short form beside the thing it edits, or a note too long for a tooltip. It is a non-modal dialog. Opening it moves focus in, to an `initialFocus` node or the panel itself; Escape closes it and puts focus back on the trigger; Tab walks the panel and, past either end, leaves it beside the trigger and closes it. There is no backdrop and no focus trap, so a press anywhere outside closes it and still lands on whatever was pressed, while a press in a `Select` or a second popover opened from inside it counts as inside.

  It is controlled with `open` and `onOpenChange`, where every close is a request the application may refuse, or self-managing with `defaultOpen`. It hears its anchor's presses itself, from the pointer, the keyboard or an assistive technology, so the trigger needs no `onClick` for it. `side` is `bottom`, `top`, `start` or `end` with an `align`, flipping and shifting to stay on screen, and `start` and `end` mirror under right-to-left. The panel announces itself as a `dialog` named by `label`, and `panelRef` hands over its node for the trigger's `controls`.

- ff9dd85: `Popover` now leaves Tab to a control inside it that takes the key for itself. The panel walks its own controls on Tab, and it used to do that even when the focused control had already cancelled the key, so a field of your own that indents on Tab lost focus instead. It now acts only on a Tab nothing inside it used. A `TextArea` is not such a control: Tab leaves a `TextArea` everywhere in the library, and inside a popover it still moves on to the panel's next control.

  A popover also closes when focus leaves it by a route other than Tab or a press: focus moved by code, by a shortcut that focuses another control, or by an assistive technology. Before, it stayed open with focus outside it. As with every other way of closing, this is a request through `onOpenChange(false)` that a controlled owner can refuse, and focus stays where it went. Focus on the anchor, or in an overlay opened from inside the panel (a `Select`'s list, a nested popover), does not count as leaving, by the same rule a press outside is judged by. A press outside that also moves focus asks to close once, not twice.

- 08f3995: `RangeSlider` chooses a span from a range: a low and a high value, each with a thumb of its own. Each thumb is its own tab stop and its own `slider` to an assistive technology, named from the label ("Minimum price", "Maximum price") or by `thumbLabels`, and announces a minimum and maximum that stop at the other thumb. The keys are `Slider`'s, per thumb, mirrored right to left in the same way. A press on the track moves the nearer thumb and drags it; two thumbs sitting together are told apart by the direction of the drag. The thumbs never cross, and `minDistance` keeps a gap between them. It is controlled with `value` and `onChange`, or self-managing with `defaultValue`, and reports every pair already in order.
- bdc4780: Scrolling a `DataTable`, `LazyList` or `Tree` to a row that was never mounted lands the row in view even when the rows are taller or shorter than the estimate. The jump goes by the estimate for every row on the way, and when that was short of the real height the row it was for ended up below the bottom edge, and stayed there: nothing ran another frame to measure it. A `UiVirtualWindow` can now hold an item in view (`holdInView`) until it has been measured, the runtime runs the frame that measures it, and the window folds the correction into the scroll adjustment it already returns.
- bdc4780: Arrow keys move toward the arrow pressed in a right-to-left `MenuBar`, `DatePicker` and collapsed `NavigationRail`. A bar's titles and a calendar's week run from the right under `textDirection: 'rtl'`, but Left still meant the previous title or the day before, so the ring moved away from the arrow; Left is now the next title and the day after there. A collapsed `NavigationRail` opens its labels on its end side, toward what it serves, rather than always on the right.
- b6af70e: A `Select` with more options than the window has room for fits on screen. Its open list had no height to keep to, so fifty countries ran past the top and bottom of the window and End highlighted an option nobody could see. The list is now cut to the room the window has and scrolls, the way a `Menu` does, and keeps the highlighted option in view as the arrows, Home, End or a letter move it, opening scrolled to the chosen one. The chosen option is also ticked, in the column `Combobox` and `Menu` keep for theirs, so it still shows once the highlight has moved off it.

  A `Combobox` option whose label is longer than its list is cut short with an ellipsis inside the list, rather than running past its edge and pushing its tick out after it.

- bdc4780: `Select` type-ahead is a search now, as in WAI-ARIA's listbox. Characters typed within half a second of each other are one search, so `b` then `l` reaches Blueberry past Banana, and a space in the middle of one is part of it, so "new z" reaches New Zealand. Typing the same letter again walks the options starting with it, from the current one and wrapping. It used to be one character matched from the top every time, so the second of two options sharing a first letter could only be reached with the arrows. Disabled options are still skipped. Closed, a search still changes the value without opening the list; open, it moves the highlight and Enter takes it.
- ff9dd85: `Slider` and `RangeSlider` now share one implementation of their track: how a press turns into a value, how a value is snapped and held in range, which way the track reads right to left, and where a thumb sits on it. Nothing a user sees or an application calls changes, but a fix to either control's track now reaches both, where before each carried its own copy.
- 264aa3a: A `Slider` with `thumb` set draws its thumb centred on the end of the fill at the top of the range, as it already did everywhere else. At the maximum the thumb overhangs the track by half its width, and the row holding it shrank the spacer before it to make room, so the thumb sat about six pixels short of the end of the fill it marks.
- c97fa3d: A `Divider` is visible wherever it is put. A horizontal rule in a column that aligns its children to the start used to be zero wide and as tall as the column's spare height, and an upright rule in a row that centres its children, a `Toolbar`'s included, had no height at all. A rule now stretches across its parent and grows along it while staying one pixel thick, and a caller's own layout props win over those defaults.

  Tabs and breadcrumbs no longer run off the side of whatever holds them. A `Tabs` strip with more tabs than room wraps onto further lines, so the selected tab is always on screen, and a long `Breadcrumb` trail wraps between crumbs, never leaving a separator at the start of a line. A `Tabs` panel whose tab was removed from `tabs` stops being named after it; the value itself is left for its owner to move, as `Pagination` leaves a page it did not choose.

  `FindBar`'s field follows the find session, so closing a search and opening it again shows an empty field over "No results" instead of the old words. A bar that unmounts now clears the service's field only when that field is its own, so it no longer takes the caret away from another bar.

  `Card` follows its `padding` as it changes, instead of keeping the first value. `Link`'s documentation now says what disabled does: Tab skips a disabled link, as it does every disabled control.

- 9115330: `Tree` treats a disabled row as one the keyboard cannot stop on. The arrows, Home, End and the new Page Up and Page Down step over it, as they do over a disabled option in `Select` or `Menu`; a click does not choose it or open it; and Enter, Space or the menu key never activates one, even when the application's own `selectedKey` names it. Right on an open folder with nothing in it now keeps the choice where it is, where it used to move on to the row after the folder, and a tree nested tens of thousands of levels deep opens instead of overflowing the stack.

  `LazyList` no longer reports row 0 as chosen when Home is pressed in an empty list. `PlainView` names its region "View" when it is given no `label`; it was taking a name from whatever it drew first. A `PlainView` checkbox or select that changes into another kind of node no longer leaves a subscription behind for the life of the view.

- Updated dependencies [ff9dd85]
- Updated dependencies [bdc4780]
- Updated dependencies [baf8dec]
- Updated dependencies [cbac578]
- Updated dependencies [66690b6]
- Updated dependencies [bdc4780]
- Updated dependencies [bdc4780]
- Updated dependencies [ff9dd85]
- Updated dependencies [69e5d47]
- Updated dependencies [bdc4780]
- Updated dependencies [3daa932]
  - gesso-core@0.6.27
  - gesso-framework@0.6.27

## 0.6.26

### Patch Changes

- Updated dependencies [0dbea31]
  - gesso-core@0.6.26
  - gesso-framework@0.6.26

## 0.6.25

### Patch Changes

- 9a576f1: `Tree` takes a `decoration`: for each row, an Observable of its label's colour, a short badge drawn at the row's end in the same colour, and a description said after the label to a screen reader. A file tree can now colour a changed file's name and put `M` or a count of errors after it, as VS Code's explorer does. The chosen row still draws in the selection colour.
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-core@0.6.25
  - gesso-framework@0.6.25

## 0.6.24

### Patch Changes

- Updated dependencies [d9c0e6d]
  - gesso-framework@0.6.24
  - gesso-core@0.6.24

## 0.6.23

### Patch Changes

- fd6cc5c: Moving the selection or the pointer in a lazy list, data table, tree or combobox now updates the two rows it moved between, not every row on screen.
- c88eb25: A number input typed past its bound shows the bound, whether the app or the input owns the value. A controlled input used to keep showing what was typed ("39" for a maximum of 3).
- 87003bd: Video controls stop following a transport when it is replaced and when they unmount. They used to keep listening, piling up listeners and restarting the seek bar's readout for a clip nobody was showing.
- Updated dependencies [9ce5d36]
- Updated dependencies [3b6ecc0]
- Updated dependencies [ae5a84e]
- Updated dependencies [504fe2c]
- Updated dependencies [62e3bd4]
- Updated dependencies [4b92a02]
- Updated dependencies [2aecc54]
- Updated dependencies [72f7b90]
  - gesso-framework@0.6.23
  - gesso-core@0.6.23

## 0.6.22

### Patch Changes

- Updated dependencies [02f186e]
  - gesso-core@0.6.22
  - gesso-framework@0.6.22

## 0.6.21

### Patch Changes

- 2f1b7d7: `Combobox` shows a value the application changes while it has focus but nobody is typing in it. Focus alone held the old label, so a picker whose value was changed from elsewhere, just after a choice in it, said the old choice until it lost focus. A search under way is still left alone.
- bcb42b3: A combobox's label changed by the application while it has focus is selected whole, as a chosen label is on the way in, rather than left under part of the old one's selection.
- 0796ea7: `LazyList` takes `hover`: its rows light up under the pointer (`controlBackgroundHovered`), as a log's or a file tree's do, while the chosen row keeps the selection's colour.
- 8cf9bd5: `MenuItem` takes `separator`, `shortcut` and `danger`. A separator draws a rule above its item, starting a group (the arrows walk past it, as they do past nothing); a shortcut is said at the row's end, muted, and in the item's accessible name; a danger item's label is in the danger colour, for one that cannot be undone.
- 43be6dd: A menu's highlight follows the pointer: the item it rests on is the one Enter chooses, and an item left for another is no longer lit beside it.
- 4e98848: A menu opens its submenus when its items arrive after it was told to open, as they do when both come from one change with `open` bound first. The submenu was only made if the items had one at the moment the menu opened.
- c99b972: `MenuItem` takes `items`, a submenu: it opens beside its item on a press, the pointer resting on it, Enter or Right, Left or Escape goes back, and a choice in it is the menu's own, closing both. `Menu` takes `compact`, for shorter rows in a long context menu, as `Select`'s.

  `FocusService.releaseTrap` (and `UiFocusManager.popScope`) take the node trapped in, and end only that trap: none, when it ended already. A trap ends by itself when its subtree is removed, and a menu that released its trap after closing ended the trap under it as well, a submenu's menu's, leaving the keyboard nowhere.

- 856bc51: `TextInput` takes `secret`, and `EditableText` a `secret` property, for a password or a passphrase. The field draws a bullet for every character, copy and cut take nothing from it, and while it has focus the shell edits it through a hidden `<input type="password">`, so the browser and the platform treat it as a password: secure input on macOS, no autocorrect, and a screen reader that calls it a secure text field. The value still reaches `onChange`; the shell's element, the semantics record and the accessibility mirror only ever hold the bullets. A secret field is one line.
- 03fee9c: `Tree` takes `onContextMenu`: a right click on a row chooses it and asks for its menu, with where the pointer was; the menu key or Shift+F10 asks for the chosen row's, with no point. A file tree's New File, Copy Path and the rest have somewhere to be.
- Updated dependencies [499d7ae]
- Updated dependencies [42c06c1]
- Updated dependencies [c99b972]
- Updated dependencies [e612a33]
- Updated dependencies [856bc51]
- Updated dependencies [47d9cc1]
- Updated dependencies [211e791]
  - gesso-core@0.6.21
  - gesso-framework@0.6.21

## 0.6.20

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-framework@0.6.20
  - gesso-core@0.6.20

## 0.6.19

### Patch Changes

- Updated dependencies [c047559]
- Updated dependencies
  - gesso-core@0.6.19
  - gesso-framework@0.6.19

## 0.6.18

### Patch Changes

- 927a601: `Tooltip`, `Button`, `Link`, `Alert`, `Card`, `Toolbar` and a tab panel follow their children. A component runs once, but its parent can draw it again in place, as a `LazyList` does with a row whose data changed, and its new children then arrive on the same component; each of these read its children once, at mount, and kept showing the first. A count wrapped in a `Tooltip` in a list's row said 0 over eighteen while the row's own text beside it was right.
- d4579d4: `LazyList` lays each row across the list's whole width, as a row of any column is. Its rows were placed at their content's width, so a row with something at its end (a count, a time, a close button after a name that takes `flex: 1`) had it beside the name instead of at the right edge.
- f6b730d: `Tree` and `LazyList` take `flush`: drawn as part of the surface they sit in, with no border, no background of their own and square corners. A sidebar's file tree is the case, where a framed box inside the panel reads as a form field. The focus ring is kept.
- d794279: `NumberInput` takes `labelHidden`, as `TextInput` and `Select` do: the label still names the field for a screen reader, and is not drawn above it, for a field whose heading already says what it is.
- 2c2872e: A `NumberInput`'s − and + are centred in their buttons, which are as tall as the field and light up under the pointer. The glyph was the button's `text`, drawn from its top corner, so it sat at the top left of a button a few pixels shorter than the field beside it.
- 895f431: `PlainView` draws a screen described as plain data, for code that cannot run in the render worker: a plugin in a worker of its own, a server, another process. It sends a tree of `PlainNode`s (columns and rows, scrolling, text, headings, buttons, text fields, checkboxes, selects, lists and dividers), which cross a thread as any channel's data does, and hears back what the person did as `PlainAction`s. Sending the tree again changes it: nodes are matched by `key`, and one that stays keeps its controls, focus and scroll, with only its changed fields written. What arrives is checked by `plainNodeOf` (also exported) and held to limits on nodes, depth and string length; anything the view cannot draw is left out and reported through `onProblem` rather than thrown.
- cff73b4: `SplitPane` takes `divider: 'line'`: a one-pixel rule in the middle of the same six-pixel grab area, for panes that meet edge to edge, as an editor's sidebar and panel do. The framed bar, still the default, read there as two lines with a gap between.
- 2e0fcb6: `Tree` has branches whose children come later. A `TreeNode` with `branch: true` is a branch with no children yet (an empty folder, or one read when it opens): it has an arrow, says whether it is open, and opens empty until `nodes` brings its children. A double click on a row calls `onActivate`, as Enter does, which is a file explorer's open-for-good.
- `Tree` takes `revealKey`: the row with that key is scrolled into view as soon as it is one of the rows, waiting for its folders to open and their children to arrive. A fresh object asks again, so a row scrolled away is brought back. Writing `selectedKey` from outside still does not scroll, so a file tree whose selection follows an editor does not jump unless it is asked to; a "select opened file" button, or a reveal on every tab change, is a `revealKey`.
- Updated dependencies [3ca92f7]
- Updated dependencies [7da31d2]
- Updated dependencies [32f00f4]
- Updated dependencies [cd5b2c2]
- Updated dependencies [70d3f9e]
- Updated dependencies [4a73051]
- Updated dependencies [95a6503]
- Updated dependencies [1b6e6a7]
- Updated dependencies [de60c5e]
- Updated dependencies [72a8dc3]
- Updated dependencies [c7dd7d2]
  - gesso-core@0.6.18
  - gesso-framework@0.6.18

## 0.6.17

### Patch Changes

- 762a2b8: `Menu` and `MenuBar` panels scroll when they are longer than the room they are given. A menu bar's thirty-item Format menu in a short window used to run off the bottom, with nothing past the edge reachable; it now stops at the window's edge and its rows scroll inside the frame with the wheel, while the arrow keys, Home and End keep the highlighted row in view. Hovering a row does not scroll the list.
- Updated dependencies [fcf0d04]
  - gesso-core@0.6.17
  - gesso-framework@0.6.17

## 0.6.16

### Patch Changes

- Updated dependencies [d67e80b]
- Updated dependencies [dd5c789]
- Updated dependencies [b681046]
- Updated dependencies [1f60081]
- Updated dependencies [8149ae2]
- Updated dependencies [4eed2fd]
- Updated dependencies [548a3b0]
  - gesso-framework@0.6.16
  - gesso-core@0.6.16

## 0.6.15

### Patch Changes

- Updated dependencies [dd812b3]
- Updated dependencies [9872957]
  - gesso-framework@0.6.15
  - gesso-core@0.6.15

## 0.6.14

### Patch Changes

- gesso-core@0.6.14
  - gesso-framework@0.6.14

## 0.6.13

### Patch Changes

- Updated dependencies [0020afa]
  - gesso-framework@0.6.13
  - gesso-core@0.6.13

## 0.6.12

### Patch Changes

- gesso-core@0.6.12
  - gesso-framework@0.6.12

## 0.6.11

### Patch Changes

- Updated dependencies
- Updated dependencies
  - gesso-core@0.6.11
  - gesso-framework@0.6.11

## 0.6.10

### Patch Changes

- `TextInput` and `TextArea` take `labelHidden`, as `Select` does: the label still names the field for a screen reader but is not drawn above it, for a search field whose placeholder already says what it is.
- gesso-core@0.6.10
  - gesso-framework@0.6.10

## 0.6.9

### Patch Changes

- Updated dependencies [7af6f56]
  - gesso-framework@0.6.9
  - gesso-core@0.6.9

## 0.6.8

### Patch Changes

- Updated dependencies [a7bb34e]
  - gesso-framework@0.6.8
  - gesso-core@0.6.8

## 0.6.7

### Patch Changes

- Updated dependencies [6493881]
- Updated dependencies [4f622ec]
  - gesso-framework@0.6.7
  - gesso-core@0.6.7

## 0.6.6

### Patch Changes

- `Menu` and `Select` close before acting on a choice. A choice that opened a dialog — a context menu's Rename…, a select's "another value…" — ran while the menu or list was still open: its focus trap was released after the dialog had taken its own, which popped the dialog's and left the keyboard nowhere, and `Menu`'s close went unreported, so `onOpenChange(false)` never came, the caller's `open` stayed true, and the next right-click only closed the menu. The menu or list now closes, reports it, and gives focus back first, and the choice is acted on after.
- gesso-core@0.6.6
  - gesso-framework@0.6.6

## 0.6.5

### Patch Changes

- e93e0ee: A `Link` can now name an in-app destination with `to`, and a Cmd-click opens it somewhere new, the way a browser treats an anchor. `to` takes one of the application's own urls (`/epic/BUD-12?story=BUD-13`) or a `RouteTarget` from `to(route, params)`. A plain click, Enter or Space runs `onPress` and then navigates the router in place. A click with Command or Control held (either one, on any platform), a middle click, or Cmd-Enter / Ctrl-Enter runs `onPress` and then asks the shell to open the app at that url somewhere new, leaving the current screen where it is. An `href` link is unchanged: it opens through `openUrl` however it is clicked. When a link has both, `to` wins. `Breadcrumb` items take the same `to`.

  The request is the new `ShellService.openRoute(url)`, and what "somewhere new" means is the shell's decision. `createApp` and `GessoApp` take an `onOpenRoute(url)` for a host with its own idea of a new tab, such as an app inside Jira opening one through Forge's `router.open`. Without one, a browser shell opens a tab at the app's own address for that url: the path on the same origin in `path` mode, the same page with the fragment set in `hash` mode. In `memory` mode there is no address, so the link is followed in place. A handed-in `ShellHistory` can answer the new optional `href(url)` to give the address itself; without it, such a link is also followed in place.

  In `gesso-electrobun`, the view bridge has `openRoute(url)` to pass as `onOpenRoute`, and `createDesktopApp` answers it by opening a new window of the application at that route: `openWindow({ route })`, and an `onOpenRoute(url, window)` option to do something else. A window learns its route from the page it loads: `open` reads `window.route`, `withWindowRoute` puts it in the view url's fragment, and `windowRoute()` reads it back as the window's starting url. An `open` that ignores it keeps working. The Electrobun template does all three.

- Updated dependencies [e93e0ee]
  - gesso-framework@0.6.5
  - gesso-core@0.6.5

## 0.6.4

### Patch Changes

- Updated dependencies [2f6a858]
  - gesso-framework@0.6.4
  - gesso-core@0.6.4

## 0.6.3

### Patch Changes

- Updated dependencies
  - gesso-core@0.6.3
  - gesso-framework@0.6.3

## 0.6.2

### Patch Changes

- gesso-core@0.6.2
  - gesso-framework@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies [45f3ffe]
  - gesso-core@0.6.1
  - gesso-framework@0.6.1

## 0.6.0

### Minor Changes

- bf21b17: A `Dialog` dims the page behind it, as a browser draws `<dialog>::backdrop`. Palettes have a new `scrim` token, a colour with alpha: the light page's ink at 40% in `lightColors`, black at 60% in `darkColors`, and left alone by high contrast. A custom palette written out in full needs one. Overlay entries take `scrim`, on by default for a `modal` entry and off for every other, so a menu or a list of suggestions never dims the page; the scrim takes its theme from the entry's `environment` and fades in at a dialog's pace, or appears at once under reduced motion. `Dialog` takes `scrim={false}` to leave the page undimmed; its backdrop still keeps the page from presses.
- feaf755: `SplitPane` takes `show`: `'both'` (the default), or `'first'` or `'second'` to put one pane on the whole container. The other is hidden, not unmounted, so its scroll, focus, drafts and any dialog it opened are still there when it comes back. An app that swapped a split for a single pane on a narrow window, or when its sidebar was put away, had to build the page again, which closed a dialog open over it.

### Patch Changes

- 684b59a: A `Dialog` that can't be dismissed now keeps the page from presses, as one that can does: every dialog has a backdrop over the whole page, positioned panels with a `zIndex` included, and `dismissible` decides only whether a press or a wheel on it closes the dialog. Before, a dialog with `dismissible={false}` had no backdrop, so a press beside it reached a button in the page under the modal. Overlay entries take a new `modal` option for the same backdrop.
- e4d2483: A `Dialog` taller than the screen now fits inside it, with 16 pixels to spare top and bottom, as a browser's modal `<dialog>` does: the title and description stay in view and the body scrolls what doesn't fit. Content that can shrink, such as a scroll view with a height and `minHeight: 0`, is given the room there is instead, and a focus ring at the body's edge isn't clipped. A tall form in a short window used to run off the top and the bottom.
- c30f60c: A dialog open from the moment it mounts takes the theme it was declared in. It opened before its placeholder was in the tree, inherited no theme, and drew in the light palette over a dark page; an opening asked for before mount now waits for it.
- 820aee8: Everything that measures a node against the canvas now takes the `transform` of every ancestor into account, as painting and hit testing always have. Under a panned and zoomed parent (cards on a map inside a "camera" box) several things used to work from where the node would be drawn at zoom 1 with no pan:

  - A press from the accessibility mirror or an automation tool, and Enter or Space on a focused button, now click the centre the node is drawn at rather than a point that could be off the node entirely.
  - A modifier's `layoutBox()` and the box `onLayout` reports are the drawn box, so a slider, split pane or colour picker on a zoomed card turns a press into the right value, and `onLayout` hears when a pan above the node moves it on screen. Its size is the drawn size, so a fraction of it stays a fraction; `flowBox()` keeps the laid-out size, and the motion pivot, `breakpoint`, `sizeContainer` and `publishInset` now read that, so a zoom neither shifts a pivot nor crosses a breakpoint. The new `measureFlow` modifier is `measure` for the laid-out box; a virtual list's reveal and a `DataTable`'s sticky header use it, so they scroll by the right amount under a zoom.
  - The caret rectangle handed to the shell, which positions the hidden text field and the IME candidate window, follows the caret where it is drawn.
  - A press beside the fields of an editing group, a drag across them, and a text selection dragged past the end of a line find the field or line nearest the pointer on screen.
  - The mirror's box for a focused node that is scrolled out of view, and the layout inspector's highlight and heatmap, are drawn over the node where it is.

  `LayoutEngine.screenBox(node, part?)` takes an optional rectangle in the node's own coordinates and answers where that part of it is drawn. `EditingHost` and `SelectionHost` take an optional `screenBox`; a host without one behaves as before. With no transform above a node, every answer is the same as before.

- 2486523: A `Select` gives way in a row with less room than its value needs, as a text field does: its least width is nothing, and its value is cut short with an ellipsis before the chevron. Its value used to set its minimum width, so in a narrow row (a phone, or a window zoomed to 400%) a select showing a long value ran past the row's edge. A `minWidth` passed in still wins.
- Updated dependencies [bf21b17]
- Updated dependencies [684b59a]
- Updated dependencies [3b20918]
- Updated dependencies [e9f86a2]
- Updated dependencies [b0233fa]
- Updated dependencies [013e064]
- Updated dependencies [a81d551]
- Updated dependencies [820aee8]
- Updated dependencies [cc9e62b]
- Updated dependencies [684d68a]
  - gesso-core@0.6.0
  - gesso-framework@0.6.0

## 0.5.1

### Patch Changes

- 77195a4: Two more semantics properties, for a field that opens a list of suggestions. `controls` is a relation, like `activeDescendant`: the node this one shows or changes, such as the list a combobox's field has open, held on the record as that node's id and written by the mirror as `aria-controls` naming its element. `autocomplete` (`'list' | 'inline' | 'both'`, the new `UiAutocomplete`) says what a field offers as it's typed into, written as `aria-autocomplete`. The editing proxy writes both while a field has focus, so `EditingMirrorTarget.describe` takes the controlled element's DOM id after the active descendant's. `Combobox` uses them: its field controls the list while it's open, and its autocomplete is `list`.
- 3896cea: A `Dialog` wider than the screen now fits inside it, with 16 pixels to spare each side: `width` is the width it takes where there's room, and on a phone it narrows to the screen. A 520 pixel dialog on a 375 pixel phone used to run off both sides, title and all.
- 28a971e: `MenuBar` takes `checkedOf`, for commands that are settings rather than actions. True draws a tick beside the label and false leaves its place empty; a menu with any setting in it keeps the tick column on every row so labels stay aligned. Those rows are `menuitemcheckbox` with the `checked` state, so a screen reader says whether the setting is on. Undefined, or no `checkedOf` at all, keeps a plain `menuitem` as before.
- 6b71716: An overlay can open beside a part of its anchor: `anchorRect` on an overlay entry (and on `useOverlay`'s options), and the layout property of the same name, is a rectangle in the anchor's own coordinates that the entry is placed against, with the same flip and shift, and that it follows through scrolling and layout as it follows the anchor. It can be an Observable, so it moves without the entry opening again. `EditingService.caretRectOf(node, offset)` (and `UiEditingController.caretRectOf`) answers for a character other than the caret's, so a list opened by `@` sits under the `@` as the name is typed, and goes to the next line with it when it wraps. A point opened beside the caret stayed behind when the page scrolled.
- Updated dependencies [77195a4]
- Updated dependencies [6b71716]
- Updated dependencies [581cf89]
- Updated dependencies [13c096f]
- Updated dependencies [db7040b]
  - gesso-core@0.5.1
  - gesso-framework@0.5.1

## 0.5.0

### Minor Changes

- d1fec43: `Button` takes `tabStop`, default true. False leaves the button out of the Tab order while a press, a screen reader and `focus()` still reach it: for a button that is the pointer's way to something the keyboard already has a key for, such as Previous and Next beside a page's j and k.
- 5cae4b4: A `Combobox` can search somewhere else: `onQueryChange` hears the text as it's typed, and `filter={false}` shows `options` as given, already narrowed by the search, for a list too long to hand the component.
- 08a7c30: `Combobox`: a value chosen by typing, a text field that filters a list. One value by default, several with `multiple` (each choice toggles one, the list stays open, chosen values sit in the field before its text, with remove buttons, and Backspace in the empty field takes the last off). Matches rank a label's start, then a word's start, then anywhere, then a keyword; `filterCombobox` is the same ranking, exported. Focus stays in the field while the highlight walks the list, which the field names as its `activeDescendant` so a screen reader follows it, and the list scrolls to keep the highlight in view.
- 23b26f6: A `DataTable` hands each cell the colour its text should be drawn in, as the third argument to a column's `cell`: the control foreground, or the selection foreground while the row is chosen. The table set that colour on the row before, and `color` does not cascade from a parent node, so it reached no cell; a chosen row's text kept the default colour on the selection background, and in a dark theme the cells were black on a dark table. Bind it with `cell: (row, index, color) => <text text={...} color={color} />`. A cell that ignores it keeps the colour it names, as before.
- a0b5560: `DatePicker`: a calendar date chosen from a month, held as a `YYYY-MM-DD` string so no time zone can put it a day out. The trigger shows the date in the reader's language and opens a calendar dialog whose grid of days holds focus, with the day under the cursor as its `activeDescendant`. Arrows move a day or a week, Home and End the week's ends, PageUp and PageDown a month (Shift, a year), Enter chooses, Escape closes. `min` and `max` bound it, `weekStart` and `locale` shape it, and `today` pins the date that counts as today. The date arithmetic is exported: `parseIsoDate`, `isoDate`, `todayIso`, `addDays`, `addMonths`, `monthGrid`, `formatDate`.
- 47aba08: The stock theme is drawn the way current interfaces are. Text is set in `system-ui, sans-serif`, the platform's own face, on line heights from a 4-point grid (body is 14 on 20, not 14 on 16.8), and in a blue-black ink rather than black. The palettes use cool-tinted neutrals and a deeper accent, so white on `primary` and `controlAccent` clears WCAG AA, which the old bright blue did not; every stock text pair in both palettes is now held to AA by a test. A medium button is 36 high with 16 either side. Select, DatePicker, Accordion and Tree draw their disclosure arrows as Heroicons chevrons rather than as `▾` and `▸`, which every face set at a different size. An application on the stock theme reflows: text that names no size is taller, and a layout measured against 16.8 moves. A theme that sets its own typography and palette is unaffected except for the button padding, which is a `controlTokens` value it can set back.
- ede6717: `Toast` takes an `action`: the text of a button that acts on the notice, such as Undo, calling `onAction` and closing the toast when pressed (the timer closing it doesn't call it). `placement` (`'bottom-start'`, `'bottom'` or `'bottom-end'`) and `offset` move where on the bottom edge it is pinned, so it can clear a toolbar or a panel an app keeps along the bottom of the window.

### Patch Changes

- a8ee079: A `Combobox` with `multiple` names its chosen values from the options as they are now, so values set before the options arrived (from a channel, say) are named when they do; they showed as nameless chips. The chosen values sit inside the field's box, before the text, wrapping as more are added, and the box shows focus.
- 7e76ada: A `Combobox`'s list is as wide as its field and sits under it; it took the width of the whole overlay layer, the window's, and was pushed to the left edge. Focusing the field with a press now selects the chosen label as focusing it from the keyboard does, so typing starts a new search instead of adding to the name.
- be422e9: A `Dialog`'s content is as wide as the dialog, inside its padding. The column holding it sized itself to its content, so a form asking for 100% got the width of its title, and a 600-pixel dialog drew its fields in the left half.
- 6d141a5: `Select`'s type-ahead consumes the keys it uses, so a page's single-letter shortcut on the same key no longer runs as well. With the list open every printed character is the list's; closed, only a letter that picks an option is. A key held with Ctrl, Cmd or Alt is never type-ahead.
- e08325a: `SplitPane`'s divider no longer shrinks, and its second pane takes the space the first one leaves without being measured for it first. When a pane's content was wider than the track, the divider gave up most of its six pixels (it could be drawn 1 px wide), and it gave up a different amount for every content width. So every keystroke in a pane moved the pane by a fraction of a pixel and re-measured everything in it.
- 316da44: A `Tabs` given a height gives its panel the height the tab list leaves, and stretches the panel's child to fill it. Before, the panel stayed as tall as its content, so a tree or a scrolling list inside a sidebar of tabs could neither fill the column nor scroll within it.
- e958805: A `Toast` declared already open takes the theme of the tree it's declared in. It used to open before its placeholder was in the tree, with nothing to take a theme from, so a toast mounted afresh for each notice drew in the light theme on a dark app; it now waits for the placeholder.
- f02740f: A tooltip opens for focus the keyboard can see and not for the focus a press gives, so clicking a button no longer leaves its tooltip over whatever the click opened. A tooltip whose element is removed closes with it, even while the component that rendered the element stays, as when a Run button turns into Cancel. The `Tooltip` component now follows keyboard focus anywhere inside its wrapper, which it could not before because a focus event does not bubble. `FocusService.focusVisible` says whether the focus held is focus the keyboard can see.
- 819df79: A `Tree` draws its labels and arrows in `controlForeground`, and a chosen row's in `selectionForeground`. The colour was set on the row, and `color` does not cascade from a parent node, so the text drew in the text style's colour instead: black, in a dark theme as in a light one, which left a dark tree's labels nearly invisible.
- Updated dependencies [5a27b40]
- Updated dependencies [f265910]
- Updated dependencies [d36a2fa]
- Updated dependencies [c38f97e]
- Updated dependencies [b90ecb2]
- Updated dependencies [8d25c04]
- Updated dependencies [20ac739]
- Updated dependencies [303e85a]
- Updated dependencies [96f4bdc]
- Updated dependencies [0f02fc2]
- Updated dependencies [88d93b3]
- Updated dependencies [dc7f199]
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
- Updated dependencies [8c1b8ed]
- Updated dependencies [5b3508d]
- Updated dependencies [fe0c1e0]
- Updated dependencies [2ce079c]
- Updated dependencies [b502e0e]
- Updated dependencies [be3e274]
- Updated dependencies [2bfedcd]
- Updated dependencies [979053a]
- Updated dependencies [b2dddbc]
- Updated dependencies [ab0c1a6]
- Updated dependencies [80a3577]
- Updated dependencies [1dfb6c2]
- Updated dependencies [47aba08]
- Updated dependencies [99538fa]
- Updated dependencies [fb2a6d8]
- Updated dependencies [28f5b72]
- Updated dependencies [94a9f13]
- Updated dependencies [427ce99]
- Updated dependencies [b7c9514]
- Updated dependencies [d3ab865]
- Updated dependencies [0bef08b]
- Updated dependencies [aa33728]
- Updated dependencies [af33f45]
- Updated dependencies [6d51def]
- Updated dependencies [8c4f475]
- Updated dependencies [93d580b]
- Updated dependencies [1d61bae]
- Updated dependencies [68b01e0]
- Updated dependencies [5d67836]
- Updated dependencies [acad77f]
- Updated dependencies [444371c]
- Updated dependencies [62883e0]
- Updated dependencies [d617d34]
- Updated dependencies [6f03f61]
- Updated dependencies [2c572e3]
- Updated dependencies [84fe6d5]
- Updated dependencies [e73a5fc]
- Updated dependencies [1de054a]
- Updated dependencies [f02740f]
- Updated dependencies [9341d31]
- Updated dependencies [2e3e56d]
- Updated dependencies [cf3b16a]
- Updated dependencies [5b59d13]
- Updated dependencies [db1a6a1]
  - gesso-core@0.5.0
  - gesso-framework@0.5.0

## 0.4.2

### Patch Changes

- Updated dependencies [d27e076]
- Updated dependencies [d6c52da]
  - gesso-core@0.4.2
  - gesso-framework@0.4.2

## 0.4.1

### Patch Changes

- **`ColorPalette` and `ColorPicker`.** `ColorPalette` is a colour chosen from a
  grid, anchored to whatever opened it and built as `Menu` is: the caller owns the
  trigger and whether it is open, and the palette owns the keyboard while it is.
  Rows of greys then ten hues from light to dark, each swatch named for a screen
  reader; an optional no-colour choice ('Automatic', 'No fill') and a row of recent
  colours above the grid; it opens on the current colour, ringed. `onCustom` adds
  'Custom colour…' at the foot of the grid.

  `ColorPicker` picks any colour at all: a saturation/brightness square, a hue
  bar, and a `#rrggbb` field that takes one typed or pasted. It is a panel, so its
  holder decides when it shows; `onChange` is told on every move, the square and
  bar take the arrows (Shift for a bigger step), and a grey keeps the hue somebody
  was on. `normalizeHex`, `hsvOfHex` and `hexOfHsv` are exported alongside.

  A hovered swatch keeps its own colour: hovering moves the ring, as the keyboard
  does, rather than washing the swatch grey.

- Updated dependencies
- Updated dependencies
  - gesso-core@0.4.1
  - gesso-framework@0.4.1

## 0.4.0

### Minor Changes

- **A compact `Select`, and one whose label is not drawn.** For a `Select` inside
  a line of text or a toolbar row, not on a form.

  With `compact`, the trigger and its list use 12px text and a trigger no taller
  than a field beside it. With `labelHidden`, the label stays the control's name
  but is not drawn above it, because the words around it already say what it is
  for.

- **A menu opened at a point stays on the screen.** A context menu's point was a
  top and a left and nothing more, so a menu asked for near the bottom or right
  edge opened off the screen.

  The layout engine gains `anchorPoint`, a point placed beside as an anchor of no
  size would be — the same flip and clamp — and overlays a `point` option that
  uses it. `Menu`'s `at` opens below and to the right of the point, and above or
  to the left when there is no room.

  Found by a spreadsheet's status bar, whose menu opened below the window.

- **A tooltip's text may be a function, asked each time it opens.** For a label
  that follows the application — "Undo sort" rather than "Undo" — without
  rebuilding the element it is attached to.

### Patch Changes

- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
- Updated dependencies
  - gesso-core@0.4.0
  - gesso-framework@0.4.0

## 0.3.0

### Minor Changes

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
- Updated dependencies [025321a]
  - gesso-framework@0.3.0
  - gesso-core@0.3.0

## 0.2.1

### Patch Changes

- ebe7da3: **The video controls take themselves away again.** They appeared on
  hover and vanished the moment the pointer crossed the edge, which is
  not what a player does and is wrong in both directions.

  A pointer that entered and then stopped is not using the controls, so
  the bar now goes after a second of stillness whether the pointer is
  still inside the clip or long gone. A pointer that has just left is
  very often coming straight back, and hiding the instant it crosses the
  edge made the bar flicker under a hand reaching for it, so leaving
  starts the same countdown rather than hiding at once.

  Resting on the bar suspends the countdown entirely, and has to: a hand
  held steady over a scrubber it is about to press is the stillest the
  pointer ever is, and exactly when an idle timer would otherwise fire.

  `hideAfterMs` sets the delay and defaults to a second. Zero keeps the
  bar up until the pointer leaves, and `alwaysVisible` still pins it.

- gesso-core@0.2.1
  - gesso-framework@0.2.1

## 0.2.0

### Patch Changes

- fbedd4e: `Alert` is a new component: a persistent inline banner for a message
  that belongs to a region rather than to the screen. The trial notice
  above a settings page, the declined-card line above a payment form, the
  note over a list saying these numbers are an hour old. A `Toast`
  appears, says its piece and leaves on a timer; an alert is still there
  when you come back to it.

  It takes a `title`, a `message`, one of three tones, and an optional
  `onDismiss`. The tones are `neutral`, `accent` and `danger`, the same
  three `Badge` and `Chip` carry, and there are three because the palette
  has three: there is no `success` token and no `warning` token, and a
  banner is not allowed to name a colour your theme has not given it. If
  you want a green banner, theme `controlAccent` or wrap the banner in a
  theme provider of its own.

  The tone is carried by the banner's edge and the ink of its title, on
  the same `controlBackground` sheet under all three, rather than by a
  filled ground. A full `danger` wall across the width of a region is
  louder than nearly any message that goes in one, and it puts the body
  text on a ground your theme only had to make legible for short labels.

  What it declares is the part worth reading before you use it. `live`
  defaults to true, because a banner that appears is news. A live
  `danger` banner is `role="alert"` with an assertive live region, so it
  interrupts; that is right for a declined card and wrong for everything
  else, so every other live tone is a polite `status`. `live={false}` is
  the standing banner that was on the page at load: a `region` named by
  its title, with no live region at all, so it can be found and skipped
  rather than announced again every time focus goes past. Those three
  props are read once, when the banner is built, because a live region
  has to exist before the text inside it changes; a banner that has to
  change tone or stop being live changes its `key`.

  `onDismiss` draws a real button named "Dismiss", and pressing it calls
  your handler and nothing else. The banner does not remove itself:
  whether it is still in the tree is your conditional, because only you
  know whether dismissing means for this render, this session or for
  good.

- 10fe32d: `Breadcrumb`: the trail of where you are, with the one crumb that is not
  a link.

  `<Breadcrumb items={trail} onSelect={follow} />` draws a `navigation`
  landmark holding a `list` of crumbs, root first and this page last.
  Every crumb but the last is a `link` that reports itself through
  `onSelect` by value. The last one is where you already are, so it is not
  a link, not a tab stop and never reports: a control that navigates to
  the page you are on does nothing when it is pressed, and someone tabbing
  a page cannot tell that until they have spent the press finding out. It
  is distinct to the eye by weight rather than by colour alone.

  `maxItems` folds a trail that is too long. Above 0, a trail longer than
  it keeps its first crumb and its last and folds the middle into one
  crumb, which is a `button` named for the count it hides ("Show 3 hidden
  steps") rather than an ellipsis a screen reader reads as three full
  stops. Pressing it unfolds the trail in place and moves focus to the
  first crumb it revealed, so the keyboard does not fall back to the top
  of the page; a new trail folds again rather than arriving unfolded. A
  menu of the folded crumbs is the obvious next step and is not in this
  change.

  `separator` is what is drawn between crumbs, a solidus by default, in
  `textMuted` and never after the last. It declares a `separator` with an
  empty name, so "Home slash Projects slash Build" is never what a reader
  hears. `label` names the landmark, `Breadcrumb` by default, because an
  unnamed landmark in a list of landmarks leads nowhere. `items` is bound
  rather than read once, since a breadcrumb is the one component whose
  input changes on every navigation.

  Enter and Space both follow the focused crumb, which is what the runtime
  already does for anything whose role is `link` or `button`. An empty
  trail draws nothing and is not in the semantics tree; a trail of one is
  the page you are on and has no links at all.

- 1a1b222: **`Link`, because a link is not a button with different paint.** The
  role is the whole point of the component. `role: 'link'` tells an
  assistive technology that activating this goes somewhere; `button` says
  that something happens here, and a reader who cannot see the coloured
  words navigates by that difference. A link navigates, a button acts, so
  "Read the docs" and "Release notes" are links, and "Save", "Delete" and
  "Sign in" are still `Button`, which has a `plain` variant for the
  design that paints them as words in the accent colour.

  There is no anchor on a canvas, so following a link is a request to the
  shell. Give it an `href` and activating it injects `ShellService` and
  calls `openUrl`, which the runtime forwards to whichever host it has:
  `GessoApp` opens the tab itself, `WorkerApp` posts it to the main
  thread. The component never touches `window`, which is what lets the
  same link run in a worker, in an Electrobun shell and in a test. Give
  it `onPress` and no `href` and it is the in-app case: route inside the
  handler, nothing leaves, and it is still announced as a link. Give it
  both and the handler runs first, which is the shape for recording a
  click before the tab appears.

  `underline` is `always`, `hover` or `none`, drawn with the real
  `textDecoration` property rather than a hairline box, and defaulting to
  `hover`: prose full of permanently underlined links is hard to read and
  a link with no rule at all is hard to find. Reach for `always` inside
  running text, where colour alone will not separate a word from the
  sentence around it, and `none` for a navigation row that is already
  obviously navigation. The resting ink is `controlAccent` and a disabled
  link is `controlForegroundDisabled`, both palette names resolved
  against your theme. There is no colour prop, here or anywhere else in
  the library.

  Enter follows the link, and the component binds nothing else, because
  Enter is the key that activates an anchor. Space follows it too,
  through the runtime's own default for a focused node whose role is
  `button` or `link`, and the component leaves that default alone rather
  than swallowing a key an assistive technology may be mapping its
  activation gesture onto. A disabled link refuses the pointer, refuses
  the key, draws no rule and stays focusable, so the keyboard can still
  reach it and be told that it is off.

  `children` replaces the words the component draws while `label` stays
  the accessible name, for the link whose face is a glyph or a row of its
  own. Nothing on a link is read once: `underline` included, every prop
  follows a cell as it changes, so you never need to change a link's
  `key` to change how it looks.

- 0f5aedb: **`Meter`, for a measurement rather than a task.** A progress bar is
  about time: it starts empty, it fills, it ends. A disk that is 82% full
  is not on its way anywhere, and drawing it with a progress bar tells
  the reader that something is happening. `Meter` is the read-out for a
  quantity that sits somewhere in a known range and is simply true right
  now: storage used, a password's strength, a budget spent, a battery.

  The feature is the bands. `low`, `high` and `optimum` decide the tone
  the bar is painted in, so the conditional "is this reading good?" is
  written once in the library rather than at every call site.
  `optimum: 'high'` is the ordinary direction, where a value at or above
  `high` is good; `optimum: 'low'` is the disk case, where 5% full is
  good and 95% full is not. Good is `controlAccent`, poor is `danger`,
  and the middle band is `textMuted`. As everywhere else in the library
  those are palette names, and there is no colour prop.

  `showValue` draws the reading beside the bar, and `format` decides how
  it is written, defaulting to a percentage of the range. The formatted
  string is also what an assistive technology hears, through
  `valueText`, so a reader is told "34 GB of 240 GB used" rather than
  "34". A value outside the range clamps the fill and not the reported
  number, and a range whose `max` is not above its `min` draws an empty
  bar rather than throwing, because that range usually arrives from data
  rather than from a typo.

  The role is `progressbar`, which is a narrowing: there is no `meter`
  role in `UiRole`, and it is the only numeric-range role that is not a
  control. The component's page says so, and says which of the two to
  reach for.

- 64f2332: `Pagination` draws the strip of page numbers that goes under a table of
  rows shown a page at a time. Give it `pageCount` and either `page` or
  `defaultPage`, and it reports every move through `onChange`; it holds
  no rows and does no slicing, so the page stays the one number your
  application owns.

  The arithmetic is the component, and two of its decisions are worth
  knowing before you reach for it. It never draws an ellipsis that stands
  for a single page, because a page is the same width as the "…" hiding
  it and can actually be pressed. And the strip does not change width as
  you page through it: at page 1 the run of numbers is as wide as it is
  in the middle, each slot has a floor under its width, and previous and
  next are disabled at the ends rather than removed, so nothing walks out
  from under the pointer that is clicking it. `siblings` sets how many
  numbers sit either side of the current page and `boundaries` decides
  whether the first and last are pinned.

  `paginationItems` is exported beside the component: the same pure
  function, for a strip you are drawing yourself or a test that wants to
  ask what would be drawn without mounting anything.

  What it says is not what it shows. Each numbered control is named "Page
  4" rather than "4", the page you are on carries the `selected` state as
  well as the accent, the ellipsis is decorative and cannot be focused,
  previous and next are named, and the strip itself is a `navigation`
  landmark whose name defaults to "Pagination" and is worth setting
  through `label` on any screen with two of them. There are no colour
  props: the current page is painted from the `filled` and `accent` row
  of the shared button tokens and the rest from `plain` and `neutral`, so
  a theme that restyles its buttons restyles this with them.

- 5aa069f: `SegmentedControl`: one choice from a few, drawn as one track cut into
  segments.

  The control at the top of a pane that says which of three views is
  below it, or which of two units a figure is in. Day / Week / Month,
  Grid / List, Celsius / Fahrenheit: two to five short choices, all worth
  seeing at once, costing one line of a toolbar.

  It declares a `radiogroup` of `radio`s and not a `tablist`, and that is
  the decision the component exists to make. A `tablist` is a promise
  that each control reveals a panel, and an assistive technology acts on
  it; a segmented control that picks Celsius has no panel to send a
  reader to. If the choice really does change which panel is shown,
  `Tabs` is still the component, and it draws the `tabpanel` to go with
  the strip.

  The keyboard is `RadioGroup`'s, deliberately. The track is a single tab
  stop and the segments are not, the arrows walk and walking selects,
  Home and End reach the ends, and every one of them steps over a segment
  marked `disabled` rather than landing on it. It is a separate component
  rather than a `variant` on `RadioGroup` because only the semantics and
  the keyboard are shared: the paint, the layout, the sizing and four of
  the props are not, and a variant prop that turned four other props off
  would be a second component hiding inside the first.

  `size` is a `ButtonSize` and resolves through `controlTokens.button`,
  so a segmented control and a `Button` of the same size are the same
  height, share a radius and set their words in the same type role. No
  colour is a prop: the trough is `controlBackground` inside a
  `controlBorder` ring, and the chosen segment is the selection pair with
  a ring of its own, so which segment is chosen survives greyscale rather
  than resting on colour alone.

  `options` is a cell and the segments follow it, so choices that arrive
  from a request appear when they arrive. An empty `options` draws an
  empty named track rather than nothing, because an empty array is
  usually "not loaded yet" and a control that vanished and came back
  would move everything beside it twice. A `value` that matches no
  option, which is what a stale saved preference looks like, leaves
  nothing chosen instead of being quietly corrected to the first segment;
  an arrow recovers from it.

- be07839: **`Video` gains `controls`**, and with it the transport people expect
  over the bottom of a clip: play and pause, a scrubber, the elapsed and
  total time, a mute and level where sound is wired, and fullscreen. An
  object turns parts off or pins the bar up instead of revealing it on
  hover.

  The bar is not a privilege. `VideoControls` is exported like any other
  component and is `Button`, `Slider` and `Icon` driven through the
  public `VideoTransport`, with no access to the decoder an application
  does not also have. What the prop buys is the default rather than the
  capability, and `controls` is off unless asked for, because a `Video`
  is as often a background or a moving texture as it is something to
  watch.

  The scrubber runs along the top edge of the bar, the whole width of it.
  That is the boundary between the picture and the chrome under it, and
  it is the one control whose length carries meaning, because its length
  is the clip.

  A `Video` with controls is a `group` rather than an `image`. A
  rectangle showing a picture is an image; one that also carries a
  toolbar is a group of things, and announcing it as an image would hide
  the controls behind a leaf.

  **Nothing here plays a clip's sound.** `AudioContext` does not exist on
  the thread that decodes, so the level is state reported through
  `onVolume`, and the volume control is drawn only where that is wired,
  because a level slider over silence is a lie.

  Fullscreen is two things. The shell fills the screen with the canvas,
  because a clip here is pixels on a shared surface and there is nothing
  else to hand the browser; doing only that fills the screen with the
  _application_, the clip still its original size inside it. So the clip
  is also drawn into the overlay layer with every edge pinned, sharing
  one playback with the original because playback is reference counted by
  source.

  `VideoPlayer` is now that with the bar pinned and a caption track over
  it. `Captions`, `parseWebVtt` and `cueAt` are separate because a
  caption track is not a property of a rectangle: it is a second piece of
  content that happens to be synchronised with the first, and a
  transcript beside the video wants the same lookup with none of the
  chrome.

  `Slider` gains `thumb` and `trackAlign`, and `labelHidden` now collapses
  the label's space rather than merely hiding it. The last is a fix:
  `visible` affects paint and semantics and deliberately not layout, so a
  `labelHidden` slider was a track with twenty empty pixels over it,
  which is precisely wrong for the media bar the prop was added for. It
  will tighten any layout already using it.

- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
  - gesso-core@0.2.0
  - gesso-framework@0.2.0

## 0.1.0

First public release.

The component library: inputs, overlays, structure, data and media, against
one contract.

Every control is controlled by default with an optional `defaultX`, themed
through `UiTheme` tokens and taking no colour props, keyboard operable from a
keymap that is data, and emitting semantics from the day it was written.

`label` is one prop for the words and for the accessible name, because in a
button with words they are the same thing.
