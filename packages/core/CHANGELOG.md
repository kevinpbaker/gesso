# gesso-core

## 0.14.1

### Patch Changes

- f47eeab: `exportPdf` and `exportPages` could leave out part of a document without saying so. The rest of a picture, a chart or a gradient taller than a page was dropped when anything followed it: a picture of 2,500 pixels with a caption under it lost about 1,500 of them. Now everything drawn is on a page.

  Also in where pages are cut:

  - Two columns whose lines are at different heights could leave the first page almost empty and cut lines of text in half. Each line now goes whole on the page it fits on.
  - A header or footer that is taller on a later page than on the first was drawn over the body. The body now has the room the tallest one leaves, on every page.
  - A page with nothing on it is left out.
  - A document taller than the 1,000,000 pixels that are laid out is still cut off there, and `errors` now says so.

- 849d5a9: A `paint` or `path` in a view zoomed far out is drawn where it belongs. Below about 10%, a picture as wide as a board was made at a scale rounded to a 256th and copied at its own size, so all of it but its corner was a little up and to the left: 45 pixels at the far end of a 60000 px board at 1.6%.
- d52a793: A scroll container whose `transform` was taken away kept being hit tested where the transform had drawn it. A press where it stood again passed through it and everything in it, until something laid it out again. Its subtree bounds are now filled in again, as those of any other node are.
- 9de044c: A shortcut written with Shift and a digit, as `Shift+2`, no longer runs on the digit pressed without Shift. An application can now give `2` and `Shift+2` two commands: before, the one with the higher priority took both presses.
- 3f884f1: A scroll view that the page scrolls, inside one that the render worker scrolls, turned into a hole a moment after it opened. The outer view's scroll layer was prepared between frames, and its walk sent the page the inner view's place in the layer as its place on the screen. A scroll view that holds such a view now gets no scroll layer, and a view met in a layer's walk is drawn there and opened by the next frame.
- bd865c8: A border that reached only the last four pixels of a surface's tile was not drawn there. A tile is drawn four pixels in from its canvas's edge, and whether anything paints on it was measured from the canvas's edge, so the tile was let go as blank. An outline in an app that draws its marks over a page-panned board lost its top edge or part of its sides, by where the board stood.
- b96f959: A box on a surface that lets go of its background and keeps a border is painted again whole. Only the strips along its edges were, so its old colour stayed inside them until something else painted there.
- a16af9e: A wrapping row exactly as wide as its items, gaps and padding keeps them on one line. Rounding could leave it short by some 1e-14, and the last item then got a line of its own, below the row's height.

## 0.14.0

### Minor Changes

- e6d29c9: Things can be dragged out of an application, into another one or a folder.

  `dragOut` goes on the element, with what is carried: text, HTML, a link, files, or a function that answers with them.

  ```tsx
  <text text={order.id} modifiers={[dragOut({ data: { text: order.id, url: orderUrl(order) } })]} />

  <box modifiers={[dragOut({ data: async () => ({ files: [{ name: 'Sales.csv', bytes: await exportSales() }] }) })]} />
  ```

  Text and links leave every browser and desktop window. Files leave a desktop window on macOS and Windows, as many as you like, and one at a time on Linux; Chrome and Edge take one file on macOS and Windows, and a picture leaves every browser. `onEnd` hears what became of it, and `payload` lets your own `dropTarget`s take the same drag.

  In a desktop app, pass Electrobun's `ffi` to `electrobunNative` for files on macOS and Windows, as the template does.

  If you wrote a `NativeHost` of your own, it has two more requests to answer, `stageFiles` and `dragFiles`, and one more capability, `dragFiles`.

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

- f539fbe: A screen reader can scroll a Gesso app and step its values.

  - **Scrolling.** The hidden element for anything that scrolls now scrolls itself, and the app follows it. A reader's cursor moving on to something out of sight brings it into view, its page commands work, and a lazy list makes the next rows as it is read. Before, only moving focus scrolled anything. A scroll container with no role and no label has a record of its own, without either.
  - **Values.** "Increment" and "decrement" on a slider, and in Safari on a number field, now step that control, wherever focus is. The key Chrome and Safari make for it used to go to whatever had focus. A component of your own that answers the arrow keys needs only a role and a `valueNow`.

  A scrolled frame also sends less: how far the container is scrolled, and no longer every row's box.

  If you read `onSemantics` updates yourself, `boxes` no longer has what only scrolled. Take each container's place from `scrolls`, and add `scrolled` to a box to get one that a scroll does not change. `UiSemanticsAction` has the new actions `increment`, `decrement`, `scroll` and `key`.

- 1e2725a: Misspelled words are marked in a field with `spellCheck`, which a `TextArea` has on. The marks are the browser's own, in Chromium, Firefox and WebKit, in the language of `lang`. The browser always checked the field's text, but in a hidden element, so nobody saw the marks.

  Browsers tell no page which words are misspelled, so the shell lays its own text field over the one being edited, see-through but for the marks. Only the field being edited shows them, and Chrome and Edge start once something is typed in it. A field with runs of different fonts, sizes or weights shows none. The code loads with the first such field.

  `EditingState` has a new `look`, which says how the text of a spellchecked field is laid out. A shell of your own can ignore it.

### Patch Changes

- 501597a: `CodeEditor` edits source code: line numbers, colours for TypeScript, JavaScript and JSON (or a language of your own), several carets, undo, soft wrap, and the keys that comment, move, copy and delete lines. It draws only the lines in view, so a key takes as long in a file of 100,000 lines as in one of ten. Its handle selects, edits and scrolls, and gives `FindService` the text, so the find bar finds and replaces in the whole file. `codeTokens` holds its font and colours.

  ```tsx
  <CodeEditor label="main.ts" value={source} language={typescriptLanguage} onChange={save} height={400} />
  ```

  A focused `textInput` surface that scrolls now has Space typed into it. The key scrolled the surface by a page instead, and was never typed.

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

- c7d36b6: A painted node that changes every frame keeps its blend modes and its masked layers. While it was changing, `blend` did nothing and a masked layer (an SVG `<mask>`, a drop shadow) could come out cut off or missing, unless the node was at the window's top left. Both came right again when it stopped.
- a631ffa: A `LazySheet` whose row count fell to 0 went on drawing its last rows. It now lets them go and keeps its header, so a `DataGrid` with no rows still shows its columns. One with fewer rows than it freezes drew nothing, and now draws the rows it has. An application with no `LazySheet` no longer loads its code, which takes 2.4 kB off the render worker.
- fe890dd: The code that reads and draws SVG files loads with the first `Image` given one, side by side with the file, instead of before every app's first frame. A render worker is about 8 kB gzipped smaller to start. `parseSvg`, `svgPaint` and `drawSvg` are exported as before. In a test, `settle()` waits for it.
- cab0008: Typing, and anything else that draws a frame, is quicker in WebKit where there is no graphics card behind it, as in a Linux desktop window without one. Taking each frame off the GPU there took 45 ms for a window of 880 by 840, and takes 2 now that such a browser draws on the processor. The render worker finds out which is quicker before its first frame. Safari on a Mac is as it was.

## 0.13.0

### Minor Changes

- 6485627: A child or binding that fails to build is now reported through `onBuildFailure`, with the id of the node it failed under, as well as to the console. A tool can show the failure where it happened instead of leaving a blank space.
- a43bf7a: `onError` hears what fails to build. A stream bound to a property or to a node's children that threw, a screen whose component threw as the router showed it, and a modifier that threw reached only the console of the thread they happened on, so a route that never opened looked like a button that did nothing. Each now arrives with the new source `build`, naming the part and the node, in the error overlay as well.

  A single-thread app's `onError` also hears a frame that threw, which only a render worker's did. Its listener's `source` is now `'renderer' | 'listener' | 'build' | 'frame'`, exported as `SyncErrorListener`. A `switch` over every `RuntimeErrorSource` needs a case for `build`.

- 98f29a4: Pictures and SVG files are fetched through a bounded queue (`FetchQueue`): at most 16 open at once per thread and 4 to one host, at low fetch priority, 20 s each, pictures on screen first. A screen of thousands of pictures against a stalled server used to open a request for each, until Chrome failed every request of the page with `net::ERR_INSUFFICIENT_RESOURCES`; and pictures stalled on the page's own server held all 6 of Chrome's connections to it, so the page's own requests (an agent's tool calls) waited behind them. A picture whose node is removed before it lands is cancelled, and an `Image` whose picture times out or cannot reach its server says so in `srcFailed` and tries again later, from 5 s up to every 60 s. New: `FetchQueue` (with `perHost`), `FetchTimeoutError`, `sharedFetchQueue`, `hostOf`, the `queue` option of `DefaultImageResolver` and `DefaultSvgResolver`, the optional `ImageResolver.prioritize`, and `imageSource`'s `retry`.
- 5280625: `Image`, `Video` and `Picture` take `objectPosition`, as CSS's `object-position`: where the picture sits when `objectFit` leaves room or cuts some off. Each of `x` and `y` is a share of that room, 0 at the start, 0.5 in the middle and 1 at the end, so CSS's `right` is `{ x: 1, y: 0.5 }` and `center bottom` is `{ x: 0.5, y: 1 }`. Any box with a picture takes it as a property, and an SVG picture is placed by it too. Unset, a picture is placed as before: centered for `contain` and `cover`, at the top left for `none`.
- bf3a242: Play motion inside motion on the page. A node that moves inside another moving node was left to the worker with it, so a card fading in on a screen being pushed froze whenever the worker was busy. Now MotionLifts lifts both when the outer node only moves and scales (no turn, no fade). The outer node's picture leaves the inner one out, and the inner one is sent from that picture's walk with `within`, its place and the clips between them as they are with the outer node at rest. The page moves it with the outer node's motion, then plays its own, on the page and in a page-scrolled surface. `setMotionLift` takes the outer node as a third argument; `motionLiftWithin` and `holdsNestedLifts` read it back. Where the page cannot move it with the outer node, both are drawn by the worker and counted as the `nested` refusal.
- 869a307: `pageMotion={false}` keeps the motion of a node, and of everything in it, on the render worker. Motion the page can play is played there by default; this is the way out for a subtree whose motion the worker has to draw each frame.
- 52c1ade: Every `ScrollView` is page scrolled by default. The page scrolls it on its own frame, so a busy render worker no longer holds the scroll back. The builder now decides this as it builds each view: the view's own `pageScroll`, else the nearest ancestor's new `pageScrollDefault` property, else `pageScrollByDefault`, which is now on. `pageScrollDefault={false}` on a box keeps every view under it in the worker. `LazyColumn`, `LazyRow`, `LazyGrid` and `VirtualSheet` are unchanged.

  The box that holds a page-scrolled view's children is the builder's, and the tree is shown without it. The devtools tree, `InspectionService.nodesAt` and the nodes under the pointer list the view's children directly under the view. Code that walks nodes with `firstChild`, `nextSibling` and `parent` finds the box. `shownChildren`, `shownParent` and `isImplicitNode` walk past it.

- 602860a: `surface.blend(mode)` on a paint surface sets how what is painted next mixes with what is under it, by the canvas's names for the modes; `normal` is the default.
- 0d18aef: An anchored node can move along its anchor's edge from where its placement lines it up: `anchorAlignOffset` on a node, `alignOffset` on an overlay entry and on `Popover`. A positive value moves it in from a `-start` or `-end` edge, toward the anchor's middle; a negative one moves it out past that edge. A menu that opens from a button inside a bar can now line up with the bar's edge rather than the button's, as Mockz's menu does from the mark inside its Find pill. It has no effect when centred, and the node is still kept inside its containing block. In right-to-left text it moves the same way from the edge it lines up with.
- 7c06fdf: In development, a render-worker task that takes longer than 50 ms is now reported, with what took the time: each component that built or reconciled in it (and the line that used it), each frame phase, each font face parsed and each picture drawn, the most first, with the time spent in each alone. The render worker's console says it at most once in two seconds, the devtools panel shows it in its console, and `InspectionService.slowTasks` emits each one. Gesso watches tasks once the JSX development runtime is used, which a production build never does: a production build does not carry the code that times tasks, and each frame and component reads one empty field. `watchSlowTasks(true)` or `watchSlowTasks({ thresholdMs })` turns the reports on in any build, and `globalThis.__GESSO_SLOW_TASKS__ = false`, set before the first element is made, keeps them off in development.
- 88f4b01: A `staged` node builds a large subtree over several tasks. A component that mounts in it after the task has built for 8 ms (`STAGED_BUILD_MS`) waits for a later task, and the node is not drawn, hit, focused or read out until all of it is built. Once shown whole, later updates in it are built at once. Every lazy list item and every `EmbeddedScreen` is staged. `renderFrame` waits for staged builds (`stagedBuildsPending`).
- 7b044f5: A `position: sticky` box no longer keeps the scroll view it sticks in on the render worker. The worker sends it to the page as a layer of its own, with how it sticks (`SurfaceLayerUpdate.stick`), and the page holds it where it sticks as it scrolls, over the tiles. A scroll view with a sticky header, such as a product grid, now scrolls on the page at once. New in gesso-core: `LayoutEngine.stickyTerms`, `stickyShift`, the `StickyTerm`, `StickyTerms` and `SurfaceStick` types, and `overflowsForScrollbar` exported.

  Also:

  - A scroll view in the content of another the page scrolls is drawn in that one's tiles. The page placed its box where the worker last put it, so the outer camera left it behind.
  - A scroll view in a box drawn as a picture (`rasterize`) stays on the worker. Its picture outlives it, and a surface was a hole in it.
  - A runtime that no page shows (`renderFrame`, with no `onSurfaces`) makes no scroll view a surface. A picture drawn off screen had an empty hole where each one was.
  - A scroll view whose content passes its box by less than half a pixel no longer counts as one with room to scroll. A rounding error kept a whole page on the worker.
  - The page draws a surface whole on every pixel a clip of it touches, and the worker clears its box on whole device pixels. Where the two smoothed edges met, what lay under the surface showed through as a dashed line.

- a069ca4: Land a lift in a surface's content among its tiles. The worker draws its landing picture cut by the content's clips, on the tiles' grid at their level, its corner a multiple of eight of their pixels from the content's origin (`SurfaceLiftUpdate.landingTile`), and the page shows it at rest over the tiles that leave it out, through the same WebGL sampling as a tile, mipmaps included. Drawn by the page's 2D canvas, a screen's corners landed up to 42 levels from the tiles at a MacBook's size. While a lift in a surface plays, the page draws it on the surfaces' frames, so the frame it lands on shows its landing there and not on the lift canvas.
- 602860a: A `transform` takes `originX` and `originY`, the point it turns and scales about as a share of the node's own size, as CSS's `transform-origin` does: 0.5 and 0.5 is the middle at any size. A pivot in pixels is right only at the size it was written for, so a node turned about its middle at one width swung off it at another.
- f892dc5: Play motion under a turned ancestor on the page. A moving node under a rotation or a skew was drawn by the worker (the `turned` refusal) and froze while the worker was busy. Its lift now carries the turn in `base.b` and `base.c`. Its picture is drawn in its parent's layout pixels at the map's scale, and the page turns it. At rest it lands on a landing picture drawn on the screen's grid as the frame draws it (`landingAt`), so the handover matches to the pixel. Still refused: a mirrored node, and one under a clip that a turn put askew.

  Also: work on a scroll layer between frames no longer draws a lifted node into the layer and lets go of it on the page. Play's first push, as its stage first scrolled, lost its screen to the worker about half the time.

### Patch Changes

- c1cbe32: A pan over a page-drawn surface no longer draws the worker's canvas again when the content's children change under it. A node taken out of a surface's content is judged by the parent it was taken from, so its old place counts as the page's, not the canvas's. A move of layers alone that has held still walks its surface content, not the whole canvas. Mockz's board at fit builds and lets go of frames near the view as the camera moves: the worker sent its whole canvas to the page 40 to 59 times in a two-second pan, which WebKit copied on its main thread and dropped frames for. Now it sends it once or not at all.
- bd32958: A render worker loads the Canvas2D renderer's scroll layers and kept pixels (`rasterize`) after its first frame instead of before it, and draws every scroll container and `rasterize` subtree directly until they are in. A worker that draws one `Text` is 246.4 kB gzipped instead of 254.1 from the sources, and 287.3 instead of 295.1 from the packages.
- 3e2fa25: Stop warning that two motion layers on one node both write `transform` and `opacity`. The layers compose into one value that each writes alike, so there is no conflict. Every `Dialog` and `Drawer` printed the warning when it opened, because each enters on one `motion` layer and leaves on another. A modifier kind can now name a `composes` group: writers in the same group do not trip the overlap check.
- b6ef2a4: An autocorrection or a spelling suggestion replaces the word it corrects. It was inserted at the caret, beside the word, so "teh" corrected to "the" became "tehthe". The caret stays where it was, and the correction is one undo step. `onBeforeInput` hears which word in the new `event.replaces`, and `fireEvent.beforeInput` takes the same as its third argument.
- e4511fa: A property written again with an equal plain object or array no longer marks its node dirty. A component that renders again writes `width={percent(100)}` and its transform as new objects each time, and each was taken as a change: Mockz's stage was laid out and drawn whole again on every press in Play. Class instances, functions and other values still compare by identity.
- 329d4ef: The page no longer draws a page-scrolled surface hidden with `visible: false` on it or above it, nor takes the wheel over it. The worker sends the hidden surfaces (`hidden`) when they change, and the page keeps their box, camera and tiles for when they show again. Before, a hidden surface stayed in the layout, so it was not gone, and the page drew its last tiles on: Mockz's side card hides the lists of the tabs not chosen, and each tab's list stayed drawn under the next.
- 7768b82: A surface inside a box set not `visible` no longer paints or sends its tiles while it is hidden: it is painted whole once it is shown again. Mockz's flows page, hidden under Play, painted and sent its tiles on every frame while its placeholder cards breathed, and WebKit made the page wait on those uploads while a tray slid in over Play.
- f8aa521: Keep a lift's landing picture when the lift is sent again without a new picture (`keepsLanding`). The page held it only for a lift that clips cut, so a turned lift that no clip cut lost it on any such update and landed through its map, up to 45 levels off along its edges.
- b12d60b: A kerned letter is drawn at its kern where text is placed a letter at a time: in WebKitGTK on X11, and in the WebGPU renderer. Each letter was placed at the width of the text before it, which lacks the kern between the two, so the `o` of `Your` sat too far right, against the `u`. It now ends where the text up to and including it ends. Line widths are unchanged.
- 602860a: On a Mac, a shortcut written with Alt and a letter or digit runs; Option types a character of its own there, so it never matched. Keys typed before an `autoFocus` field is first laid out go to the field and are no longer lost. A slow trackpad scroll glides, where it moved a whole pixel at a time.
- 9401cb9: Draw where a motion lift in a surface lands one tile at a time, on a canvas the size of a tile's with its margins, as the tiles it is handed to are drawn. Skia smooths a row of a path in pieces split wherever any of its edges starts or ends in that row, and a canvas's edge cuts the paths that cross it, so a rounded corner drawn on one canvas of its own could land up to 48 levels from the same corner on the tiles: in Play, one pixel of a pushed screen's card, every push. A node drawn at rest is now also culled at rest, not where its motion starts.
- b4d68f0: A motion lift lands on the frame it played. The page cuts a lift's rounded clips as the worker's tiles and kept pixels do: by their boxes on whole pixels, and in each corner through the rounded box's coverage where it falls, off the pixel grid. It no longer rounds that box to whole pixels and cuts it hard. A `rasterize` subtree in a surface's content draws its rounded clips and opacity groups into its kept pixels as seen ones; before, it cut them hard and dropped the groups, because the content is walked under a clip that lets nothing through. On the lift probe's device at a scale of 0.61, the pixels more than 16 levels from the played frame went from 41 to 6 on the page's stage, from 22 to 14 on the worker's, and from 35–41 to 0 on both kept stages.
- a8f6bf4: A lifted node's picture is now only as large as what paints in it. A wrapper the size of the screen that paints nothing, around a tray at its edge (a `Presence`), made a picture the size of the screen: four times the pixels to draw and send, and the first frame of the motion came later.
- 87b1567: Land a motion lift on the page with the pixels the worker's frame draws. When clips cut a lifted node at rest and its motion ends there, the worker also sends a landing picture, drawn through those clips as the frame applies them, and the page shows it once the motion ends. Cut once on the page instead, the edges of Play's device at Fit were up to 65 levels from the frame's.
- eca62da: Send a motion lift on the frame it is lifted, even when the node starts outside its clip. A screen pushed in from past a device's edge was culled where it stood and lifted only a frame later, once it had moved in; a worker busy before then left the device empty on the page until it was free.
- 46c3f0a: Keep every opacity group in a lifted node's picture. The picture was drawn with its bounds in layout pixels, so at more than one device pixel a layout pixel a faded child past them was dropped, as a disabled button at the right edge of a pushed screen in Mockz's Play.
- 88f667f: A motion lift's picture drawn on the GPU is copied onto a canvas on the processor before the worker sends it. WebKit took 5 to 16 ms to write a GPU-drawn picture of 700 by 1600 device pixels into the page's texture, and a tray sliding in lost its first frame to the two it brought; one on the processor takes 3 to 4 ms, and the copy costs the worker under a millisecond.
- b337001: A motion lift is sent once a frame. A frame walks damage far apart in walks of their own, and each walk sent it again, which could draw its landing picture on the frame that started it.
- ed5591e: A lift's picture drawn as the frame draws it copies its text from the text cache, as the frame does, instead of drawing it directly. Drawn directly, text in the picture could sit a device pixel off and be smoothed otherwise than the frame's, and changed as the frame took it back: Mockz's product tray flickered as it landed.
- 9ab40a8: A node lifted to the page no longer draws on the worker's canvas while it moves, nor on the frame it enters. Its motion's ticks and a node added already lifted had drawn their boxes again, so a tray sliding in over Mockz's Play drew the whole canvas and copied it whole to the page on every frame, 25 to 40 ms of the worker's each. A lift's landing picture is now drawn on the frame after the one that starts it, so the tray starts to move about 12 ms sooner. A lift the walk lets go of where the frame's damage left it out stays on the page until the next frame, which draws the canvas whole.
- 0be62d9: A scaled box inside a surface's `surfaceLive` subtree casts its shadow under itself. The renderer throws a shadow by a distance in device pixels, which it works out from the context's transform. A display list has none to report, so the transforms between the subtree and the box were left out: a card drawn at 1.5 times had its shadow a third of the card's width to its right, cut off with a hard edge. A list now answers the transforms recorded in it (`shadowTransform`), for `boxShadows` and `textShadows` alike.
- 4cd804a: A long text draws only the lines that show. A field holding a whole document drew every line it held for each keystroke, and in a scroll view drew them again for each tile, so typing slowed with the length of the text: in WebKitGTK, at 1,000 lines in a scroll view, drawing a keystroke took about 1.3 seconds and now takes under 60 ms. Fields and `Text` are both drawn this way, in Canvas2D and WebGPU. A text that is turned, or has a `textShadows`, is still drawn whole.
- 2684bd1: Answer the browser's own `copy` with the text selected on the canvas. The Edit menu's Copy, and Cmd+C when the canvas has focus, did nothing for static text, and the keyboard copy depended on a clipboard write that came a message after the key. The render worker now sends the selected text to the page when it changes, and the page puts it on the `copy` event's clipboard in the same task. `UiSelectionController.revision` and `GessoRuntime.onSelectionText` are new.
- d9813fc: A scroll view inside one that stops being scrolled by the page is placed where it stands on the screen. In that frame it was also painted into the outer view's last tiles, and the page drew it at its place in a tile, over whatever was at the window's left, until something painted it again.
- 7ede2e1: While a zoom's new tiles come in, a change is painted on an old level's tile only where that tile still shows: in the view, and under no tile of a newer level. The page draws each pixel from the newest tile that has it, so the rest of an old tile was painted for nothing, and a pinch out and back in left four old levels on the page that each step of the zoom painted whole. What changed on a part that does not show waits, and is painted if that part comes to show. On a board of 90 screens a stepped zoom's longest render-worker frame went from about 310 ms to about 85 ms in Chrome, and from about 480 ms to about 180 ms in WebKitGTK.
- f70007e: A `pageScroll` view measures how far it scrolls from what is in its `surfaceContent` box, as a view without `pageScroll` measures it from its own children. Content wider or taller than the box (a row wider than the view) could not be scrolled to before.
- 976a126: A scroll view on a board, or under a box with a `transform`, draws right again now that every scroll view is page scrolled by default. A change inside such a view's content (a picture that loads, a popover that opens) was drawn on the canvas, under the board's tiles, which kept what they held before; it now reaches the tiles as any change in the board's content does. A scroll view under a `transform`, as a frame scaled to fit a stage, is scrolled by the render worker: the page shows a surface upright and moved only by its camera, and drew one there out of place.
- 74c668c: A `pageScroll` view's children resolve percentages against the view again, as the children of a view without `pageScroll` do. Since every scroll view became page scrolled, a child with `minHeight: percent(100)` (a page that centers its content in the view) was only as tall as its content, and a `height: percent(25)` child had no height. The sizes follow the view when it resizes too.
- bdb0614: A surface's text draws the same while it pans as once it stops. The page now draws a surface's content on whole device pixels on every frame (`SurfaceHost`), not only once the camera has held still, so a layer is no longer resampled between pixels and blurred while a drag moves it, then sharpened 150 ms after the release. A `cursor` change no longer marks a kept subtree out of date: nothing draws it, and a cover that set `grabbing` for a pan drew every frame on screen again on the press and on the release, the release's at the zoom step's scale, stretched, then sharp once more half a second later.
- 97fa1fd: `renderFrame` waits for a frame's pictures for as long as the thread's pictures still land: `pictureWaitMs` (15 s by default) now counts from the last picture that landed or failed, up to 8 times it in all, not from the start. Eight mocks drawn at once on a cold server each fetched hundreds of pictures that were still landing, and each was cut off at 15 s with every picture named. `mediaLoadsSettled()` gives how many pictures the thread's media modifiers have finished loading.
- 05afb5b: The page shows the picture of a frame that opens a surface only once the worker has no more of that surface's tiles to send (`tilesComing`), for at most 250 ms, not only once the first frame's tiles are up. Shown before, the surface filled in by steps, and the lifts its frame let go of left it blank meanwhile: Mockz's product tray, whose scroll view opens as it lands, flickered.
- 0a842f4: The label of an element with `role="button"` is not selectable, as inside a `<button>`. Before, a row that played a button showed the I-beam over its words, and a drag across it lit them. `selectable={true}` on the element or inside it brings them back.
- cf30adb: A property written an equal object is compared by value only when the object has at most 16 entries. A long list, a table's rows say, is compared by identity, so a write costs a few dozen reads at most.
- 82198a2: Draw none of the canvas again on a frame of a page-owned scroll, and send the page no copy of a frame that drew nothing on the canvas. A scroll view whose content the page draws drew its whole box again on every frame of a scroll, and since the page shows the worker's frames each one was copied whole to the page: Mockz's flows view dropped up to 136 frames a scroll on a 120 Hz Mac. Its content is now walked through one pixel for the camera, and such a frame sends its surface changes alone (`UiRenderer.canvasDrawn`).
- 1b4adf0: A rounded overflow clip whose corners come to 1 pixel of the canvas or less keeps Chrome's hard clip, and its corners are no longer read back and blended. A board zoomed far out draws its mocks into tiles at a few hundredths of their size, where a card's 12 px corner is under a pixel, and a stepped zoom over 90 screens blended 55,880 such corners in five seconds, 95% of them 2 px across or less. Wider corners are blended as before, those of 2 px too: the hard clip cuts a whole pixel out of one, which shows.
- 1dc4493: A sticky box the page holds no longer sinks while the page scrolls its container. The worker moved its layer by each change in its sticky shift, as it moves a layer whose node the layout moved, and the page shifted it again: the header of a list scrolled on the page sank as far as the list scrolled until the worker next drew it.
- fd3c6e9: With `stillFrames`, a `paint` picture whose scale moves is drawn at the scale it lands at on every frame. It was stretched until the scale had held for 120 ms of real time, so a video drawn frame by frame had soft pictures on some frames and not on others, and two exports of it could differ.
- 7e38897: Tab with nothing focused, where a dialog is modal inside a bound, goes to the first stop it can reach. It went to one under the dialog, which was refused, so Tab did nothing. `tabStops` leaves those stops out too.
- 32da08c: Draw a surface's tiles 4 pixels past their edges and copy the middle out. Chrome's processor canvas smooths a curve within a few pixels of the canvas's edge differently from the same curve away from it, so a rounded card's corner cut by a tile's edge came out up to 23 levels from the corner drawn whole. A motion lift's landing picture is drawn whole, so in Play a pushed screen landed with 6 pixels up to 57 levels from the tiles under it, every push; now 1.
- 946df94: A video counts as a load on its way until its first frame is on its surface, as a picture does until it lands. `renderFrame` waits for it and names it if it gives up, so a frame drawn off screen under load no longer shows a video's empty box. The new `trackMediaLoad` counts such a load for a node.

## 0.12.0

### Minor Changes

- d048b77: `borders()` dashes or dots an edge: `borders({ bottom: { width: 1, style: 'dashed' } })`, or `style` for every edge that names none. The values are `solid`, `dashed` and `dotted`, as CSS's `border-bottom-style`. Each edge starts and ends on a dash, fitted as Chrome fits one dashed side: dashes of three widths with gaps of two below 3 px, and two and one from 3 px. Dots are as long as the line is thick, and square on whole pixels up to 3 px, round above. Both renderers draw them from one place (`decorationPieces`, `edgeDashes`). A `DecorationFill` takes `dashes` for the same thing. The `borderWidth`, `borderColor` and `borderStyle` docs point to `borders()` for one edge.
- e4c70d1: A picture drawn smaller than its file is smooth in `renderFrame` from its first frame, as a browser draws it. A still draws each size once, and the smooth copy came only after a size held for two frames, so a shrunk picture had stepped edges. New options: `GessoRuntimeOptions.stillFrames`, `Canvas2DRendererOptions.stillFrames`, and `ScaledImageCache`'s `framesBeforeCopy`.
- 117a745: An element written with a prop no element has is drawn without it, and a warning names the prop once, with the line that wrote it. Before, the builder threw. Under a component's Observable children (`show`, a list), that throw went to RxJS as an unhandled error, so the element and everything in it were not drawn and nothing said why. `UiGraphBuilder.unknownPropsOf(node)` and the node report's `unknownProps` name these props for tools. A throw while building Observable children is now logged with the element's line, and the next value is built.

### Patch Changes

- a19cb4e: A laid-out node takes less memory. Margins, size limits, scroll state and what only a few nodes are placed or drawn by (insets, z-index, sticky shifts, shadows, subgrid tracks) were numbers on the layout record of every node. A record now gets them in an object of their own when it first has one. They are read and written under the same names. Together with the constraints that siblings now share, a page of plain rows keeps 3.3 KB a node instead of 4.0.
- 776b717: Moving the active cell of a data grid no longer describes every cell again for accessibility. A node whose own record changes, such as its active descendant, its value or its label, leaves the records under it as they were, unless its role changed, or whether it is disabled. An arrow key in a `DataGrid` of 10,000 rows and 14 columns takes about as long as with accessibility off, where it took more than twice that.
- 88345d2: A few layouts no longer keep an old position or size after a change. A text in a box that kept its size stayed wrapped at the old width when the window widened. A container sized by its content kept its old size when something changed inside an item with a percentage size or stretched across it, and so did an item with both a `height` (or `width`) and a smaller `flexBasis`. Each now ends up where the same tree does when it is laid out from the start.
- c4992f7: `renderFrame` names each picture that failed in `failed`, with why, as `srcFailed` says it: every source it was given and why each did not load. A failed picture is drawn as its placeholder, which looks like one still on its way, and before, nothing said so; a compare against such a frame reported the hole as a change. A `borderRadius` that names no step of the theme's shape scale still draws square, and now warns once a name, as an unknown colour name does.
- 95137e0: Opening a page does less work. The first frame uses the layout made as the page was built instead of laying everything out a second time, unless something changed in between. A text is no longer measured twice to be given the height it already has. Inherited values such as the theme and the text style are worked out about once per element as a tree mounts, however deeply it is nested. A page of 3,000 nodes opens in about 111 ms instead of 123, and resizing a screen of 500 paragraphs takes 22 ms a step instead of 25.
- e4a0cda: A line cut with `textOverflow: 'ellipsis'` keeps its first character however narrow its box is, as in a browser. In a box too narrow for the character and the "…", both are drawn and cut at the box's edge: a 9 px column shows "S." for "Solei". Before, it showed "…" alone, and nothing at all in a box narrower than the "…". A box with no width still shows nothing.
- 4df7326: What is inside an `inert` subtree no longer scrolls the page around it. `ScrollService.scrollIntoView` moved every scroll container above its node, so a screen drawn small and `inert` in a list, with a `Tour` or a `TabBar` on it, scrolled that list as it was drawn. It now scrolls what is inside the subtree only. The `inert` node itself can still be brought into view, and a screen that is not `inert` scrolls what holds it as before.
- 057edce: Buttons, text inputs, number inputs, selects, checkboxes and switches derive their properties with one small object where they had a chain of RxJS operators, and a binding listens with one object in place of two functions. With their tokens under one subscription as well, a `TextInput` goes from 82.6 to 61.2 KB and each card of a page of sixty from 509 to 387 KB; opening that page is about 6% faster, and a theme switch over 24,600 nodes about 17%.
- dee98d6: Resizing a page of long text takes about a third less time. A paragraph keeps the widths of its words, and how it was broken together with the range of widths that break it the same way. A step of a dragged window edge inside that range breaks nothing again, and a step outside it measures only the new lines. 500 paragraphs of 60 words took 5.7 ms a step in Node and take 3.6. A text that fits on one line is laid out as fast as before and keeps about 230 bytes less. Text with `spans` is broken as before, at the same cost. Every line is where it was.
- 7d94a32: The page's accessibility tree now shows the words a container is given after what it holds. A heading holding a button, named by a text that was still empty when the button arrived, was read as the button alone; a status holding a button announced nothing of its words. Over 1,000 random trees and edits, 45 ended with words missing before; none do now.

  A list turned round now ends in the right order in the accessibility tree when the runtime describes the whole tree again, as it does when it cannot tell where a change started. The one in the middle, which kept its place, was never sent, and five rows turned round read e, d, b, a, c. `dropIndexShifts` now sends every child from the first out of place to the last, as a scoped update already did, and the rule they share is exported as `childrenOutOfPlace`. Over 1,000 random trees with every frame described in full, 360 ended in the wrong order before; none do now.

- 8c53ef5: A scroll container shows a scrollbar only when its content passes it by more than half a pixel, the limit the wheel already had. Before, a box placed at a fraction of a pixel, such as a centred dialog in a scaled interface, could measure its content a rounding error wider than itself and show a horizontal bar with nothing to scroll to.
- a60cbcd: Panning a board of many `rasterize` subtrees no longer looks for the ones to draw ahead until the pan has stopped. They are drawn off screen only once no frame has been drawn for a quarter of a second, but after every frame of a pan the search worked out where each one without pixels was, and then found that it was too early: on a board of 1,500, 2 to 3 ms a frame in headless Chrome and 0.6 in Node. It now sees first that it is too early, and once it is quiet it goes through the elements above them once for all of them. The same subtrees are drawn ahead, in the same order.
- 6e4584b: A box sized by `aspectRatio` gives its children a definite height. A box `width={160} aspectRatio={16 / 9}` is 90 high, and a child at `percent(100)` height now fills those 90, as in Chrome. Before, the child was 0 high, because the ratio was applied only after the children were laid out. `Image`, and every other control, now takes `aspectRatio`. The docs for `textWrap` name the CSS each value stands for (`word-break: break-all` is `char`; `overflow-wrap: break-word` is `break-word`). The docs for `borderWidth` point to `borders()` for a border on one side.
- 2fd8226: Resizing a large page takes about a tenth less time. A new window width asks nearly every node for its size again, and each question was a new object that was compared value by value with the answers the node remembers. A node is now asked with the constraints it already holds, or with those its sibling was asked, and its remembered answers are found without keeping a list in order. A step of a resize takes 24.3 ms instead of 27.3 for 24,600 nodes; at 2,500 nodes, where it takes under 3 ms, it is 4 to 7% less. The virtualization guide now says what a resize costs a long page, and to use `LazyList` for content that can grow long.
- 7012407: A rounded overflow clip (`borderRadius` with `overflow` `hidden` or `scroll`) has a smooth edge in Canvas2D wherever Chrome would cut it hard: the tiles, kept rasters, opacity groups and scroll layers the renderer draws on the CPU, and the frame itself without a GPU, as in headless Chrome. A circle cut from a child showed 2 colours on its edge beside the 164 of the same circle filled; it now shows 143, within 8 levels of the filled one. The renderer asks each kind of canvas once whether it clips hard; where it does, it clips by the rectangle and blends each corner by the clip's coverage (`CoveredClip.ts`). WebKit, and Chrome's GPU canvases, keep the clip as it was. `pnpm check:clip-edges` checks the pixels in Chrome.
- 4cf635b: Adding, removing, hiding or showing something on a page whose outer columns have no `role` no longer describes the whole page again for accessibility. The walk started at the nearest node with an accessibility record above the change, and where there was none it took in every node. It now starts at the root there, and keeps what did not change. On a page of 24,600 nodes a row added at the top costs about 0.4 ms of accessibility work where it cost 13 to 18, and describing a whole page takes about a third of the time it did. A list turned round, and rows that move while one of them gets a name, now also end up in the right order in the accessibility tree, and a name that an element takes from its text is no longer missed at times.
- bb5d940: The text boundaries make their two `Intl.Segmenter`s the first time a caret, a word or a grapheme is asked for, not as `gesso-core` loads. The first segmenter starts the engine's language data: 6.3 ms of a render worker's 10.7 ms of evaluation in Chrome. Once the agent's tools no longer format numbers as they load, a worker drawing a line of ASCII text evaluates in 2.8 ms instead of 9.1 in Chrome, and draws its first frame at 62.1 ms instead of 69.2. A page whose first frame needs a segmenter pays the same as before, in that frame; one that does not pays about 6.4 ms at its first caret or word move. Boundaries are unchanged.
- 5aa1811: A shortcut on `[`, `]` or `\` written with Shift, such as `Mod+Shift+]`, now runs. It matched only a press reported as `]`, and with Shift held a US keyboard reports `}`, so it did nothing. Where a browser does report `]`, `Mod+]` took the press if it was registered first. Now the shortcut that agrees with the press on Shift runs. `Mod+]` on a layout that types `]` with Shift works as before.
- 8b5345a: Resizing a page of text with `spans` costs about what plain text does. A hard line with runs now keeps what a plain one keeps — its words' widths, and how it was broken with the range of widths that break it the same way — under its text, its font and the runs over it counted from its own start, and a paragraph of one hard line keeps its line box. 500 paragraphs of 60 words with three runs took 52 ms a resize step in Node through a canvas measurer and take 3.3; with one run 42 ms and 3.0, with ten 67 ms and 5.4; plain text 2.9 ms, as before. A paragraph with runs holds about 4.8 KB more at one width (60 words, three runs: 4.5 KB before, 9.2 KB now) and 15.5 KB after eight widths, against 6.7 KB. The first layout of short wrapped labels with a run takes up to 15% longer. Every line, run and width is what it was; runs out of order are measured as before and keep nothing.
- 82ec9e7: Switching the theme repaints and no longer lays the page out again. On a page of 3,000 nodes a switch to dark took 20 ms of one frame, most of it laying out what had not moved, and now takes about 6. Text that names a type role is still laid out again when the new theme sets that role in a different size, weight or family.

  A shadow that changes by itself, such as one that grows under the pointer, is now drawn and cleared as far as it reaches. Before, a frame that only repainted kept using the reach the old shadow had.

- a10f942: A dialog that opens inside an `OverlayScope` no longer takes the focus from what is outside it. Its trap is taken from a `ref`, before its node is in the tree, and until then it counted as a trap of the whole application: a field outside lost the focus to the dialog, or to nothing where the scope was in an `inert` subtree. The trap now waits until its node is in the tree, in the same frame, so a field outside hears no blur. A dialog outside any scope takes the focus as it did.
- 9d7a9b7: A `Row` or `Column` is measured once where it was measured twice. A column asks each item how tall it is and then asks again at that very height; a container with a definite width now keeps the lines of its first answer for the box it came out as, and the second question, with everything it asked in turn, is skipped. Opening a page of 2,000 nodes takes 2,285 measurements where it took 3,606, and laying out 100 cards after a resize takes about a sixth less time. A page that is mostly long paragraphs takes about as long as it did. It is skipped only where nothing inside would answer otherwise, so every box is where it was.
- a336686: When a zoom of a `surface` board pauses or comes to rest, its `rasterize` subtrees are drawn sharp a few a frame, from the middle of the view outwards, and each frame walks the board once. Before, a frame walked the whole board again for every subtree that still waited, and shrank all that a zoom out needed at once. On a board of 60 cards, the longest frame of the render worker fell from 85 to 22 ms when a zoom out paused and from 95 to 26 ms when it came to rest in WebKit, and from 77 to 20 and from 46 to 25 ms in Chrome; on a board of 6 large cards, from 85 to 21 ms in WebKit and from 77 to 30 ms in Chrome, over more frames of 17 to 27 ms. The cards in the middle are sharp first, and the last as soon as before, give or take 0.1 s. What waits now keeps waiting through a frame for something else, which before could leave it soft: after a zoom in came to rest, the cards were drawn again at the zoom itself in 14 of 36 gestures before and 35 of 36 now.

## 0.11.1

### Patch Changes

- 998f7eb: A frame on a surface that cannot be kept, such as one with a playing video, no longer flickers. Each second, such a frame was kept and sent to the page as a layer, then drawn directly on the tiles again. Each time, its layer left the page before the tiles under it were painted with it, and the tiles were cut out before the page had the layer. Either way the frame showed the empty board for a moment. In the Linux app, where a worker frame took about 300 ms, Mockz frames went blank about once a second.

  - A layer drawn directly is hidden on the page only once every tile over it in view is painted. Only the tiles where it lies are painted again, not every tile in view.
  - A layer kept again stays drawn in the tiles for 250 ms after its pixels are sent, and is cut out of them after that.
  - A subtree `RasterCache` cannot keep is tried again after 1 s, then 2, 4 and 8 s, and 8 s from then on. It was tried every second. Once it is kept, the wait goes back to 1 s.

## 0.11.0

### Minor Changes

- 49f763e: A `transition` on a colour property blends a colour written as a name. A palette name (`'controlAccent'`, or one a custom theme adds) and CSS colour text (`'#91ffcc'`, `'white'`) are resolved against the theme the node is under on every frame, so `transition: { color: 240 }` takes `'text'` to `'controlAccent'` through the colours between them instead of writing the new name at once with a warning. A theme that changes while the colour moves moves both ends with it, and the last frame writes the name, so the colour at rest still follows the theme. A name to a `UiColor` and back blends too. Reduced motion still writes it at once. A colour that names nothing is still written directly, with the warning.

### Patch Changes

- 435600e: A length takes `'auto'`, the same as the `auto` constant. `marginLeft="auto"`, what an author coming from CSS writes first to push an item to the end of a row, was a type error, though the layout engine already read the string as `auto`. Every other string is still refused: `width: '100%'` is still a type error and still throws at layout.
- 4890fdd: Dragging or resizing a frame on a surface no longer repaints the surface's floor on every step. The floor is the coarse copy of the whole content shown under tiles not yet painted. Each step of a drag changed the content under it, so on the next still frame every floor tile the change crossed was taken off the page and painted again, walking the content at the floor's level. A floor tile something changed on still leaves the page at once. It is now painted again once the content has rested for 300 ms; `nextRepaint` asks for that frame. Under the view's tiles the floor does not show. On a 47-screen Mockz board the render worker's time per drag step fell from 7.0 / 14.4 ms (p50 / p95) to 3.3–3.6 / 8.5–10.9 for a resize, and from 5.6 / 11.3 to 3.9–4.0 / 6.7–8.3 for moving a box.
- 54151c1: Panning a surface's camera costs the render worker a fraction of what it did. A pan moves the content's own transform, and its box at the camera's origin damaged a strip of the canvas on every frame. The walk that repaints that strip went into the content for its layers and visited every node in the column under it: 7,000 to 8,000 nodes a frame on a board of 400 mocks, none of them changed. A frame drawn in part now leaves the content's subtree alone when only its camera translated and nothing in it changed. Whole frames, a zoom and any change inside still walk it. Layers that no frame drew are followed only after the layout moved something. Canvas2D's `getTransform` is answered from a copy of the matrix kept by the context wrapper, rather than a native `DOMMatrix` per node. The surface's hover boxes compare their roots in one pass, not one per root. On the Budsense board a 6 s trackpad pan went from 9.1 / 19.8 ms per worker frame (p50 / p95) to 3.5 / 6.9, and the worker was busy 1.1 s of it rather than 2.3.
- 4c37b4b: A declared font face can say how far it reaches above and below the baseline, as CSS `ascent-override` and `descent-override` do: `{ source, weight: 400, ascentOverride: '140.4%', descentOverride: '32.6%' }`. Lines are laid out and text placed in those metrics in every engine, WebKit's canvas included, which ignores the descriptors; Chrome is given them too. For a build of a font whose vertical metrics differ from the file the application has (an Adobe Fonts kit's Anton reaches 140.4% above the baseline, Google's 117.65%). `declaredFontMetrics` in gesso-core looks them up for a family, weight, style and size, picking the face as CSS font matching does.
- 479774a: A disposed runtime lets go of the streams its props were bound to. A prop bound to a stream that outlives the runtime, such as a theme or a clock shared by many frames, kept that stream subscribed after `dispose()`, and through it the whole tree. A worker that draws frame after frame with `renderFrame` and one shared stream grew by tens of megabytes a frame until it was stopped. `UiGraph.disconnectAll()` stops every binding of a graph, and `GessoRuntime.dispose()` calls it.
- 1c601d5: A declared font family can keep its faces under a name of their own, `faceFamily`, while text still names the family. CSS matches family names whatever their case, so a family `poppins` (an Adobe Fonts kit's) beside a `Poppins` of other files drew in either's faces; `{ family: 'poppins', faceFamily: 'poppins kit', fallback: ['Poppins', 'sans-serif'] }` draws `poppins` in its own faces and `Poppins` in its. The family's tabular twin is named from its face family.
- 2661524: `InspectionService.nodesAt` (and `UiHitTester.hitStack`) take `within`: only that node and what it holds are listed, and nothing else in the tree is looked at. The walk goes straight down to it through the clips, transforms and scrolls above it, as the whole walk would. A design tool that picks inside one frame of a board of hundreds no longer walks every frame on each pointer move only to throw them away.

  The stack under a point also passes over every subtree the point is outside of, as `hitTest` has done since subtree bounds came in. It walked the whole tree before: on a board whose content does not clip, that was every frame's subtree on every pointer move. In isolation, a stack on a board of 3,000 frames went from 13.6 ms to 0.14 ms, and on 10,000 from 63 ms to 0.6 ms.

- d98aa68: `holdUnseen`'s `onChange` is now told where a subtree stands once it is first laid out, `seen` included, and then each time that changes. It used to be told only of changes, so a subtree that could be read from the start was never told anything, and an app that waits to hear before it builds had to guess with a timer. In Mockz, every frame in view waited out its 1.5 s fallback, blank, each time a project opened: the frames in view are now drawn about 1.2 s sooner on the sample in the desktop app. A listener that only acts on `small` and `away` sees no difference; one that acts on `seen` hears it once more, at the start.
- ba9c98d: A change inside a kept subtree (`rasterize`) draws again only the part of it that changed, and a surface sends the page only that part. Typing a character into a design tool's frame used to draw the whole frame again, send all of it to the page, and have the page upload every pixel and remake every mipmap, on each key. Now the cache draws the line being typed, and the page writes that strip into the texture it already holds.

  - `RasterCache.beginFrame` takes a `KeptPlacer`. With it, a change under a kept node marks where the changed node paints and, from the layout's moves, where each moved node was and where it is. The next `draw` clears those parts and walks the subtree culled to them, at the scale and fraction the rest was drawn at, so the pixels are the ones a whole draw makes. The whole subtree is still drawn again when its own paint changed, when what an ancestor passes down changed, when a move the layout could not list happened, or when the parts would cover more than half of it. A part drawn again does not count towards drawing a subtree directly because it changes often.
  - `KeptRaster.partsSince(version)` gives what a repair drew. A surface's layer whose page copy is one version behind is sent those parts as `region` updates, not the whole layer or its bands.
  - `SurfaceHost` keeps a layer's texture storage while pixels of the same size arrive (`texSubImage2D` rather than `texImage2D`). It makes a layer's mipmaps only when the layer is drawn shrunk by more than a quarter of an octave, the first time it is drawn so after its pixels change. Until then the layer is sampled from its own pixels. A layer shown at about its own size, which is how a board shows its frames once a zoom settles, never pays for mipmaps.
  - `UNPACK_PREMULTIPLY_ALPHA_WEBGL` stays on. The bitmaps are premultiplied already, and measured on a 1280×800 layer, WebKitGTK 2.54 took the same 3.5 ms with it or without, while Chromium took 0.05 ms with it and 0.16 to 0.34 ms without.

- 94e82b1: `percent(value, offset)` adds `offset` pixels to a percentage once it is resolved: `percent(100, 32)` is CSS's `calc(100% + 32px)`, `percent(50, -8)` its `calc(50% - 8px)`. It works wherever a percentage does, in sizes, offsets, grid tracks and gradient stops, and a layout explanation shows it as written ("100% + 32"). Without a definite base it behaves as `auto`, as any percentage does. A popover that overhangs its anchor row by 16 on each side is `left: -16, width: percent(100, 32)`, with no measuring and no wrapper.
- 45623fe: `renderFrame` can wait for data a tree is still waiting on. With `awaitFirstValues`, it settles only once every Observable child, and every component whose Observable has sent nothing yet, has sent its first view, up to `settleMs`: a card that fetches its brush SVG before it draws is drawn with it, where at the fast pace it was drawn empty. `GessoRuntime.childrenAwaitingFirstValue()` and `UiGraph.childrenAwaitingFirstValue()` count them, and `UiChildrenBinding.awaitingFirstValue` says it of one. Off by default.
- 1471c29: `reserveBorder` makes a border take room, as a CSS border does: the box's content is laid out `borderWidth` in from each side, on top of the padding, and a hugging box grows by the border on each side. Without it a border is paint alone, drawn inside the box and covered by any child that reaches the edge, which is why a card whose header or picture runs to its edge needed `padding={1}` to keep its outline showing. The default is unchanged, so no existing layout moves. `borderWidth` now marks layout dirty when it changes, for the boxes that reserve it.
- a714762: Text takes `fontVariantNumeric: 'tabular-nums'`, as a prop, a span field and a text style field, and it inherits. It turns on the font's `tnum` feature, so every digit takes the same width and a number that changes, such as a count, a clock or a price, keeps its width. A canvas cannot turn on a font feature, so the first time text asks for it, the font service adds the family's declared faces again under a second family name with `featureSettings: '"tnum"'`. That name goes in front of the family's stack in every font string, so measurement, Canvas2D and the WebGPU atlas use the same faces. It reaches only families declared with `useFonts`, and only fonts that have `tnum`. Other text keeps its own digit widths, as it does in CSS for a font without the feature.
- 622ffab: A surface's zoom draws its layers and tiles again less often while it moves and pauses, and sharp once it rests. Each pause of a zoom used to draw every frame on the board again, and every tile in view, at the exact scale it stopped at. While a zoom moves or pauses, layers and tiles are now kept at steps of a quarter octave, counted from a zoom of 1. A pause in the step they were kept at draws nothing. Zoomed out, a layer is shrunk from the larger pixels it already has rather than walked again, a first level of detail. Once the zoom has held still for 500 ms with the page no longer moving it, layers and tiles are drawn again at the scale itself, as sharp as before. The page samples a layer from its own pixels for a shrink of up to an eighth of an octave, rather than mixing in the next mipmap. On a board of 90 screens in Chromium, a 3 s zoom out walked 42 layers rather than 80 and shrank 66, and a zoom out and back in with pauses walked 291 rather than 468.

## 0.10.0

### Minor Changes

- d5baf99: The screen tools say they act as the person, and an application can mark a control an agent must not act on without the person's approval. `agentConfirm` on any element (a string is the question, `true` asks one written from the control's name, `false` lets a control inside a marked one through) puts an agent's `ui_press`, `ui_type` or acting `ui_key` on it, or on anything inside it, to the person first through the same `confirm` as a `@confirm` command, the app's own dialog included. The outline marks such a control `(asks the person first)`. A person's own clicks, and what is drawn and announced, are unchanged. `GessoRuntime.agentConfirmAt` answers which mark applies, and `uiSurface` takes `confirm`. New projects mark their Reset button.
- 497d734: `animateLayout` takes a tween by the design's names, as `motion()` does: `animateLayout({ duration: 'normal', easing: 'decelerate' })`, resolved by the motion where the node is drawn. A number is still milliseconds.
- ac4a8dd: Text that mixes directions is drawn in the order the Unicode Bidirectional Algorithm (UAX #9) gives it. A Latin product name inside a Hebrew sentence reads left to right, a number inside Arabic sits where an Arabic reader expects it, and runs do not break that: a phrase cut by a tag chip or a bold word stays in reading order. Each line is cut where its direction or its run changes, and Canvas2D and WebGPU draw the same pieces at the same x, each in its own direction, with run colours, backgrounds and underlines on the pieces they belong to. The caret, a click and a selection are measured on the same pieces, so a click near the end of `X572` inside Hebrew puts the caret after the `2`, and a selection across a direction change is as many boxes as it looks. Arrow keys stay logical. Embeddings, overrides, isolates (U+2066 to U+2069) and bracket pairs follow the algorithm. `PlacedTextRun` has a new `rtl` field, and `TextLinePlacement.runs` is now also present on a line of one style that mixes directions.
- 6a135b9: A `ctx.bounds()` cell listens to layout only while something subscribes to it: a binding, a `computed`, a `ctx.effect` or a `pipe`. A cell read only with `.value`, in a pointer handler, asks the layout for the box when it is read. Every layout listener costs a box read on every frame of every scroll, and a Calcwright worksheet with a bounds cell on each of a few hundred regions spent 3 to 5 ms of its worst scroll frames telling them. `UiModifierHost.onLayout` now returns a function that removes the listener before detach, which is what lets the cell stop.
- 0b322fb: Text follows the browser's text-size setting. A person who set their browser's text size to 20 rather than 16 gets every font size, line height and letter spacing in the application drawn a quarter larger, runs of a paragraph included, and the tree is laid out again at that size; before, a canvas app drew its written sizes whatever they had asked for. The shell reads the size `medium` resolves to, so a host page's own stylesheet cannot hide it, at start-up and whenever the window comes back to the front. It reaches the tree as `textScale`, an inherited environment value (`UiEnvironmentKeys.textScale`) the runtime writes on the root; `textScale={1}` on an element keeps its subtree at its written sizes, and `createApp({ textSize: 'fixed' })` or `createSyncApp(...).textSize('fixed')` turns it off. `ShellService.textScale` reports the scale, and `GessoRuntime.setTextScale` sets it.
- 2b8ff6d: Canvas2D draws only what changed. When the runtime reports which nodes a frame changed and no box moved, the renderer clears and draws again only the rectangles those nodes cover, and walks only the nodes that reach them. The rest of the canvas keeps the last frame's pixels. A caret blink, a hover tint or a focus ring now costs the walk and raster of one control, not the whole screen. In `pnpm bench:frame`, one node repainted in a 5,001-node tree with every row on screen went from 2.85 ms to 0.12 ms.

  The whole canvas is still drawn when the change is not local: the first frame, a resize or a new pixel ratio, a restored canvas, a font that loaded, any box that moved (a transform or sticky node included), a change on the root (a theme), a turn above the change, the inspector's overlay, a scroll above a lifted node, a lifted node drawn at a lift boundary, or damage over half the canvas. Anything drawn by the clock rather than by a property (a video, a picture stretched while its zoom moves, a caret) is drawn again where it was on the next frame.

  A fading scrollbar redraws only its thumbs. The runtime's fade timer no longer marks the root: it asks for a frame with the new `UiScheduler.repaint()`, which runs a frame though nothing is dirty, and the renderer draws again where it drew a thumb last frame. A container is marked once, when its bars have gone, and `LayoutEngine.scrollbarsShowing(now)` lists the containers whose bars are showing. A node lifted to the top layer (a shared element in flight, a dragged item) no longer forces whole frames: a partial frame draws the lifted nodes over what it redrew, and a change to a lifted node's ancestor redraws the lifted node where it is drawn.

  `Canvas2DRendererOptions.dirtyRects: false` turns this off. `Canvas2DRenderer.damageStats` counts whole and partial frames. WebGPU still draws every frame whole.

- 7539aa2: The keys that scroll a page no longer scroll it under an application that uses them. In a worker, the shell could not wait to hear whether Down was used, so with a menu open in an embedded app, Down moved the highlight and scrolled the page as well. The runtime now says ahead of time which of the arrows, Page Up and Down, Home, End and Space it will use at its focus, and the shell cancels those and no others. A key is claimed when a key handler from the focused node up is marked with it, when a role on that path owns it (a menu, a list, a grid, a tree, a slider, a tab list, a toolbar and others), or when the keyboard's own scroller would move a pane with it, only the way the pane has room to go. A key nothing will use still scrolls the page.

  `keymap` marks its handlers with their keys. `claimKeys(handler, keys)` marks one written by hand, `claimedKeysOf` reads a mark, `keysClaimedOnPath` works out the claims for a focus, `isScrollingKey` and `SCROLLING_KEYS` name the keys, and `UiKeyboardScroller.wouldScroll` says whether a key would move a pane without moving it. `GessoRuntime.onClaimedKeys` and `claimedKeys()` give the set, and the render worker posts it as a `claimedKeys` message.

- d883441: Waits that change something on their own run on the clock where they are drawn, so a design tool playing a screen slowed, paused or scrubbed sees a toast leave, a tooltip open and an exit's fallback end when its motion says they would.

  - `AnimationService.after(ms, fire, { clock })` and the modifier host's `after(ms, fire)` call `fire` once `ms` have passed on the clock, and return the way to call it off. On a slowed clock the wait is slowed; while it is paused it holds and asks for no frames; a seek past it fires it; on a settled clock it never fires, so a board's picture of an open toast stays open. Without a clock it is a plain timer, as before.
  - `AnimationDriver.after(ms, fire, clock)` is the wait itself, measured from the first frame after the call.
  - `Toast`'s `duration`, `Tooltip`'s `delay` (the component and the `tooltip()` modifier) and `Presence`'s `exitTimeout` use it. They used to count real time whatever the clock: at a quarter of the speed a toast left before its entrance had finished.

- 37ff089: The Menu key and Shift+F10 open a context menu. The keyboard controller sends the focused node the `ContextMenu` event a right-click sends, so `ContextMenus` and the `contextMenu` modifier answer both without asking which. With nothing focused, it asks the text node the canvas selection ends in. A key listener that calls `preventDefault()` takes the key. The event has no buttons and no modifiers, so Shift+F10 does not read as a Shift-click.

  The runtime opens the menu from under the caret in a field, and otherwise from the focused node's lower left, kept inside the canvas. `KeyboardControllerOptions.contextMenu` takes that point (`menuAt`) and the node to ask when nothing has focus (`unfocused`), `isContextMenuKey(key, modifiers)` says which keys ask, and `UiSelectionController.endNode` is the text node a selection ends in.

  The worker shell cancels both keys on the spot, as it cancels Tab, and the editing proxy's textarea and the semantics mirror hold the browser's menu back, so the browser's menu no longer opens over the app's.

  `ContextMenus` no longer shows a blank row between Paste and Select All, or between a link's items and a field's: the rule is drawn above the item that starts a group, and there is no empty item for the arrows to stop on.

- 4f5fff4: A Gesso app can be one panel of a page that is not Gesso's. `embedSurface(element, options)` from the new `gesso-framework/embed` entry mounts an app with the defaults a shared page needs: history in memory, so the page keeps its address bar; the title and the leave warning sent to `onTitle` and `onLeaveWarning`, so the page keeps its own; and Tab able to leave. `hostChannels` serves channels from the page's own thread, its state as their views and its callbacks as their commands, alone or in front of an application worker that serves the rest. The new `gesso-react` package is the same as a component and a hook: `<GessoSurface>` mounts and disposes the app with the component, and `useHostChannel` gives it a component's props and callbacks.

  Tab can leave an app at either end of its tab order. `createApp({ tabExit: true })` moves the page's focus to the control beside the host when Tab passes the app's last stop, or Shift+Tab its first, and Tab from the page lands on the app's first or last stop. It used to wrap inside the app, which in a page with other controls was a keyboard trap. A trap such as a dialog still wraps. `UiFocusManager.edgeExit` and `GessoRuntime.onTabExit` are the runtime's half. `createApp` also takes `onTitle` and `onLeaveWarning`, for any app whose page is not its own.

- aa5c02b: A frame that only scrolls no longer reads every flow layout listener (`measureFlow`, `onFlowLayout`). A scroll changes no node's place in the layout, but the notifier read each listener's record on every frame to find that only the scrolled list had changed: a few hundred reads a frame on a long Calcwright worksheet. `LayoutEngine.flowVersion` now changes with every record box written, shifted, made or dropped, and `LayoutEngine.takeScrolled` names the containers whose offset changed. When the version is the one of the last walk, `LayoutNotifier.notify` reads only those containers and the nodes given their first listener since.
- 38a7c25: A text field can ask for a phone keyboard and for spellchecking. `EditableText` takes `inputMode` (`'numeric'`, `'decimal'`, `'email'`, `'tel'`, `'url'`, `'search'`) and `spellCheck`, and the shell's editing proxy sets `inputmode`, `spellcheck` and `autocorrect` from them while the field has focus; they were always off before. `TextInput` and `TextArea` take both, and spellchecking is on by default in a `TextArea`, which is for prose, and off in a `TextInput`. `NumberInput` asks for the decimal pad when its `min` is zero or more (iOS's has no minus sign), and `RichTextEditor` spellchecks its text but not its code blocks. A `secret` field is never spellchecked.
- eaa88b3: `InspectionService.capture(node, scale)` gives a node as the window last drew it, as a PNG, at its box as drawn. A design tool's agent takes pictures of a live frame with it at moments it chose, such as a prototype's motion seeked along a held clock. Only a Canvas2D window is read back; otherwise it says why, as text. `LayoutEngine.drawnBox(node)` is the box it cuts: through the node's own transform as well as those above it, so a frame scaled to fit is taken at the size it is drawn.
- 47b87fd: `ScrollService.keepInPlace(node, { at, for })` holds a node, or a point in it, where it is on screen through the layout change you are about to make. After the next layout the scroll containers above it scroll by however far the layout moved it, on both axes, innermost first, as far as they can. The runtime already did this for the focused node, vertically; this is the same for any node and any change. In Calcwright, a click that opens a drawing folds the palette and opens the inspector, and the shape under the pointer moved 340 px away; held, it stays under the pointer. `for` keeps holding through a change animated over several frames, and the call returns a function that lets go early. `LayoutEngine.screenPoint` and `holdAdjustments` are what it is built on.
- 38a7c25: Scroll containers scroll from the keyboard. The arrow keys move the container around the focused node by 40 px, Page Up and Page Down and Space (Shift+Space back) by its height less an eighth, and Home and End to its ends; with nothing focused they move the largest container on screen, as a browser moves the document. A nested container at its end hands the key to the one around it. It is the last default a key gets, so a component that binds the same keys, a focused field moving its caret, and Space pressing a focused button are all unaffected, and a key held with Ctrl, Alt or Meta is left to the shortcut it is. Before this a keyboard-only reader could not get past the first screen of a pane that was not a list. `UiKeyboardScroller` is the default, passed as `scroll` to `UiKeyboardController`.
- 38a7c25: The WebGPU renderer and the default video decoder are loaded when they are first needed instead of with every render worker. Canvas2D is the default renderer, and an app with no `Video` never decodes one, but both were in every worker's bundle: the playground's sign-in worker goes from 205 kB to 184 kB gzipped. They are new entries, `gesso-core/webgpu` and `gesso-core/video`, which the runtime imports with `import()`. The root `gesso-core` entry still exports the same names. Nothing changes for an app: a runtime drawing with WebGPU reports `pending` until the module and the device are both ready, as it already did while it waited for the device.
- 8d8fc32: `keyframes([...])` takes a motion through several stops over one duration: a press that overshoots and settles, a notice that nudges, a badge that pulses.

  - `motion({ state: keyframes([{ at: 0, scale: 1 }, { at: 0.4, scale: 1.15 }, { at: 1, scale: 1 }]), duration: 'slow' })`. Each stop is a motion state at `at` (0 to 1); a stop's `easing` is the curve to the next. A channel with no stop at 0 starts where it is, one with no stop at 1 ends at rest. `{ repeat: true }` loops it while it is the state.
  - Each channel runs as a `UiKeyframes` animation on the driver, on the clock where it is drawn, so slowed play, scrubbing (`holding` and `seek`), `endsOn` and a settled board work as they do for any tween. The modifier host has `keyframes(cell, stops, options)`.
  - The inspection report gives a keyframed motion's stops as written, `keyframes: [{ at, ...channels, easing? }]` and `repeat`, for a handoff to write as `@keyframes`, both when the state is written as keyframes and when a bound state gives them (`motionKeyframesPlaying(args)` in `gesso-core` says which a modifier is playing).

- 4102960: `stagger(index, { each })` gives a list that enters one row after another, in the design's own names.

  - `motion({ delay: stagger(i, { each: 'fast' }) })` waits `i` times the vocabulary's `fast` where the row is drawn, so a design that changes `fast` changes its lists with it. `start` is how long the first row waits; `limit` is the last index that waits its turn.
  - A motion's `delay` also takes a duration name, `delay: 'fast'`. `delayIn(motion, delay)` resolves either to milliseconds.
  - The inspection report says a staggered row's turn as written, `stagger: { index, each, start?, limit? }`, and a named delay as its name, for a handoff to write as `transition-delay`.

- c143005: `tokens_view` gives the motion as well as the theme: each duration in milliseconds, each curve as CSS, and each spring with how long it takes to settle and its move as a CSS `linear()` curve. `find` takes a `duration` in milliseconds and names the nearest. A design editor gives the motion it designs in as `motion` beside its themes (`renderThemesWith`). `springCurve(spec)` in `gesso-core` gives a spring's settle time and curve for code that has no springs.
- 6b7673e: `createApp({ opaqueCanvas: true })`, and `.opaqueCanvas()` on `createSyncApp`, ask for the canvas's 2D context opaque, so the browser may draw its text with subpixel (LCD) antialiasing, as it draws a page's text on Windows and Linux. A browser draws subpixel text into a 2D canvas only when the canvas is opaque: measured in Chrome on Linux, the same line had 1,539 colour-fringed pixels as page text and on an opaque canvas, in a worker too, and none on a see-through one. Off by default, because what the application does not paint is then black, and because on an opaque surface Canvas2D draws text every frame instead of copying it from the see-through canvases it keeps text and scrolled content in, whose copies would be grayscale. Text in an opacity group or a `rasterize` subtree, and all WebGPU text, stays grayscale. `CanvasSurface` and `createCanvasSurface` take `{ opaque }`; on an opaque surface `Canvas2DRendererOptions.textCache` and `scrollLayers` default to false.
- 45bf642: `overflowAnchor: 'none'`, as in CSS: a layout that moves the focused node leaves its scroll container's offset alone, so a node that keeps what it draws still by itself (a canvas that grows up or left) is not scrolled away. Set it on the focused node, a node above it, or the scroll container. `'auto'`, the default, keeps today's behavior, and `ScrollService.keepInPlace` holds are not affected.
- 4facdb3: The motion report says how an overlay panel leaves. `motion()` takes `exit` and `leavesAfter`, for the report only, and `inspectNode(node).motion` carries them. A Popover or Menu reports its exit, and a Toast also reports its duration as `leavesAfter`, so a design tool that draws the panel open can still hand off how it goes.
- 5875372: A painted node's picture is made at the scale it lands at, the device pixel ratio times any zoom above it, instead of at the device pixel ratio alone. Text, lines and plots drawn with `paint` stay sharp under a zoom: in Calcwright, math and drawings at 300% on a 2x display had been a 2x bitmap stretched three times. While the scale moves (a pinch, a zoom animation, a morph), the picture it has is stretched as before; once the scale has held for 120 ms it is made again, a frame's worth at a time, and the renderer asks for that frame through `nextRepaint`. A picture that would be larger than the surface or 4 million pixels at its zoom is replayed from its recording onto each frame instead of kept. Bitmaps above the device scale together hold at most one surface's worth of pixels (at least 32 MB), and the ones drawn longest ago are let go first. At 100% nothing changes. `PaintBox.scale` now includes the zoom, so a `1 / scale` hairline stays one device pixel. `PaintPictureCache.draw` takes the frame's clock and returns whether it drew a stretched picture; it has `beginFrame`, `endFrame`, `nextRepaint` and `zoomedMemory`. WebGPU still makes pictures at the device scale.
- 2d8fef8: Both renderers keep each node's resolved paint state until something it was resolved from changes, instead of resolving every visible node's forty-odd style properties on every frame. A node's state is keyed by its `propertyVersion` and its environment, which hold everything it inherits and the theme; an editable field is still resolved each time, since its text lives in its model, and a paragraph's selection and find matches are read on every call. On the frame benchmark's 5,001 nodes, resolving every node goes from 4.07 ms to 0.22 ms when nothing changed, and the Canvas2D walk with nothing culled from 7.14 ms to 3.18 ms. `paintStateOf(node)` is exported for anything else that reads a node's paint.
- 285463b: `paintTextMetrics(value, style)` measures a line of painted text anywhere: in a painter, in a render worker, or in code that paints nothing, such as laying labels out or hit-testing them. It gives the width and the font's ascent and descent, in the font `PaintSurface.text` draws with, so a plate behind a label fits it and the label centres on it. `measurePaintText` is the width alone. Both were internal; Calcwright sized the pill beside a drag at 5.7 px a character, and Mockz at 6.4. A new docs page, Painting your own content, covers the paint prop, the surface, `inputs` and measuring.
- 9591cee: Pictures are made ahead of a scroll. After each frame, in the gap before the next, the runtime has the Canvas2D renderer record and rasterise the `paint` nodes within a screen of the view that have not been drawn yet, nearest first, for at most 4 ms a turn (`UiRenderer.prepareAhead`, `PaintPictureCache.prepare`). The frame a plot or a drawing scrolls into view in then copies a bitmap instead of running its painter, which on a long Calcwright worksheet was 1.5 to 2.5 ms of each such frame. `LayoutEngine.allPaintNodes` lists the laid-out `paint` nodes, and `LayoutReader` gains the optional `allPaintNodes` and `screenBox` a renderer reads them through.
- 572d56b: A scroll layer for a container that scrolls vertically is taller than the viewport by a band above and below it, each a quarter of the viewport's height (`SCROLL_LAYER_OVERSCAN`). The bands are painted between frames, in `Canvas2DRenderer.prepareAhead`, a few rows a walk, on the side the last scroll was heading first. A frame copies only the viewport onto the surface, so a scroll whose strip a band already holds paints nothing. Before, each frame painted the strip it uncovered: 55 to 65 ms over a scroll down a long Calcwright sheet, most of it text drawn and pictures copied the first time each came into view. Now that is 0 to 1.3 ms, and the render time of the pass went from 190–237 ms to 119–129 ms. The new `Canvas2DRendererOptions.scrollLayerOverscan` sets the band height; 0 gives a layer no bands.
- 299d929: Scroll layers are built ahead of a container's first scroll. A container got a layer only after scrolling for `SCROLL_LAYER_SETTLE_FRAMES` frames running, so the first frames of its first scroll drew its whole viewport directly and then drew it again into the new layer: 4 to 8 ms each on a long Calcwright sheet, where later frames of a scroll take 1 or 2. Now `Canvas2DRenderer.prepareAhead`, in the gap after a frame, builds the layer of each scroll container that frame drew directly and that has something to scroll, largest first, while the layers waiting together cover no more than the surface. The first scroll then copies the layer and paints only the strip it exposed. A container whose layers built ahead are dropped unused three times gets no more until a scroll has used a layer there. The runtime now asks for the turn after every frame, not only when the tree has `paint` nodes.
- 79a5d77: A selection dragged to the edge of a scrolling pane, or past it, scrolls the pane, and keeps scrolling and growing while the pointer is held still there, as a browser does past the bottom of a page; before, the pane stayed put and text beyond it could not be reached in one drag. The speed grows with how far into the 24-pixel edge band or past the edge the pointer is, and a pane already at its end hands the scroll to the one around it. It works for canvas text and for a drag inside a text field. `UiSelectionAutoScroller` is the part in `gesso-core`, and `UiPointerController` reports the drag through `selectionDrag`.
- 3376865: A screen reader's command for a menu opens the node's context menu. VoiceOver's VO+Shift+M asks the element it is on for its menu, and the browser hands the page that request as a `contextmenu` event, which the semantics mirror held back and dropped. The mirror now sends a new `showMenu` semantics action for the element's node, and the runtime dispatches the `ContextMenu` event the Menu key sends, from under a field's caret or the node's lower left, without moving focus. A `contextmenu` that arrives within a second of the Menu key or Shift+F10 is the browser following the key, which has already asked, and is not sent again. `UiSemanticsAction.action` takes `'showMenu'`.
- d2f22d3: A design tool's scrubber runs springs back, and knows how far to reach.

  - On a holding `UiClock`, a spring moved back is worked out again from its start, so it runs back the way it came and forward again to the same values; moved ahead, it follows all the way there rather than 64 ms a frame. It used to hold at its end.
  - Moved back into an animation's delay on a holding clock, a tween or spring shows where it starts, not where it had got to.
  - `AnimationDriver.endsOn(clock)` and `AnimationService.endsOn(clock)` say when the last animation running on a clock ends, in its time: delays and springs included (a spring's time to rest is worked through once), repeating ones left out. Every animation gains `totalMs` and `endsAt(now)`.

- 6d7e31b: `swipeToDismiss` lets a person swipe an element away, and `Drawer` and `Toast` take it as a prop.

  - `swipeToDismiss({ direction, onDismiss })` is built on `draggable`. Past `distance` (half the element's size) or flicked faster than `velocity` (500 px/s), the element leaves by its edge on the clock where it is drawn and `onDismiss` is told; returning `false` keeps it, and it springs back. Short of both, a `spring` brings it back from the release velocity. `fade` fades it as it goes; `onSwipe` hears the distance. It moves the element through a motion layer of its own, so it composes with `motion`.
  - `Drawer`'s `swipeToDismiss` closes it with a swipe towards its edge, the dim following, as Escape would. `Toast`'s flicks it away towards the side it is pinned to, fading. Both are off by default and only while `dismissible`.
  - The inspection report gives a `swipeToDismiss` modifier as `{ kind: 'swipeToDismiss', direction, distance?, velocity?, fade? }` and its timing.

- d5cae5f: `AnimationService.waitsOn(clock)` says when the last wait on a clock (`after`) is due, as `endsOn` says when its last animation ends. A design tool's filmstrip reaches a toast's exit with it. A wait asked for with `after(ms, fire, { clock, fallback: true })`, an exit's safety net, is left out; Presence's and the overlays' own exit fallbacks are asked for that way.
- 7339450: WebGPU draws a frame in part, as Canvas2D does. It now draws every frame into a texture it keeps and copies that to the screen, so a frame the runtime vouched for, in which no box moved, clears and draws only the rectangles its changes cover: a caret blink, a hover tint or a fading scrollbar costs one control, not the screen. The build is culled to those rectangles and every draw is cut to them; changes far apart are drawn in separate builds. A frame with nothing to draw does not touch the swap chain at all. The fallbacks to a whole frame are Canvas2D's, from the same `FrameDamage`, which moved out of `canvas2d/` to be shared. `WebGPURendererOptions.dirtyRects: false` turns it off, and `WebGPURenderer.damageStats` counts whole and partial frames.

  One node repainted in the 5,001-node bench, all on screen: 6.29 ms to 0.12 ms of CPU time per frame.

### Patch Changes

- a978fa8: A frame that adds or removes nodes is now drawn in part. A tooltip, a menu or a select list that opens or closes used to draw the whole surface. `LayoutEngine.takeMoves` now also describes three more changes. A node laid out for the first time is drawn where it is. A node taken out of the tree is drawn over where it was, through the parent it was taken from: `UiGraph.setNodeRemovedListener` passes that parent, and `LayoutEngine.detachNode` takes it. A node whose own layout changed, such as a clip let go, is drawn over its whole extent as it was. A node whose only change is its children is not drawn as itself: each child added, removed or reordered is drawn on its own, so an overlay layer the size of the surface no longer counts as damage.
- 11adb0b: Agents now hear about errors and can look at the window.

  In a render-worker app, every agent tool's answer ends with a line naming the errors the app hit since that MCP session's last call: the newest three kinds, the same error counted once with how many times it came, each with the first source line outside Gesso and Vite, and how many more. A new session hears about the errors since the last call of any session, so a client that opens a session per call still hears them. An error the answer already names is left out. `AgentNoteCall` has the answer's `answer` text. `renderRoot(App).useAgentNote(note)` replaces that line with the app's own, and `gesso-framework/agent` exports `errorNote`, `notedSurface` and the `AgentNote`, `AgentNoteCall` and `NotedError` types to build one. `ApplicationAgentParts` takes an optional `note`.

  An element's prop that is not known, or not valid, now says where the element is written when the element has a source (as compiled for development): `The element is written at src/Chip.tsx:12:5.`

  The new `ui_screenshot` tool answers with a PNG of the window, of one control's area (by ref, or role and name), or of a region, at a scale. `GessoRuntime.capture(area, scale)` draws it from the Canvas 2D renderer, and `UiHost` has an optional `capture`. Other renderers answer that the app does not let agents look.

  Refs are now the same for every MCP session of an app, so a ref read in one call still names its control from a new session. A ref the app never gave out is refused with that said, and a ref whose control is gone says so; neither falls to another control.

  The first answer after an action, with nothing read before it and no dialog or menu open, is the area the acted control is in (its nearest group, toolbar, form, list or other landmark, else the controls beside it) instead of the whole window.

- 009bcd1: The renderer's work ahead keeps to its deadline on large scenes. The search for pictures about to scroll into view continues where it stopped on the next turn, instead of walking every paint node at once. A kept subtree drawn ahead is drawn in bands of rows, a band a turn, each band culled to its rows, and the cache puts it in use once the last band is drawn; a change to the subtree starts it again from the top, and a frame that draws it first lets the bands go.
- e7e0e70: New `backdropBlur` prop: what is behind a node is blurred inside the node's box, as CSS's `backdrop-filter: blur()` does, for frosted panels and bars. `blur` still blurs the node itself. Canvas2D draws it where the context supports `filter`. WebGPU, and Canvas2D inside an opacity group, a scroll layer or a raster, draw the node without the blur.
- e4618c1: A frame where only a leaf was laid out again, and no box moved, is now drawn in part. Before, any layout pass counted as moving a box, so a label whose text changed in a box of the same size drew the whole surface. The layout engine still counts a pass as a move when a node with children, a sticky node or an anchored node was laid out, because those can change what is drawn without writing a box.

  The video controls' time label keeps one width while the clip plays. A canvas cannot ask for tabular figures, and in `system-ui` on macOS the label was up to 6 px narrower or wider from one second to the next, which moved the volume and fullscreen buttons. The label's width is now held by hidden copies of it written with each digit, so the clock ticks without moving anything, and a playing clip draws no whole frames.

- e7e0e70: A project can now add its own colour tokens to a theme. Declare them on `UiColorExtensions`, as you already do for `UiTypographyExtensions` and `UiShapeExtensions`, and a theme's `colors` accepts them, every colour prop takes the name, and dark and high-contrast themes resolve and adjust them like the built-in ones. `UiTheme.colors`, `typography` and `shapes` are now typed `UiThemeColors`, `UiThemeTypography` and `UiThemeShapes`, which include the declared extensions. `UiThemeTouch.typography` now accepts extension text styles too, where it used to reject them. New exports: `UiColorExtensions`, `UiColorName`, `UiThemeColors`, `UiThemeTypography`, `UiThemeShapes` and `isColorName`.
- bed37d1: Colours written as `hsl()`, `oklch()`, `oklab()`, `color(display-p3 …)` and `color(srgb …)` now paint, as do `rgb()` and `hsl()` in CSS's space-and-slash syntax (`rgb(255 0 0 / 50%)`); before, each painted nothing and warned. The canvas draws in sRGB, so a Display P3 or OKLCH colour outside it is converted and clipped to the nearest sRGB colour. The WebGPU backend now parses colours with the same function as everything else; its own parser read an eight-digit hex as AARRGGBB rather than RRGGBBAA, which went unseen only because it was never handed one.
- 9c63d9a: Edges are sharp at every display scale. Layout keeps its fractions, as Chrome's does, but backgrounds, borders and clips are now painted on whole device pixels, as Chrome paints them: a box at 10.4 had a soft edge, a 1px border at 1.5x covered two half-strength pixels, and boxes that met at a fractional edge left a faint seam. Both renderers snap through the same rule, and only under a plain translation, so a node scaling or turning is left where it is. The canvas's backing store is also sized from the browser's `device-pixel-content-box` where it reports one (Chrome, Firefox), so a canvas at a fractional position or on a 125% or 150% display is no longer resampled as a whole by a pixel; the logical size is nudged by under a device pixel to match.
- e7e0e70: A one-line editable text no longer wraps. Its text and its placeholder stay on one line, as an input does, and scroll sideways when they are too long. A `multiline` editable still wraps, and a `textWrap` set on the node wins over both.
- 730bbec: A frame rebuilds the environments of nested dirty providers in one walk. A node whose environment changed and that lies under another such node is rebuilt by that node's walk, as every node beneath it is, down to a held one. A mock mounting on a board marked each of its nested providers, and each one walked the whole mock again: five walks of four thousand nodes in one frame, where one does.
- af8a271: `engine.explain(node)` no longer throws for a node whose declared value holds a live subscription. A toast or popover, whose `provide` `overlayEnvironment` overrides, made an inspection fail with "Converting circular structure to JSON". A stream the element declared is said as "a bound value", and a value JSON cannot print is said as what it is ("3 values").
- e7e0e70: New `hitSlop` prop: a pointer that lands this far outside a node's box still hits the node, so a small icon button can have a target the size of a finger without a larger box. It takes a number for every side or `{ top, right, bottom, left }`. It applies to pointer, wheel and selection input in both renderers and to devtools hit stacks. A clipping node takes hits in its slop itself, not its children.
- e7e0e70: An `Image` whose `src` has no value, such as a stream that starts at `undefined` or an empty string, now draws nothing and reports `failed` instead of throwing. It loads as soon as the source gets a value.
- 38a7c25: Pictures and icons are sharper. The copy of an image kept at the size it is drawn is now resampled at high quality instead of the browser's default low setting, which skipped source pixels once an image was shrunk to less than half its size, so a photo made into a thumbnail shimmered and its edges stair-stepped; the copy is made once per size, so the better filter costs nothing per frame. Icons are rasterised at the display's real pixel ratio instead of always at 2x, so they are no longer resampled, and soft, on 1.25x, 1.5x and 3x screens, and they are drawn again when a window moves to a screen with another ratio. `IconRasterizer` takes `setScale`, `pixelScale` and `onScaleChange`, and `IconSpec` an optional `scale`; a rasteriser an application supplies keeps the scale it was built with.
- a437a6e: A box on a surface that only moves, scales or fades `rasterize` subtrees no longer paints its tiles again on every frame. A box that paints nothing itself and holds only layers now moves them as layers do: the page places the pictures it already holds, and the tiles under the box are painted once, on the first frame it holds still. Before, the board's names in a design tool, each a box scaling a kept picture, painted the tiles under them and sent them to the page on every step of an ease, and a step took longer than a frame.

  A transform under a surface's content now sends the boxes a pointer can land on again only for the `surfaceHover` subtrees under it, not for every one on the surface. A name scaled beside a frame sent the boxes of every mock on the board again.

  A layer now carries the opacity of the boxes above it. `SurfaceLayerUpdate.opacity` says how opaque the page draws the layer, and `SurfaceHost` applies it, so a fade on a box above a kept picture is a number sent to the page, not the picture drawn again. A layer under a box faded to nothing, or hidden, is sent at no opacity. Before, the page drew a layer at full opacity whatever the boxes above it said.

- ab94f67: A loop keeps going after its page has been hidden. A hidden page lands its animations on their targets, so that an entrance is not frozen at its first value, and it landed a loop (`repeat: true`) too. A landed loop is finished, and nothing started it again when the page was shown: a `Skeleton` shimmer, or any loop a screen made with the default `snap` policy, stood still for good after one tab switch or hidden window. `AnimationDriver` now keeps a loop while the page is hidden, held where it is (a hidden page runs no ticks), and carries it on when the page is shown. A loop started while the page is hidden is kept and begins then. Reduced motion still lands a loop. Found in Mockz, where a loading shimmer in Play stopped after the window was hidden.
- f7290b4: A frame where a box moved is now drawn where the box was and where it is, instead of whole. `LayoutEngine.takeMoves` returns what moved since the last frame and where each node was drawn: a box written, a subtree shifted, a sticky node shifted, a transform changed, or a shadow that now reaches less far. The runtime hands this to the renderer as `RenderChanges.moved`. When something moved that it does not describe, such as a full layout or a node added or removed, the frame is still drawn whole. A turned or flipped node is now placed by the box that holds its corners, where before it made the frame whole. Where each lifted node was drawn is noted at the end of every frame, so a scroll, a transform or a move that carries one elsewhere draws over its old place too. Two kinds of frame benefit most: an endless transform animation, such as a spinner or a pulse, no longer draws the whole surface every frame, and neither does text that changes width. A shadow that shrinks also no longer leaves its old edge on the surface.
- c2eca7b: Popover, Menu and Toast enter and leave with motion of their own, and a Dialog leaves the way it came, on the clock where they are drawn.

  - `Popover` and `Menu` fade and grow a little out of their anchor's side, and leave the same way. `Toast` fades in rising 8 pixels, and leaves the same way. Each takes `enter` and `exit` (a motion state, or `null` for none), read when it opens and closes. A panel stays in the overlay layer until its exit has played; opened again on its way out, it turns round where it stands. A press on a menu's backdrop still closes it at once.
  - `Dialog` fades and shrinks out after Escape, its close button or `open` going false, and reports `onClose` once it has gone. A press on the backdrop still closes it at once.
  - On a settled clock (a design tool's board) every panel is drawn open at rest and goes at once; under reduced motion it comes and goes at once.
  - The default fades start from an opacity of 0.001, not 0: the focus manager treats a node at opacity 0 as inert, and a panel has to take focus on the frame it opens.
  - `motion()` set to a state and back before a frame had passed no longer ends at the first state: the way back cancels what was still driving a channel away.

- a1b5bb6: Canvas2D draws a changed `Paint` picture with the same line and paint settings as its bitmap. On a frame where a picture changes, the renderer draws its recording directly onto the frame. Before, that drawing used the settings that earlier drawing left on the frame: the color, line width, cap, join, miter limit and dash of the last border or ring. A bitmap starts from canvas defaults. So a painter that did not set these values drew one way on the frames where it changed and another way a few frames later, when it became a bitmap. Now the direct drawing starts from the canvas defaults too. Opacity, a filter and the transform still apply, as they do to the bitmap. WebGPU always draws the bitmap and does not change.
- a052a58: `ParagraphTextMeasurer.layout` hands out a paragraph laid out at the same width with `exactWidth` the other way, when no word is wider than that width. Layout asks for wrapped text at the width its box may take and paint at the width the box took, which is the same number, so every wrapped field was laid out twice: once in layout and again in the frame that first drew it. On a long Calcwright sheet that was 5 ms of paragraph layout over a scroll down, inside the frames that drew each field as it came into view.
- 9c63d9a: Corners that differ are drawn as asked. A `borderRadius` of `{ topLeft: 8, topRight: 8, bottomRight: 0, bottomLeft: 0 }` rounded all four corners at 8 in both renderers, because each drew the largest corner at all four; now each corner has its own radius in the background, the border, the clip a rounded `overflow: 'hidden'` makes, shadows, and focus rings and other decorations. Corners that do not fit are scaled down together as CSS scales them. The WebGPU instance and clip layouts grow by four radii to carry them. `fitBorderRadius`, `offsetBorderRadius` and `borderRadiusIsUniform` are exported, and a `DecorationRect` carries its `corners`.
- b3ac274: `renderFrame` takes `pace: 'fast'` and `output: 'bitmap'`, for a worker that draws many frames one after another. A fast frame does not sleep 16 ms between frames: it goes on once the thread's other tasks have run, and while only pictures are on their way it sleeps until one lands. With `output: 'bitmap'` the frame hands back its pixels as an `ImageBitmap` in `bitmap` and skips the PNG encode. `nextMediaLoad()` in `gesso-core` settles when the next picture in the thread lands.
- a04c524: Revealing a node, a caret or a focused field, and holding the focused node in place, go by where it is drawn under a `transform`, not where it is laid out. A scroll container whose content is drawn zoomed (a page of paper laid out at full size and scaled by 2, in a box as big as the zoomed page) compared the caret's record, at zoom 1, with an offset in the zoomed space: the caret of a field low on the page was found above the view, and the first key typed sent the view to half the field's depth. `LayoutEngine.revealAdjustments`, `scrollAnchor` and `anchorAdjustment` now carry the target through each transform between it and its container, as `screenBox` does. A tree with no transform is unchanged. Found in Calcwright, where typing in a new plot zoomed in low on a page jumped the view up the page.
- 02bbb11: A virtual list or grid that scrolls now draws only its own viewport, not the whole surface. On a scroll, rows leave at one end and arrive, recycled, at the other, and each box that moved made the frame whole. A box that moves, or a node that is added or removed, inside a scroll container that scrolled on the same frame now stays within that container's clip, which the frame draws again anyway. A lifted or anchored node is drawn outside every clip, so it still counts as a move. A lifted node that was drawn last frame and is gone now makes the frame whole. Two smaller fixes come with it. A fragment that changed is placed by its nearest ancestor with a box, where before it made the frame whole. And a damaged rectangle that holds others already listed takes their place, so a frame that listed a grid's cells before the grid no longer counted their area twice.
- 2128582: A frame drawn in part no longer drops a scroll layer it did not reach because something inside the container changed off screen. It keeps the layer and carries the changes to the next frame that uses it, which paints them as damage. Before, a Calcwright edit whose results lay off screen dropped the sheet's layer, so its bands were lost and the layer had to be built again. A layer is still dropped when the container's own look changes while unreached (most likely it was hidden), when it carries more than 512 changed nodes, and on a whole frame that does not use it. A layer whose container is drawn inside another layer's walk is now dropped at once, since it could never be copied.
- 87d5994: Canvas2D repaints less of a scroll layer when the scroll container has one child that holds the rest. A lazy grid (`DataTable`) puts its header, spacers and rows in one Grid. Before, the layer's damage used the container's children, so a change in any row or in the header repainted the whole layer. Now the damage uses the children of such a child, so only the changed rows are repainted. A change to that child's own paint still repaints all of it. A child that scrolls, has a transform or is sticky is not looked through.

  A change inside a sticky node is now also repainted where the node is drawn. Before, a scroll layer used only the node's layout box. When a table's header was stuck at the top, that box was above the viewport, so a change in the header was not repainted. In `DataGrid` this left the header text different from a whole frame.

- 54db07c: Canvas2D paints a scroll layer at most once in a frame. A partial frame walks the tree once for each group of changed rectangles, and each walk that crosses a scroll container reaches its layer. Before, each of these walks painted the changed items into the layer again. In a data table, a change in the header while the scrollbar faded painted the whole layer once for each walk. In Chrome, the grid's rounded corner also showed antialiased pixels up to 3 levels different from a whole frame. Now only the first walk paints the layer, and the other walks copy it. The corner pixels are the same as in a whole frame.
- 4c8b8b3: `LayoutEngine.nextScrollbarChange` and `scrollbarsShowing`, asked after every frame, look only through the scroll containers and fields whose scrollbars were shown, not every field: on a long Calcwright sheet that was up to 1.4 ms of the first frame of a scroll. `Canvas2DRenderer.prepareAhead` looks at a `paint` node more than three screens from the view only every fourth turn, which halves the time it spends finding what to make (40 to 22 ms over a scroll down that sheet).
- 2bfb9b6: Two kinds of frame that drew the whole surface now draw only what changed.

  A list with a sticky header drew every scrolled frame whole, because a sticky node that shifts counted as a moved box. A shift inside a scroll container that scrolled on the same frame is now held in that container's clip, which the frame draws again anyway, so these frames are drawn in part. A shift for any other reason still counts as a move.

  A pointer moving along a scroll container's scrollbar marked the container for repaint on every move, which for a grid that fills the surface drew all of it again each time. `LayoutEngine.revealScrollbars` now returns whether the bars change how they look, because they were hidden or fading, and the runtime repaints only then.

- fd02f4f: Pictures and decorations are painted on whole device pixels, as backgrounds, borders and clips already were. A picture at a fractional position was resampled across two pixels at each edge, so one shown at its own size still blurred, and its rounded clip sat a fraction away from the background it lies on. A decoration ring next to a crisp border straddled two pixels, and its band at 1.5x was one and a half device pixels. Both renderers now snap a picture's fitted rectangle, its clip, and a decoration's box through the same rule, and round a ring's band down to whole device pixels, never below one. As before, a node under its own scale or turn is left where layout put it.
- bda8608: Canvas2D draws a border or a decoration stroke with square corners when it has no corner radius, as CSS and the WebGPU renderer draw it. Before, all of these strokes used round joins. This cut each outer corner by half the line width and left the corner pixel partly covered. Chrome's GPU canvas can cover that pixel differently the first time a stroke is drawn than later. So in `DataGrid`, the corner of a selected cell's outline was painted into a scroll layer on the frame the selection changed, and it stayed up to 17 levels different from a whole frame. A border with a radius still uses round joins.
- 7d45c5d: Canvas2D draws text again on the frame where it stops being drawn directly. The text cache draws text that changes on most frames directly, then copies it from its own canvas once the text is still. Over a painted background, a copy can be one level lighter or darker per channel in the glyph edges, because the cache's canvas is transparent and keeps its pixels premultiplied and rounded to 8 bits. A partial frame or a scroll layer kept the direct pixels, and a whole frame drew the copy, so the two did not agree. Now the frame where direct drawing ends counts that text as repainted, so the screen shows what a whole frame shows. This costs one more draw of the text and never adds a frame. `TextRasterCache.beginFrame` now returns the nodes whose direct drawing ends on that frame.
- 361f04e: The text cache compares what a piece of text was drawn with field by field, rather than building a font string, a style string and a colour string for every piece of text on every frame, and it checks that once a draw rather than twice. That was half of what a scroll allocated: 103 MB to 55 MB over one pass down a long Calcwright worksheet.
- 1307e17: Text that can be selected shows the I-beam under the pointer, as a paragraph does in a browser, unless a box around it sets a cursor of its own; before, only an editable did. `DatePicker` starts its weeks on the day the platform's locale does, Sunday in the US and Canada and Monday in most of Europe, where it always started on Monday; `weekStart` still overrides it, and `localeWeekStart(locale)` is exported.
- 5f15884: The Canvas2D text measurer's width cache keeps the widths a screen is using. It held 8,192 widths and emptied itself completely when full, so a screen with more distinct runs than that (a long document, a table of thousands of cells) threw away the widths it was drawing with and measured them all again. It is now two generations of 4,096: a width found in the older one is carried forward, so one in use survives every turnover and one unused for a whole generation is dropped, in the same memory.
- 135076f: The controls on a video with sound now drive the sound. A `VideoClock` can have `play`, `pause` and `seek`, and when it has them the transport sends those calls to the clock instead of changing only the picture. `audioClock` has all three and sends them to `AudioService`. It keeps to its own source: a pause or a seek does not touch another source's playback, and a play on a clip whose sound was replaced loads it again from where the picture stopped. A play starts the picture only when the clock says it is running, so a sound that the browser blocks does not leave a silent clip running. A clock that starts after the clip has loaded now starts the picture; before, the picture stayed on its first frame. At its end, a clip on a clock holds its last frame and does not loop alone in silence.
- 3fd5492: A video on a clock now stays with it while it plays. Before, the picture ran on its own tween and met the clock only when it started, stopped, seeked or changed rate, so over a long clip it moved away from the sound. Now each frame the picture presents is checked against the clock, and when the two are more than 80 ms apart the picture goes back to the clock. A gap of more than half the clip is a lap, not a drift, and is left alone. `audioClock` now runs on between the positions `AudioService` writes ten times a second, up to 150 ms past the last one, so the picture checks against a smooth position and not a stepped one.

  Audio requests made before a runtime has an audio listener now reach the first listener. A render worker installs its listener after the first render, so a component that loaded a track in its body sent the request nowhere. Up to 32 requests are held. A headless runtime that never listens still plays nothing.

- 49e5bb9: The rate, the loop and the volume of a video with sound now reach the sound. A `VideoClock` can have `setRate`, `setLoop` and `setVolume`. The clip gives them to the clock when it is ready and again each time the transport changes one. On a clock with `setLoop` the clip loops with its sound; on a clock without it the clip holds its last frame at the end. `audioClock` has all three and gives them to `AudioService` while its source is the one loaded, and again each time that source is loaded.

  `AudioService` has `setRate` and `setLoop`, and `AudioState` has `rate`. The shell sends the element's rate in each sample, and the position moves on at that rate between samples. A `load` puts the rate back to 1 and the loop off, as a new source on an element does, and the load request now goes to the shell before the state changes, so a subscriber that answers the new source reaches the shell after it. `AudioRequest` has `rate` and `loop`, and `AudioElementLike` has `playbackRate` and `loop`.

  `Video` draws its volume control when its `clock` has `setVolume`, as well as when it has `onVolume`.

- e7e0e70: Two new environment keys. `UiEnvironmentKeys.viewportSize` is the size of the whole surface, a `UiContainerSizeSource` that the runtime provides at its root and reports to on every resize; `containerSize` still reports the nearest container. `UiEnvironmentKeys.device` is the device a subtree is drawn for, a `UiDevice` with an `os` and a `formFactor`. It defaults to the platform the code runs on, and a host that draws a screen for another device, such as a phone frame, provides one. New exports: `UiDevice`, `UiOperatingSystem`, `UiFormFactor`, `UiUserAgentHints`, `deviceFromUserAgent`, `platformDevice` and `devicesEqual`.
- 21f49a9: WebGPU no longer draws a dark fringe around a transparent picture, and its gradients and soft shadows no longer band. A picture was uploaded with straight alpha and sampled with linear filtering, which averaged the colour of its transparent texels (black, in most PNGs) into the edge beside them, so a transparent picture drawn at any scale but one had a dark ring Canvas2D does not draw. Pictures are now uploaded premultiplied and blended as premultiplied colour, as an opacity group's layer already was. In a scaled-up transparent disc the largest difference from Canvas2D went from 64 levels to 10. Gradients and shadows were written at 8 bits with no dithering, so a long, subtle ramp stepped; they now get under half a level of per-pixel noise, which leaves a flat fill exact. Across a 16-level ramp 672 device pixels long, the longest run of one value went from 43 pixels to 20.
- 5f15884: The WebGPU renderer no longer allocates a copy of the whole instance buffer on every frame that changes. It kept a fresh copy of the last frame's instance data to skip uploads that would change nothing; it now keeps one buffer across frames, grown only when a frame needs more, and writes the frame into it. The view uniform is reused the same way.
- 57dd3e0: WebGPU draws scaled and shrunk content as cleanly as it draws it at 1:1. A shape's edge was softened over one logical pixel whatever scale it was drawn at, so a node zoomed to 3x had edges three pixels soft and one shrunk to a third had jagged ones; coverage is now measured in the device pixels the shape actually lands on, for shapes, borders, shadows and rounded clips alike, and the quad grows by one device pixel of its own space rather than of the screen's. Text under a scale or a turn is rasterised at that scale, in quarter-octave steps, and sampled smoothly, where it was stretched from cells made for 1:1 with nearest sampling and looked blocky. Unscaled drawing is unchanged pixel for pixel.

## 0.9.0

### Minor Changes

- 444ed7f: The focused node keeps its place on screen in its scroll container. When a layout moves it within the container, because something above it grew or shrank (a list of problems in an inspector, a section opened), the container scrolls by as much before the frame paints, as CSS's `overflow-anchor` does. Before, the field being typed in slid away under the caret, and the next click landed on whatever had slid under the pointer: in Flatwright, a section's header, and once a Delete button. Only the focused node, only while it is in sight, and only vertically; nothing focused, or a node scrolled out of view, leaves the offset as it was. The engine gains `scrollAnchor` and `anchorAdjustment` (and the `ScrollAnchor` type) for the runtime to do this with. Found by Flatwright's second UI review.

### Patch Changes

- d3833b9: A painted path of many closed shapes draws in a few milliseconds on Canvas2D, where it took hundreds. Chrome's `closePath` costs as much as the path it closes is long, so a path of 5,000 holes (a perforated plate, a map's parcels, a scatter of markers) spent 60 to 140 ms in `closePath` alone, every frame it was drawn. Once a path has closed 64 shapes, the canvas target builds the rest of it in `Path2D` pieces of 16 closed shapes each and fills, strokes or clips the whole: the same path, drawn the same way. A path that closes fewer, a path drawn across a change of transform, and a host with no `Path2D` draw as before. Found by Flatwright, whose 5,000-hole plate panned at under five frames a second and now pans at sixty.
- 17fcd3a: A node can declare its baseline with `baseline`, in pixels from its top, for content the layout cannot read one from: a painted figure, math set by a painter of its own. A row with `y: 'baseline'` lines it up with the text beside it.
- 13e00a8: Text that sets no `color` and no `textStyle`, and has none above it, is drawn in the theme's `text`. It was the default style's near-black, which is the light theme's text resolved once, so a plain `<text>` in a dark app or a dark dialog drew near-black on dark. The inherited colour now starts as the palette name `text`, looked up against the theme in scope where it is painted, as a `color` an ancestor sets already was. Found by Calcwright, whose keyboard-shortcut sheet showed blank keys in dark mode.

## 0.8.4

## 0.8.3

## 0.8.2

### Patch Changes

- Painted text can be set in italics: `PaintTextStyle` takes `fontStyle` (`normal`, `italic` or `oblique`), which the canvas target puts in its font.

## 0.8.1

### Patch Changes

- An absolutely positioned box placed by its top alone is as tall as what it holds, as in CSS, and overflows its containing block. It was capped at the room left below its top, which squeezed a column inside it: its flexible children shrank, and a drawing in one lost its lower part. Only both edges set make the height tight; the width is still the room beside the box, so text wraps as before.
- 5df787f: `EditingService.offsetNear(node, x, y)` says which caret position in a field is nearest a point, as a press there would put the caret, so a field opened over text the person pointed at can start its caret there with `select`.
- Hot replacement: when a module is replaced while the app runs, everything the replaced component rendered is mounted again with it. A child component from a module that was not replaced used to be kept, still holding the objects the old parent gave it, so part of the screen followed old state after a save.

## 0.8.0

### Minor Changes

- cfd37de: For tools that write CSS from a live tree: `easingCss(easing)` names a curve made by `cubicBezier` or `linear` as CSS writes it, a node's `UiModifierSet.modifiers` lists what is attached with its arguments, and the inspector's node report has `interaction`, what the node draws while hovered and pressed.
- 60b4d52: `ShownAsKey` draws what is under a node as hovered, pressed or focused, with no pointer or keyboard: `interactive()` shows its hover or press look and `focusRing()` its ring. For a design tool drawing a component's pointer states beside its others.
- 3ac8a63: For a design tool's keyboard view and scrubber: `FocusService.tabStops(within)` lists the Tab stops under a node in order, and a paused `UiClock` can `seek` to a time while `holding` keeps finished animations at their end, so moving the time back plays them back.
- fdbf5be: SVG files draw their masks and drop shadows, as Chrome draws them. A `<mask>` cuts what it masks by its luminance, or by its alpha for `mask-type: alpha`, with its region and content in user space or the masked element's bounding box. A `<filter>` that is one `<feDropShadow>` draws the element's shadow, moved, blurred and in its flood colour at its flood opacity, beneath it. `parseSvg` no longer reports either as `unsupported`; any other filter still is, as is a `mask` or `filter` that names nothing. `PaintSurface` gains masked layers to draw them with: `beginMaskedLayer(x, y, width, height)`, `layerMask(mode)` and `endMaskedLayer()`, which a host without layer canvases draws as the content unmasked. `blur` on a `PaintSurface`, and so a node's `blur`, is now measured in the coordinates it is called in, as its documentation said, where it was in device pixels: on a display of two device pixels to the logical one, a blur is twice as wide as before.
- 2846e0b: `Tour` walks a person through a screen one element at a time: everything but the element dims, through a rounded hole that follows it, and a card beside it explains it, with Back, Next and a count. Steps point at a `tourTarget()` given to the element as its `ref`. Underneath, an anchored node or overlay entry can be placed `over` its anchor, at the anchor's size grown by the offset, and such an entry leaves presses on the rest of the anchor to the anchor.

### Patch Changes

- 00c6f8b: A bound list of children sent again unchanged (the same empty list, or the same keyed children) no longer lays out its parent. A stream that follows a value moving every frame, such as a board's zoom, laid out every parent it was bound under on each frame.
- 5b5e756: A `UiClock` decides how time passes for the animations under a node: `provide={[provided(UiEnvironmentKeys.clock, clock)]}`. On a `settled` clock every animation lands where it is going the moment it starts, a spinner included; on one with a `speed`, time runs at that rate (0 is paused), and the speed can change mid-flight. Transitions, `motion` states, hover and press read the clock from their node; `AnimationService.animate` and `spring` take a `clock` option, which `Dialog`, `Drawer`, `Skeleton`, `Spinner`, the progress bar and smooth scrolling pass. An overlay now keeps the clock it was opened under, and every environment key the application provides, so a component in a dialog reads with `ctx.environment` what its opener reads.
- d048f25: Motion names resolve where they are drawn. A node can provide a vocabulary with `provide={[provided(UiEnvironmentKeys.motion, motion)]}`, and a name in a `transition`, a `motion` state or `animateLayout` resolves against the nearest one; `AnimationService.setMotion` now provides the app's at the root, so it reaches those too (a `motion` state used to resolve against Gesso's defaults whatever the app installed). `transition` takes a name, `transition={{ opacity: 'fast' }}` and `tween('fast')`, and keeps it as written (`node.transitions.declared`). `defineMotion` builds a vocabulary from Gesso's with only what a design changes, and `UiDurationExtensions`, `UiEasingExtensions` and `UiSpringExtensions` add names of its own, as typography roles are added. An overlay keeps the motion it was opened under. A name the vocabulary lacks is said once and takes the default.
- 33de404: An anchored node placed `over` its anchor is grown by its offset in the anchor's own space before being carried through transforms: under a zoom the offset is zoomed with the anchor, and a part shrunk past nothing covers nothing rather than a box twice the offset across.
- ec41942: A key made with `createEnvironmentKey` can now be provided by any element, `provide={[provided(key, value)]}`, and read by a component under it with `ctx.environment(key)`, or its default when nothing above provides it. It is read as the component's body runs, from where the component is placed, because the builder puts a component's node under its parent before the body runs. A value that changes is provided as a source to follow, such as a cell. `ComponentResolver.resolve` is handed the slot's node as a third argument for this.
- 06350a6: `ScrollArea` is a scrolling region that says where it is: the bottom edge fades while there is more below, the top once it has moved off the start, and past `backToTopAfter` pixels a button eases in that scrolls it back smoothly, on the clock where it is drawn. The fades blend into `fadeColor` (`background` unless said), and `backToTop` takes the design's own drawing of the button. Its `padding` (and `paddingX`, `paddingY`) pads the content inside the scroll bar, so the area can run to the edges with its bar there. A gradient stop takes an `opacity`, applied once its palette name is resolved, so a fade to nothing stays its own colour rather than passing through grey on the way to transparent black.
- 33de404: A box's corner radius fits the box before its shadows are drawn, as CSS does: a rounded box of no size leaves no hole under its shadow, where WebGPU cut a circle the size of its radius.
- 8fe90de: A `transition` now animates what is drawn, whoever changed it: the element, or a modifier writing over it, so a press or hover that `interactive` draws eases in and out on an element that declares a transition for that property, as a CSS transition follows a `:hover`. A value written by another animation's frame (a `motion` state, an `AnimationService` tween) is let through rather than chased, and `InspectionService.preview` is drawn at once both ways. `AnimationDriver.isAdvancing` says whether a frame is being written.

## 0.7.0

### Minor Changes

- 2034818: A tree drawn under transforms no longer costs a walk of all of it on every frame. A transformed node's subtree bounds are now its box and its children's carried out through its transform, where they were left unbounded and made every ancestor unbounded too; the hit tester passes such a subtree over when the point is outside it, and the accessibility mirror passes over what a panned, zoomed parent draws off screen (`LayoutEngine.screenBounds`). `InspectionService.box(node)` gives a node's box without building the rest of its report, for an editor that measures many nodes as its view moves. On a design tool's board of a thousand frames under one camera, a pan went from about one frame in three seconds to frames of about 25 milliseconds.
- ae6af9a: A node an `Image` loaded a picture into carries the URL it came from as `src`, an image's or an SVG's. Nothing lays it out or paints it; it is for what reads a tree as a document, such as an inspector or a design tool writing the screen as HTML, since the bitmap or drawing on the node no longer says where it came from.
- 6a7c397: `boxShadows` takes a size on the theme's shadow scale by name, `boxShadows="medium"`, as `borderRadius` takes a shape: resolved against the theme the element is under, for paint and for how far it reaches past its box, so a rebrand's shadows reach every card that names one.
- b85d643: `rasterize` keeps what a subtree paints as pixels and copies them while only what is above it moves or scales: a design tool's frames under a zooming camera are one `drawImage` each, not every photograph and path drawn again. Canvas2D draws a kept subtree again when anything in it changes, and once a zoom settles at another scale, sharp; while the zoom moves it stretches what it has, redrawing only what fits the frame. `UiRenderer.nextRepaint` asks the runtime for that settling frame. Culling also goes through a transform that only moves and scales, so a zoomed-in camera draws only what is on screen; a node moved by its own transform is culled where it is drawn, not where its box is.
- 5b66cbf: SVG files draw. An `Image` whose source ends in `.svg` or is a `data:image/svg+xml` URL reads the file in the worker and draws it as vectors through `PaintSurface`, on either renderer, at whatever size the node is laid out at, rather than failing because `createImageBitmap` refuses SVG. `objectFit` places it, the file's own size sizes the node when nothing else does, and `currentColor` is the theme's text colour. Drawn: paths and basic shapes, groups, `<use>`, nested `<svg>`, transforms, fills and strokes with opacities, dashes, linear and radial gradients, clip paths and simple `<style>` rules; text, images, masks, filters, patterns and markers are skipped with a console note. New in `gesso-core`: `parseSvg`, `drawSvg`, `svgPaint`, `DefaultSvgResolver`, `isSvgSource`, and `imageSource`'s `vectors` argument; in `gesso-framework`, `MediaService.vectors`, `setSvgResolver` and the `media.vectors` option. `Image` is now built on a paint node rather than a box.
- c35209d: A theme carries `units`, what an inch and a rem are worth in pixels: `{ pixelsPerInch: 96, rootFontSize: 16 }` on the stock themes, as in CSS. `lengths(theme.units)` gives `rem`, `inch`, `pt` and `mm` conversions to pixels, resolved where a value is written, so a theme can write its scales from the units it carries and a screen can write a print margin in millimetres or type in points. `themesEqual` compares the units. `UiTheme.units` is required, so a theme written without spreading a stock one has to add it. `tokens_view` reports the units, and tells an agent how to write a length in them.
- 639be4a: Palettes gain `tooltipBackground` and `tooltipForeground`, and a tooltip is drawn in them. It used to be the control colours swapped round, which is dark on a light page but turned near-white on a dark one; both stock palettes now keep it dark, the dark one a step lighter than its panels. A custom `UiColors` needs the two names.
- 9c8c730: `touchEmulation` takes a mouse over a subtree as a finger, as a browser's device mode does: with nothing pressed it hovers nothing there, and a press there is a finger's from down to up (its slop, its gestures, its hover dropped when it lifts). For a design tool playing a screen drawn for touch with a mouse. A finger, and a mouse anywhere else, are unchanged.
- 803a189: Touch, apart from the screen's size. What the person points with is now in the environment (`UiEnvironmentKeys.pointer`, `fine` or `coarse`): the runtime reads it from the device (CSS's `pointer` feature), keeps it on `ShellService.pointer`, and provides it at the root, and a `pointer` prop says it for a subtree, as a design tool's phone frame does. A theme provided under a coarse pointer is turned for it (`withPointer`): its `touch` values (larger type, more room, token groups of its own) are laid over it, and a token group it does not carry resolves to the group's own `coarse` values (`defineThemeExtension({ coarse })`). The controls use that: on touch a medium `Button` and a `TextInput` are at least 44 high (`TOUCH_TARGET`), a small button 36 and a large one 52. With a mouse nothing moves.

### Patch Changes

- c053bc3: A length that is not one (`width: '100%'`) is refused where it is written, naming the element, instead of throwing in layout: that throw abandoned every frame, so one element's mistake stopped the whole application drawing. One that arrives bound, from an Observable, is reported once and laid out as if unset. `renderRoot(...).onError(listener)` hears every error the render worker reports to the shell, for an application that shows its errors itself with the plugin's `overlay: false`.
- 85d58ae: `opacity` now fades a node and everything inside it as one picture, as CSS does, in both renderers. A disabled button — a box at `opacity: 0.5` with a white label — used to fade each draw on its own, so the label was faded twice, once in its own draw and again through the half-transparent box under it, and came out grey (202,207,213 over a white page where CSS and Figma give white). The subtree is now drawn at full strength into a layer the size of what it paints and blended once at the opacity: an offscreen canvas in Canvas2D, a render pass into a texture in WebGPU. A node whose whole subtree is a single draw — a faded icon, a faded line of text — still fades that draw directly, which is the same picture for nothing. Where Canvas2D has no `OffscreenCanvas` (or the `createLayerCanvas` option gives none), opacity falls back to fading each draw, as before.
- 4e0b6b7: Under `vite dev`, an element written in JSX remembers the file, line and column it was written on, and a component remembers where it was used. The inspector's report says so: a node's `source` is the line that made it, and each owner's `usedAt` is the line that used the component around it, so `formatNodeReport` now reads `written at src/Settings.tsx:12:7` and `rendered by Card (used at src/Settings.tsx:30:9)`. `UiGraphBuilder.sourceOf(node)` gives the same answer for any node. A canvas has no DOM for the browser's own inspector to point at, and this is the way back from a box on screen to the code. A production build compiles to `jsx`, which is given no location, so it costs nothing there.
- 2c55872: A key with a colon in it is one segment of its node's id. Ids join segments with colons, so a key like `a:0` could spell the id of the first child of a sibling keyed `a`, and reconciling threw "Node id … is already used outside parent". A list keyed by node ids, such as a layers panel's, hit it at once. The colon and `%` in a key are escaped; a key without them gives the id it always did.
- 3ababdf: A component that returns `null`, or a list of children holding `null`, `undefined` or a boolean (`cond && child`), draws nothing there instead of throwing "Cannot read properties of null". The types still say `UiChild`; code written without them (a design tool's mock in a `.jsx` file) is what this is for.
- 4956e76: `renderFrame` waits for a picture still being fetched or decoded before it draws, rather than taking the tree's quiet for finished: a large image could arrive after the frame was drawn, leaving it out. `mediaLoadsInFlight()` says how many pictures the media modifiers in this thread are still loading.
- 6a7d6d4: `Responsive` builds once more at the first size measured, even when it falls in the same band as the zero before layout. A container whose real width shared a band with zero kept the arm built from zero, so a builder reading `size.width` (a 768-wide tablet testing `size.width < 600` inside `at={[1024]}`) was handed zero for good. `containerBands` emits that one extra value too. It costs one more build, once.
- 29e3863: A shortcut written as Shift and a digit, `Shift+1`, matches the 1 key pressed with Shift, whatever character the layout types there: on a US keyboard that is `!`, which it never matched. `UiShortcutRegistry.handleKey` takes the press's physical key code to tell, and the `shortcuts` modifier passes it.
- cf99e93: An SVG drawn as a picture draws `currentColor` in the text colour it inherits, as its docs said, rather than always the theme's `text`: an icon set authored in `currentColor` takes the colour of the label beside it, white on a selected row. A painter may name `currentColor` too.

## 0.6.30

### Patch Changes

- 82104d1: Scrolling down a list with a sticky header no longer stutters at high refresh rates. A scroll layer repainted the strip a scroll exposed and the items something changed in one walk over everything between them, and a sticky header is damaged at the top on every frame while a scroll down exposes its strip at the bottom: that walk took in every row on screen, each one's text another copy for the GPU, all clipped away. On a 165Hz display that saturated the GPU and halved the frame rate going down, while going up, with the strip beside the header, stayed smooth. Strips far apart are now walked apart.

## 0.6.29

## 0.6.28

## 0.6.27

### Patch Changes

- ff9dd85: A grid can say where its rows and cells sit in the whole of its data, not only among the ones that are mounted. Four new semantics properties carry it: `rowCount` and `columnCount` on the `grid`, `treegrid` or `table` (use -1 when the count is not known), `rowIndex` on each `row` and `columnIndex` on each cell, all counting from 1. They are carried into the semantics record under the same names, and the accessibility mirror writes them as `aria-rowcount`, `aria-colcount`, `aria-rowindex` and `aria-colindex`. A virtualized grid used to leave a screen reader counting the cells in view, so after scrolling sideways the first visible cell was announced as column 1 whatever column it was really in.
- bdc4780: A key release the application claims cancels the browser's default, as a key press already did. A lone Alt opens a Windows browser's menu when it is released, so a `MenuBar` that takes focus on Alt also had the browser's own menu open over it. On the main thread the platform adapter now passes a claimed release on to the browser event; in a render worker, `interceptKey` is asked about releases as well as presses.
- baf8dec: Reconciling keyed children moves only the ones that are out of order. Children were placed by moving each in front of a cursor, so moving one child to the back moved every child after it instead; a `LazySheet` with `recycleRows` does that on every row of a scroll down, which made scrolling down cost more than scrolling up. The longest run of children already in order now stays where it is.
- cbac578: A `DataTable`, or any `LazyGrid`, whose columns are wider than it is scrolls sideways to reach them. The grid that holds the header and the rows was exactly as wide as the list, however far its tracks ran past it, and a scroll container measures its content by its children's boxes, so the columns past the edge were cut off with nothing to scroll to. The grid is now at least as wide as its fixed tracks, the floors of its `minmax` tracks and the gaps between them, so a sideways wheel or swipe moves the header and the rows together until the last column is in view. A table of `fr`, `auto` or `percent` columns still fits its box. Under right-to-left the overflowing columns are still out of reach, because scroll containers do not yet scroll toward their start side.
- bdc4780: Scrolling a `DataTable`, `LazyList` or `Tree` to a row that was never mounted lands the row in view even when the rows are taller or shorter than the estimate. The jump goes by the estimate for every row on the way, and when that was short of the real height the row it was for ended up below the bottom edge, and stayed there: nothing ran another frame to measure it. A `UiVirtualWindow` can now hold an item in view (`holdInView`) until it has been measured, the runtime runs the frame that measures it, and the window folds the correction into the scroll adjustment it already returns.
- ff9dd85: A text that names a type role keeps the reading direction an ancestor set with `textDirection`. Every component's labels name a role now, and a role was looked up whole, direction included, so inside a box set to read right to left a component mirrored its layout while its labels went back to reading left to right. A role is a size and a weight, not a direction, as `font` leaves `direction` alone in CSS; it still brings its own direction where nothing above set one, so a theme whose roles all read right to left mirrors a page from its root as before. The direction travels as a new environment key, `UiEnvironmentKeys.textDirection`.
- 69e5d47: A scroll container that reads right to left can reach everything in it. Its content starts at the right edge and overflows to the left, but its horizontal offset was clamped to `[0, overflow]`, toward the right, so a wide right-to-left table, row or sheet showed its first columns and nothing a wheel, a swipe or a dragged thumb could do reached the rest. Such a container now follows CSS: `scrollX` runs from minus the overflow up to `0`, where `0` shows the start edge and is where an unscrolled container sits. Its content extent is measured from the right edge, the horizontal thumb starts at the right of its track, revealing a row scrolls left to it, a sticky column at `right: 0` holds there, and a `LazyRow` or `LazySheet` mounts what the offset shows. `scrollBounds` and `scrollsFromRight` answer the range and the direction for a record. Text fields are unchanged: a field scrolls its own text by the caret, from `0` up.
- bdc4780: `UiVirtualSheet.cellAt` finds the right cell under right-to-left and over a frozen pane. A `LazySheet` that reads right to left starts at its right edge, with column 0 the rightmost, but `cellAt` measured a point from the left, so it answered with a column on the far side of the viewport. The window's viewport now says whether the sheet starts at its right edge (`SheetViewport.fromRight`), and `cellAt` turns the point around when it does; the point is still given in the container's own coordinates, measured from its top left, as a pointer event's local position is. A point over a frozen row or column now finds that row or column however far the sheet has scrolled, in either direction, rather than the cell scrolled out of sight behind it.
- 3daa932: A mouse wheel glides whatever legacy delta its notches report. A wheel step was animated only when its `wheelDeltaY` was a multiple of 120, and drivers, scroll settings and display scaling all change that number: a notch that failed the test landed in a single frame, as a jump. A large step (50 pixels or more) that starts a burst is now taken for a notch on its size, and the burst stays one while its steps stay large. A trackpad gesture starts with small steps, so it is still caught as precise and paced as before, and a dispatch with no legacy delta still lands at once.

## 0.6.26

### Patch Changes

- 0dbea31: A notched mouse wheel scrolls without stalling. Each notch retargets the scroll's spring, and the new spring used to spend its first frame standing still where the old one stopped: a one-frame freeze at every notch, and a scroll that barely moved while a wheel was spun fast. A spring that takes over from a running one now continues its clock as well as its velocity (`UiAnimation.continueFrom`), so it moves on its first frame.

## 0.6.25

### Patch Changes

- A binding stamps its emissions with a clock read once per turn rather than once per emission. A window that connects thousands of bindings in a frame read the clock thousands of times to stamp the same frame; the age the inspector reports is still good to a frame.
- The text measurer's paragraph cache moves an entry to the recent end only once it has aged into the older half, instead of on every hit. A scrollbar drag through a sheet asks the cache about 500 times a frame, and moving the entry on every hit cost 4.5 ms of a 21 ms frame. Eviction still takes the least recently asked for.
- `LazySheet` takes `recycleRows`. Each row in view is mounted in a slot that outlives it and keyed by the slot, and the row renderer is told which slot it is in as a fourth argument. A row coming into view takes a slot a row leaving has just given up, so its node is reused; a renderer that keeps its cells by slot hands back the same elements, and the reconciler passes over them. A scrollbar drag through a long sheet used to build and tear down every cell on screen every frame; in gessosheet it now draws at a 4.9 ms median frame instead of 20 ms. Frozen rows are keyed by row as before, and a sheet without `recycleRows` is unchanged.

## 0.6.24

## 0.6.23

### Patch Changes

- ae5a84e: A flex or grid container placed in the box its measurement already used no longer lays its children out a second time: placement takes the lines (or the tracks and placements) that measurement worked out. A full layout pass of five thousand nodes is about 7% faster.
- 62e3bd4: A lazy list's scroll no longer slows down as more rows are measured. Row offsets are kept in a Fenwick tree, so finding a row and recording a row's height cost the logarithm of the list's length rather than the number of rows measured so far: 2,000 scroll frames over 100,000 measured rows went from 7 seconds to 38 ms.
- 2aecc54: A modifier writing a property it already holds no longer sorts the property's overrides or allocates, which an animated modifier did on every frame.
- 72f7b90, 4b92a02: Typing into a long text field no longer pushes every label's laid-out paragraph out of the cache: paragraphs of 16K characters or more are remembered apart, in a small budget of their own (eight paragraphs, half a million characters). The memo of a paragraph's hard lines is bounded by the length of the text it holds (a million characters) as well as by count, so a long line edited many times keeps about ten versions rather than twenty thousand: 300 edits of a 100 KB field keep 15 MB.

## 0.6.22

### Patch Changes

- 02f186e: A scroll layer repaints a sticky node where a scroll carried it and where it sticks, so a spreadsheet's sticky header row and gutter no longer leave copies of themselves over the rows after scrolling down and back up. `LayoutEngine` gains `allStickyNodes()`, which `LayoutReader` may offer as well; a reader without it repaints a scroll layer whole every frame.

## 0.6.21

### Patch Changes

- 499d7ae: A layout pass no longer reads every node's layout properties again when none of them changed. `UiNode` counts writes in a new `propertyVersion` and gains `removeProperty`; write `properties` through `setProperty` and `removeProperty` so the count stays exact. A full layout pass over a 5,000-node list is about 20% faster again, and a window-resize step over 500 paragraphs now fits a 16 ms frame.
- 42c06c1: A render worker draws the frames it asks for while its page is hidden or behind another window, paced by a timer, rather than waiting for a refresh that a hidden page never gets. A channel's patches are applied on a frame, so until now an answer the application thread sent while the page was hidden reached nothing: a request awaiting it never settled, and the screen and its semantics mirror kept what they last showed, until the page was shown again. The runtime still asks for no frame on a hidden page's account, so no caret blink or animation runs there.
- c99b972: `MenuItem` takes `items`, a submenu: it opens beside its item on a press, the pointer resting on it, Enter or Right, Left or Escape goes back, and a choice in it is the menu's own, closing both. `Menu` takes `compact`, for shorter rows in a long context menu, as `Select`'s.

  `FocusService.releaseTrap` (and `UiFocusManager.popScope`) take the node trapped in, and end only that trap: none, when it ended already. A trap ends by itself when its subtree is removed, and a menu that released its trap after closing ended the trap under it as well, a submenu's menu's, leaving the keyboard nowhere.

- e612a33: Typing into a long text field no longer grows memory without bound. The paragraph cache is bounded by the length of the text it holds as well as by count (now 16,384 paragraphs and a million characters), and the memo of a paragraph's hard lines no longer keeps every earlier version of the text alive. 4,096 edits to a 115 KB field used to keep 1.1 GB on the heap; they now keep 3 MB.
- 856bc51: `TextInput` takes `secret`, and `EditableText` a `secret` property, for a password or a passphrase. The field draws a bullet for every character, copy and cut take nothing from it, and while it has focus the shell edits it through a hidden `<input type="password">`, so the browser and the platform treat it as a password: secure input on macOS, no autocorrect, and a screen reader that calls it a secure text field. The value still reaches `onChange`; the shell's element, the semantics record and the accessibility mirror only ever hold the bullets. A secret field is one line.
- 211e791: Layout asks the text measurer far less often. A text node remembers the paragraph it was last measured as, and a paragraph that fits at its width is reused at any wider width, by the node and by the measurer, instead of being laid out again. A full layout pass over a 5,000-node list is about 20% faster and a step of a window resize over 500 paragraphs about 26% faster. `TextMeasurer` gains an optional `generation`, which `ParagraphTextMeasurer` counts up on every `invalidate()`.

## 0.6.20

### Patch Changes

- `recycle: true` keys a lazy list's items by slot, as a native list recycles its cells: an item leaving the window frees its slot and the next item to come takes it, so its node is reconciled with the new index rather than built, and the component it renders keeps its instance. Once the overscan has filled, a scroll no longer builds or removes rows. A node moved among its siblings, as a recycled row is on every frame, is relinked in place (`UiGraph.moveWithin`) rather than detached and inserted, which walked its whole subtree to re-inherit what its unchanged parent already gave it.
- A scroll layer is kept through a lazy list's scroll and redraws only what changed. It was dropped by any change inside its container and by any change anywhere that moved a box, so a lazy list, which mounts rows on nearly every frame of a scroll, never kept one. Changes inside the container are now damage, item by item, so a scrolling list redraws only the strip the scroll exposed; an ancestor marked for paint alone no longer drops the layer; nodes dirtied after collection (an editor's scroll listener) are added to the frame's `changes` rather than withholding them; and the layer follows a trackpad's fractional offset, snapped to a device pixel. In Easel the editor keeps one layer through a whole flick, and the renderer's time per frame in Chrome went from 1.94 ms to 1.41.
- `scrollbars: 'none'` gives a scroll container no scrollbars: neither renderer draws a thumb and none can be grabbed. It is for a container moved by code rather than by the person, such as a minimap's window onto its picture, which flashed an overlay scrollbar claiming it could be scrolled.
- A node or component whose definition is the same object as last time is skipped when reconciled again. A lazy list hands back the element it made for an index on every scroll, so each row entering the window reconciled every row already in it; in Gesso Code's editor that was 2 to 7 ms of a 120 Hz frame on a fast flick. Row building on a flick went from 1.4 ms a frame to 0.7 at the median.
- The Canvas2D renderer keeps static text as pixels. A text is drawn once into a canvas of its own, at the device scale and fraction of a pixel it lands on, and copied onto each frame while nothing it was drawn from changes, so a scroll neither draws its glyphs nor lays it out again; the copy is the pixels a direct draw would have made. Text that changes on most frames is drawn directly, and text not drawn for two seconds is let go of. Flicking through a file in Easel, the renderer's time per frame went from 4.1 ms to 1.9 in Chrome and from 3.9 ms to 1.6 in WKWebView. The Canvas2D renderer option `textCache: false` draws every glyph every frame, as before.
- A trackpad scrolls evenly. A Mac trackpad reaches the page as whole pixels at uneven times, delivered 6 to 14 ms after they happened, and the velocity read off the last few steps carried all of that into the frames, so a slow scroll moved 2.5, 1, 0, 3 pixels a frame. Each frame now reads a line fitted through the last 48 ms of steps, at 12 ms before the frame as a browser resamples, so it runs through steps that have arrived rather than guessing past them; until there are three steps the page eases toward where they add up to. On a display faster than the trackpad the prediction is no longer cut short, which made a flick stutter in 2- and 17-pixel frames. Replayed from recorded flicks on a 165 Hz display, frame-to-frame variation went from 85% to 13% at the median. A lone wheel step still lands on the next frame.
- A render worker whose own refreshes keep no display's time draws on the display's beat. WebKit gives a worker a `requestAnimationFrame` from a timer near 65 Hz, so on a 120 Hz display frames fell 15 to 16.4 ms apart and a scroll juddered. The shell now measures the display's interval and sends it to the worker; once the worker's refreshes show themselves slower, the frame clock follows the shell's refreshes, stamps each frame with its refresh on the worker's own clock, and gives a frame too costly for one refresh an even two, so the pace does not change mid-scroll.

  The stride between refreshes also follows the typical frame rather than the slow ones: it lengthens when the median frame passes three quarters of its refreshes and shortens once the median of the last thirty fits in six tenths of one fewer. It held Easel at 82 frames a second on a 165 Hz display whose typical frame took under half a refresh; measured since, 861 of 1,018 frames come a refresh apart, against 15.

## 0.6.19

### Patch Changes

- c047559: An empty lazy list laid out at no size, as one not shown yet is, no longer counts toward the warning that a list's viewport is the size of its content. Zero against zero said nothing about the list, but it was one of the two landings the warning waits for, so a single resize that happened to match the content later was enough to warn about a list that was bounded all along.
- `pointerEvents` now inherits the way CSS's `pointer-events` does. A node under `pointerEvents: 'none'` is passed over by hit testing, but its children are still tested, and one that sets `pointerEvents: 'auto'` takes presses again. Before, `'none'` cut the whole subtree out with no way back, so a popup set to `'auto'` inside an overlay set to `'none'` (to let presses through to what is under it) could never be clicked: the press went through it to whatever was beneath. Focus and the keyboard are unchanged: `'none'` on a node itself still keeps it from both. `pointerEventsOf(node)` gives a node's inherited value.

## 0.6.18

### Patch Changes

- 3ca92f7: `withContrast(theme, 'high', { surfaces })` and `highContrastColors(colors, { surfaces })` leave the names a custom palette says are grounds as they leave the stock ones. Every name a palette added was raised as a foreground against the page, so a code editor's selection or a diff's filled lines turned bright enough that what was drawn on them could not be read.
- 7da31d2: A text with `textOverflow: 'ellipsis'` that has no room for even the ellipsis draws nothing, as a hidden overflow clips it in CSS. Squeezed to nothing beside other text (a folder's name after a long file name, in a row that shrinks it first), it drew whole, since a zero width is measured as no limit, or as an ellipsis wider than its box, over whatever came after it. Both renderers place text through `layoutTextLines`, so both agree.
- 32f00f4: A hard line that fits whole is not broken. Line breaking added up its pieces' widths, which a font that kerns across a join ("grid-" and "test.ts") makes wider than the line measured whole, the width a box sized to its own text is given; such a line broke at the hyphen and drew "grid-…" with room to spare.
- 4a73051: `orientation` says which way a tablist, toolbar, list or separator runs when it is not the way its role assumes, and the semantics mirror sets `aria-orientation` from it. A column of tabs, as an activity bar is, was announced as horizontal, so a screen reader told its user to press Left and Right; with `orientation: 'vertical'` it says Up and Down.
- 95a6503: A focusable node inside a role whose children are presentational (a button inside a button) is warned of, once, in the console. ARIA hides it, so it has no record in the mirror and Tab stops on it in silence; nothing said so until a Tab walk found the silence.
- 1b6e6a7: Recolouring a text's runs is a repaint. A change to `spans` that keeps every run's text and font and changes only its colour, background or decoration marks paint and nothing else; before, it measured the text again and rebuilt its semantics, which is what a code editor colouring a line a frame after drawing it paid on every line, on every keystroke.

## 0.6.17

### Patch Changes

- fcf0d04: An anchored overlay taller than the room on the side it opens on is now cut to that room, instead of running off the edge of the window. The room reaches the overlay's layout the way a `maxHeight` would, so a scroll container inside it scrolls what does not fit. An overlay placed at a point, such as a context menu, that fits on neither side of the point but fits in the window opens on the side asked for and slides back over the point until all of it is on the screen, as a native context menu does, rather than starting off the top of the window. Overlays that fit are placed exactly as before.

## 0.6.16

### Patch Changes

- dd5c789: A painted node whose picture changes is repainted without being laid out again, unless the new picture declares a different intrinsic size. Before, every new picture marked layout, which for a painted node sized by its parent (`height: percent(100)`, say) laid the tree out again up to the root on every repaint: a minimap redrawn on each frame of a scroll re-measured thirteen nodes a frame for nothing. Property definitions gain `narrowEffects`, which lets a property mark less than its worst case for a particular change.
- b681046: A press whose node is taken out of the tree mid-drag goes on to the nearest of that node's ancestors still in it. A drag-select in a virtual list whose row scrolled out of view, and was unmounted, sent the rest of the drag to a node nothing could hear from; the list, and whatever listens above it, now gets it.
- 8149ae2: What a `textInput` surface draws is left out of the semantics tree: the editing proxy already carries its text as the field's value, so a screen reader heard it twice, and a keystroke in a code editor that redrew hundreds of runs rewrote as many elements of the accessibility mirror on the main thread.
- 4eed2fd: A node can take text without being a field: `textInput` makes it a surface that keeps and draws its own text, such as a code editor, and receives typed text through `onBeforeInput`, IME composition through the new `onCompositionStart`, `onCompositionUpdate` and `onCompositionEnd`, and the clipboard through `onPaste` and its state's `clipboard`. Keys belonging to an open IME composition (the Enter that commits a candidate, the arrows that choose one) are no longer forwarded as keys, which inserted a line on commit in a field too. A key whose `onKeyDown` called `preventDefault()` now keeps its text out, as in a browser; `UiKeyboardEvent.textFollows` says whether text follows a key at all. `fireEvent` gains `beforeInput`, the composition events, `copy` and `cut`.

  Key events carry `code`, the physical key (`KeyZ`), so a shortcut can match Option+Z on a Mac, where the key is `Ω`.

## 0.6.15

### Patch Changes

- 9872957: Removing a node now drops the layout records of everything under it, not only its own. `UiGraph.removeNode` unlinked every removed node from its parent before telling the removal listener, so the layout engine's walk down from the removed root found no children, and the records of every descendant — sticky and absolutely positioned ones included — stayed for the life of the app. Anything that removes subtrees as it goes, a virtualised list or grid above all, got slower with every scroll, because each frame walked every sticky node ever mounted: gessosheet's frame went from 2.4 ms to 5.7 ms over eight scrolls of an unchanged sheet, and stays at 2.1 ms with this fixed. The listener is now called with the removed root already out of the tree and its subtree still linked under it, and the rest is unlinked afterwards.

## 0.6.14

## 0.6.13

## 0.6.12

## 0.6.11

### Patch Changes

- The `pointerEvents` property's documentation now says what it does: `'none'` takes a node and its whole subtree out of hit testing, and, unlike CSS, a descendant's `'auto'` does not bring it back. A container that should let presses through to what is beside it while its own children take theirs, such as a toolbar laid over a canvas, sets `hitTestable={false}` instead. The docs had called it CSS-like.

## 0.6.10

## 0.6.9

## 0.6.8

## 0.6.7

## 0.6.6

## 0.6.5

## 0.6.4

## 0.6.3

### Patch Changes

- An app whose WebGPU device is lost gets a new one and carries on. The fallback it used to take, Canvas2D on the same canvas, could never work: that canvas already holds a WebGPU context, so `getContext('2d')` answers null and the fallback threw on every frame. The runtime now asks the renderer to recover on a new device, and the loss itself requests the frame that starts it. Each renderer listens to its own device's loss rather than to every device on the page. `WebGPURenderer` gains `recover()` and an `onLost` option.

## 0.6.2

### Patch Changes

- 0304a05: A canvas the browser empties and hands back is repainted. Chrome reclaims the canvas of a tab left hidden long enough, and a GPU process restart (a Mac waking from sleep) empties every canvas; nothing in the tree had changed, so no frame came and the app sat as a blank rectangle. The runtime now repaints the whole tree on `contextrestored`, and on the way back from hidden for engines that do not fire it. `UiRenderer` gains an optional `surfaceRestored()`, which `Canvas2DRenderer` implements by dropping its scroll layers.

## 0.6.1

### Patch Changes

- 45f3ffe: Copying a selection over truncated text now copies the text the truncation hides, as a browser does with `text-overflow`. A `<text>` with `maxLines` or `textOverflow="ellipsis"` used to copy only the glyphs it drew, so a title shown as "Brand Story & Brand…" copied as "Brand Story & Brand".

  A selection that stays inside the drawn glyphs still copies just those. One that reaches the end of a truncated line, onto the far half of the ellipsis or past the last glyph, copies through the end of the string, and so do select all, a selection that runs through a truncated node on its way to the next, and a triple click on the line. A double click on a word the ellipsis cuts takes the whole word. The ellipsis is highlighted whenever the selection includes text it hides.

  `ParagraphGeometry` gains `source`, the whole text, and `sourceEnd`, the offset a selection may run to; `offsetAtPointIn` can answer `sourceEnd` and `selectionRectsIn` includes the ellipsis box for a range that reaches past `end`.

## 0.6.0

### Minor Changes

- bf21b17: A `Dialog` dims the page behind it, as a browser draws `<dialog>::backdrop`. Palettes have a new `scrim` token, a colour with alpha: the light page's ink at 40% in `lightColors`, black at 60% in `darkColors`, and left alone by high contrast. A custom palette written out in full needs one. Overlay entries take `scrim`, on by default for a `modal` entry and off for every other, so a menu or a list of suggestions never dims the page; the scrim takes its theme from the entry's `environment` and fades in at a dialog's pace, or appears at once under reduced motion. `Dialog` takes `scrim={false}` to leave the page undimmed; its backdrop still keeps the page from presses.
- 013e064: `color` cascades, as the property reference always said it did: text that names no colour takes the `color` of the nearest ancestor that set one, unless a nearer `textStyle` brings its own. A theme token travels as a name and is resolved where the text is painted, so `<box theme={darkTheme} color="text">` draws its plain text in the dark palette's `text`, and a card inside it that provides another theme draws in that theme's. Until now a node's own `color` reached nothing below it, and plain text under a dark root drew in the default style's near-black on the dark background. Text that already names a colour or a role is unchanged; text that names neither, under a container that sets a `color`, now takes that colour. Changing a cascaded colour repaints the subtree without laying it out again. `UiEnvironmentKeys.color` is the new key the colour travels on, and an overlay carries it from where it was declared.
- 684d68a: The text style properties cascade, as the property reference always said they did: `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `textAlign`, `textDirection`, `fontStyle`, `fontStretch`, `fontVariant`, `fontKerning` and `textDecoration` set on a container now reach the text below it. Until now they were inherited only from the nearest `textStyle`, so `<row fontSize={12}>` left every text in the row at the default 14. A container's fields are laid over the style in scope, so `<box textStyle="body" fontWeight={600}>` gives its text the body style in a heavier weight, and a text that sets a field itself keeps its own. A container that sets `fontSize` without `lineHeight` gives the text below it a normal line for that size, 1.2 times it, as it already did for itself. Text under a container that sets one of these now draws, and measures, with it. Changing a cascaded underline, alignment or direction repaints the subtree without laying it out again.

### Patch Changes

- 3b20918: An absolutely positioned node is placed again when its containing block changes size, even when its parent keeps its box. A panel pinned to the window's corner from inside a column used to stay where that corner was when the window was resized, because nothing placed the column, and so the panel, again.
- e9f86a2: An anchored overlay (a tooltip, a menu, a popover) now opens beside where its anchor is drawn when an ancestor of the anchor has a `transform`. A card on a panned and zoomed canvas used to get its tooltip where the card would be at zoom 1 with no pan, often nowhere near it; the anchor is now carried through every ancestor's translate, scale and rotation, as well as the scroll offsets it already followed, and an overlay that lives under a transform of its own is placed in that space. The accessibility mirror puts its elements over the same drawn boxes, so a screen reader's outline and touch exploration find the card where it is. A node's own transform still takes no part, so a turning spinner neither shakes its tooltip nor moves its element. `LayoutEngine.screenBox(node)` answers the question for anything else that needs it.
- a81d551: A row or column without a size of its own no longer comes out wider than the space it was given because a `flex: 1` child holds long content. It wrapped around that content's whole line, past its own maximum, and nothing flexed: in a fixed-size button, which centres its content, a long label was pushed off both edges and the first words of it were clipped. The container now stops at the space there is, and the flexible child takes what is left, wrapping or truncating its text there.
- 820aee8: Everything that measures a node against the canvas now takes the `transform` of every ancestor into account, as painting and hit testing always have. Under a panned and zoomed parent (cards on a map inside a "camera" box) several things used to work from where the node would be drawn at zoom 1 with no pan:

  - A press from the accessibility mirror or an automation tool, and Enter or Space on a focused button, now click the centre the node is drawn at rather than a point that could be off the node entirely.
  - A modifier's `layoutBox()` and the box `onLayout` reports are the drawn box, so a slider, split pane or colour picker on a zoomed card turns a press into the right value, and `onLayout` hears when a pan above the node moves it on screen. Its size is the drawn size, so a fraction of it stays a fraction; `flowBox()` keeps the laid-out size, and the motion pivot, `breakpoint`, `sizeContainer` and `publishInset` now read that, so a zoom neither shifts a pivot nor crosses a breakpoint. The new `measureFlow` modifier is `measure` for the laid-out box; a virtual list's reveal and a `DataTable`'s sticky header use it, so they scroll by the right amount under a zoom.
  - The caret rectangle handed to the shell, which positions the hidden text field and the IME candidate window, follows the caret where it is drawn.
  - A press beside the fields of an editing group, a drag across them, and a text selection dragged past the end of a line find the field or line nearest the pointer on screen.
  - The mirror's box for a focused node that is scrolled out of view, and the layout inspector's highlight and heatmap, are drawn over the node where it is.

  `LayoutEngine.screenBox(node, part?)` takes an optional rectangle in the node's own coordinates and answers where that part of it is drawn. `EditingHost` and `SelectionHost` take an optional `screenBox`; a host without one behaves as before. With no transform above a node, every answer is the same as before.

## 0.5.1

### Patch Changes

- 77195a4: Two more semantics properties, for a field that opens a list of suggestions. `controls` is a relation, like `activeDescendant`: the node this one shows or changes, such as the list a combobox's field has open, held on the record as that node's id and written by the mirror as `aria-controls` naming its element. `autocomplete` (`'list' | 'inline' | 'both'`, the new `UiAutocomplete`) says what a field offers as it's typed into, written as `aria-autocomplete`. The editing proxy writes both while a field has focus, so `EditingMirrorTarget.describe` takes the controlled element's DOM id after the active descendant's. `Combobox` uses them: its field controls the list while it's open, and its autocomplete is `list`.
- 6b71716: An overlay can open beside a part of its anchor: `anchorRect` on an overlay entry (and on `useOverlay`'s options), and the layout property of the same name, is a rectangle in the anchor's own coordinates that the entry is placed against, with the same flip and shift, and that it follows through scrolling and layout as it follows the anchor. It can be an Observable, so it moves without the entry opening again. `EditingService.caretRectOf(node, offset)` (and `UiEditingController.caretRectOf`) answers for a character other than the caret's, so a list opened by `@` sits under the `@` as the name is typed, and goes to the next line with it when it wraps. A point opened beside the caret stayed behind when the page scrolled.
- 581cf89: An open overlay now follows the theme of the place it was declared. The overlay layer read the theme, text style and content colour once, as the entry opened, so a dialog or menu open when the system turned dark, or when a theme the person chose arrived from another worker a moment after they opened it, stayed in the old theme over a page in the new one until it closed. Underneath, a modifier's `host.environment(key, of?)` and `host.onEnvironment(listener, of?)` can read and follow another node's environment, and an environment provided by a node whose own environment changed in the same frame is rebuilt in that frame.
- 13c096f: Two ways to show a shortcut besides `formatShortcut`, for a help sheet. `shortcutKeyCaps(steps)` gives the keys one string at a time, one array per press (`[['⇧', '⌘', 'K']]` on a Mac, `[['Ctrl', 'Shift', 'K']]` elsewhere), to draw as key caps; they are the pieces `formatShortcut` joins. `describeShortcut(steps)` says it in words a screen reader reads out (`Shift Command K`, `Down arrow`, `Question mark`, `g then d`), since a cap's symbols are read inconsistently and punctuation is skipped.
- db7040b: A shortcut on punctuation, a digit or a symbol now matches the character the press produced, whatever it took to type it. `keys: '?'` used to match nothing, because every layout reaches `?` with Shift (Shift+/ in the US, Shift+ß in Germany, Shift+, in France), and `'Shift+?'` worked only where the layout used Shift rather than AltGr. Now `?` and `Shift+?` are the same shortcut, and a bare symbol also matches when AltGr (Control and Alt, or Option on a Mac) typed it. Letters keep their Shift, so `Shift+L` and `l` stay apart.

## 0.5.0

### Minor Changes

- 5a27b40: `activeDescendant` names the node that's active while another keeps focus, such as the highlighted option of a combobox whose field holds the caret, or the cell a grid's cursor is on. The semantics record carries it as the node's id, and the accessibility mirror writes `aria-activedescendant` from it, both on the node's element and on the editing proxy while a field has focus. Every mirrored element now has a DOM id for it to point at. The proxy also says `aria-expanded` for a field whose record is expanded or collapsed.
- 20ac739: A `<button>` centres its children both ways by default, as an HTML button and the `Button` component do. A box still starts its children at the top left. A button that relied on the old top-left placement says `x="start" y="start"`.
- 8fb3607: A `current` semantic state, mirrored as `aria-current`, for the current item of a set such as the navigation link to the open page. `selected` was the only way to say it, and on a link or a button a screen reader ignores `aria-selected`, so which page was open went unsaid.

  `Pagination` marks the page you're on `current` instead of `selected`.

- 53b4c46: A copy can put HTML on the clipboard beside the text. An editing group's new `copyHtml(start, end)` gives it, for a selection across fields or inside one field of the group, and `EditingState.html` carries it to the shell, whose copy and cut set `text/html` as well as `text/plain`. A rich editor's copy into a document or an email keeps its formatting. What a group makes of a selection is kept until the selection or its text changes, so `copyText` and `copyHtml` are no longer asked every frame.
- d356006: A press inside an editing group that lands on none of its fields (its padding, the gap between two fields, a list item's bullet) goes to the nearest field by height, with the caret at the nearest position, as a document does. A press on something that answers presses itself, a button or anything with a click or pointer listener, is left to it. `UiEditingController.fieldNear` is the lookup.
- 101ea8a: An editing group can follow its selection: `onSelectionChange` hears a selection across fields begin, move and end, so an application can run its own commands, such as bold or indent, over all of it.
- 839011e: An editing group's fields are one Tab stop, at the first field: Tab from any of them moves past the group, and Tab back in lands on the field last focused. A document of many blocks was a stop per block, and a screen-reader user walking a page with Tab went through every paragraph of a description to reach the controls after it. Other focusable nodes inside the group, a task's checkbox, keep their own stops.
- f0ade22: Editables can select as one. Set `editingGroup` on a container and a selection can start in one field and end in another: arrows move between fields at their edges (up and down keep the column), Shift extends across them, a drag or a Shift and press reaches into other fields, and select all takes the whole group. Every field in the range draws its part. Typing, deleting, Enter, paste and cut over such a selection go to the group's `onEdit` with both ends, since only the application knows how its blocks join, and copy and cut take the whole selection, as the group's `copyText` if it gives one.
- 29a36ac: `EditingService.select(anchor, focus)` sets a selection from code, in one field or across the fields of an editing group, and focuses the field its focus end is in. An editor needs it to leave a selection selected after a command over it, since its fields can only select their own text.
- fac08c0: Focus from code can leave the page where it is, as `element.focus({ preventScroll: true })` does: `autoFocus({ preventScroll: true })`, `FocusService.focus(node, { preventScroll: true })` and `UiFocusManager.focus(node, source, { preventScroll: true })`. For focus placed for a screen reader, such as a page's content region focused as it opens, which a reveal scrolled to a few pixels short of its own top. The options reach `onFocusChange` listeners as a third argument, and a key pressed later that makes the focus visible doesn't scroll to it either. The default is unchanged.
- 5b3508d: `gridcell` is a role: the cell of an interactive `grid`, such as a calendar's day, and the cell that can be `selected`. `cell` stays for a table's cells.
- b502e0e: A text run can be `hidden`: it stays in the text, with its offsets, its place in a copy and in undo, but takes no room, is left out of line breaking and the line box, and neither renderer draws it. In a field the caret steps over each stretch of hidden text as one unit: arrows cross one visible character or word and the hidden text in the way, Backspace and Delete remove the visible character next to the caret and keep the hidden text beside it, a press resolves to the side of hidden text it lands on, and a double click selects the word as drawn. While an IME composes, a field's runs are moved to make room for the composing text instead of being dropped, so styling and hidden text survive the composition. Caret and selection geometry in a field with runs is now measured run by run, so a caret after a bold or larger run sits after its glyphs.
- 979053a: A layout listener that changes layout is painted on the same frame. `breakpoint`, `sizeContainer` (and so `Responsive`), `autoFocus` and anything else on `host.onLayout` hear a box after layout, and what they wrote used to be laid out on the next frame, so a page whose breakpoint gave it wide padding was drawn with its narrow padding first and jumped. The runtime now lays out again before it paints, as a browser does after a `ResizeObserver` callback: only what the listeners dirtied, telling only the listeners whose boxes then changed, until they write nothing more that lays out. The loop is bounded at 8 layout passes a frame; past it the frame paints what it has and a warning says so once. A frame whose listeners write nothing that lays out runs one pass. A scroll into view asked for while the listeners run (an `autoFocus` revealing its node) waits until the boxes are final. `FrameMetrics.layoutPasses` counts the passes, and `measured` and `relayoutRoots` count every pass. A geometry `sharedElement` morph lands on the frame of the change instead of being covered by a transform for one frame. `UiScheduler.recollect`, `UiFrame.merged` and `DirtyNodeSet.anyFlags` are what the runtime builds this from.
- 47aba08: The stock theme is drawn the way current interfaces are. Text is set in `system-ui, sans-serif`, the platform's own face, on line heights from a 4-point grid (body is 14 on 20, not 14 on 16.8), and in a blue-black ink rather than black. The palettes use cool-tinted neutrals and a deeper accent, so white on `primary` and `controlAccent` clears WCAG AA, which the old bright blue did not; every stock text pair in both palettes is now held to AA by a test. A medium button is 36 high with 16 either side. Select, DatePicker, Accordion and Tree draw their disclosure arrows as Heroicons chevrons rather than as `▾` and `▸`, which every face set at a different size. An application on the stock theme reflows: text that names no size is taller, and a layout measured against 16.8 moves. A theme that sets its own typography and palette is unaffected except for the button padding, which is a `controlTokens` value it can set back.
- 99538fa: A `multiselectable` semantic state, mirrored as `aria-multiselectable`. A list whose rows are selected as a set had no way to say so, and Chrome took the option under its active descendant to be the selected one: a screen reader announced a row as selected that wasn't.
- fb2a6d8: A precision device's wheel steps are paced over frames. A trackpad sends on its own clock, so a frame got one, two or three of its steps and a steady flick moved unevenly; the runtime now moves each frame by the rate the steps have been arriving at, never more than a frame behind, and applies the rest when the input stops. `UiWheelController` takes a `pace` option and an `advance()` a host calls once a frame; the runtime turns it on.
- 94a9f13: Both renderers paint `boxShadows`, with CSS `box-shadow` semantics: offset, blur, spread, colour and `inset`, following the node's corner radius, with the first shadow on top. Until now the prop resolved and nothing drew it, so every theme's `shadows` scale did nothing. Canvas2D draws a shadow with the canvas's own blur, cast from a shape thrown outside the clip; WebGPU evaluates the blurred rounded rectangle in the fragment shader, one quad per shadow. A shadow's colour may now be a palette name (`boxShadow(0, 4, 8, 0, 'shadow')`), resolved against the node's theme like any other colour, so `UiBoxShadow.color` widens from `UiColor` to `UiColorValue` and `PaintState.boxShadows` holds the resolved `PaintBoxShadow`. A node's paint extent now takes in its outer shadows, so a card just off screen still casts its shadow on, and changing a shadow updates it without a layout pass. The WebGPU primitive instance grows from 20 to 24 floats, and its kind is read as the float it is written as.
- b7c9514: A paste carries the clipboard's HTML along with its text. The shell read only the plain text, so a copy from a web page or a document arrived without its headings, lists and links. `UiBeforeInputEvent`, `UiPasteEvent` and an editing group's edit now have `html` (null when the clipboard had none); the field still inserts the plain text, and an editor that keeps structure can cancel that and convert the HTML. `fireEvent.paste` takes the HTML as a second argument.
- 6f03f61: A shortcut prints the way the platform writes its own: `⇧⌘K` on a Mac and `Ctrl+Shift+K` elsewhere, in `formatShortcut` and every binding's `display`. It printed `Ctrl` everywhere, on the grounds that the render worker couldn't see the platform; it can, from the user agent, and the editing keys already follow it. `formatShortcut(steps, platform)` prints for a platform of the caller's choosing.

### Patch Changes

- 8d25c04: A drop target with `autoScroll` now scrolls while a drag is held near its edge even when a deeper drop zone, such as a row inside the list, is the one that would take the drop. Before, auto-scroll ran only on the winning zone, so a list whose rows were drop targets never scrolled during a drag. Drop zones can implement the new optional `UiDropZone.hover(state)`, which is called for every accepting zone under the pointer, and `dropTarget` uses it for auto-scroll.
- 303e85a: Canvas2D draws a row millions of pixels down a scroll container on its pixel. Skia keeps the canvas transform and every coordinate in 32-bit floats, so a scroll offset of a hundred million pixels and a row at the same depth were each rounded to the nearest eight pixels, and the rows of a five-million-row grid came out with gaps and overlaps near the bottom. A translation of a million pixels or more is now held in a double and added to each coordinate before the canvas sees it. Nothing changes below that.
- 0f02fc2: A frame clamps the text scroll of the fields it laid out or scrolled, rather than of every field ever laid out. In the issue tracker's 5,000-line document that was five thousand clamps for each keystroke.
- 4450c5c: A re-render that stops declaring a property takes it off the node. Only bindings were torn down before, so a plain value stayed: a conditional that swapped `<scrollview padding={20}>` for a `<scrollview>` reused the node and kept the padding. What modifiers and the runtime write on a node is left alone, and a modifier overriding the property keeps its value. `UiGraph.removeNodeProperty` is the removal, through the same cascade as a write.
- 7753bdc: A bare Enter or Space is no longer a shortcut while a button or link has focus, unless the shortcut is that control's own. Pressing a button is a default action applied after the key has been through the registry, so an application-wide Enter took the key from the focused button: in the issue tracker, Enter on "Clear selection" opened the issue under the list's cursor instead of clearing.
- 47aba08: A flex line that fits to within float noise no longer flexes. A container sized to its content sums its items in one order and the line sums them in another, so "exactly enough room" could arrive as -3e-14 and shrink an item with a fixed `width: 28` to 27.99999999999997.
- fe0c1e0: Text without runs is broken into lines one hard line at a time and remembered per line. A keystroke in a long multiline field re-wraps only the line it changed instead of the whole text: typing into a 5,000-line field went from about 19 ms of layout to about 3.5 ms. Text with `spans` keeps the previous path, because its widths are measured by offsets into the whole text.
- 2ce079c: A hidden (`visible={false}`) or disabled subtree has no Tab stops and refuses focus, as `display: none` and a disabled fieldset do in a page. Only the node's own `visible` and `disabled` were checked, so the buttons of a toolbar hidden until something was selected were Tab stops nobody could see, and a screen reader heard nothing at them.
- be3e274: An IME commit that is what the composition already showed now fires `onInput`. The commit was compared with the text that already held the composition, so picking the candidate on screen (the usual case) changed nothing as far as the field could tell, and an application holding the text never heard of it.
- b2dddbc: A window resized to a size it had been at before now lays out at that size. Two things went wrong. A node sized in percent was handed back the size it had under a different container, because the container's size was not part of what layout remembered. And a stack whose measurement came from that memory placed its children at whatever size they had last been measured, which could be the other window's. An application shell with a percentage-width sidebar kept its sidebar at the old height, with the footer off screen or floating above the bottom, until something else changed.
- ab0c1a6: A line's only flex item, growing and shrinking to fill a line of definite size with a minimum of its own, no longer marks its content as read: no base could change its size. Since a content basis started marking its subtree, an application region like that (the issue tracker's main pane) had every row its list mounted on a scroll laid out from the root.
- 80a3577: Layout remembers three measurements per node instead of two. A row holding a flexible scroller of auto-height blocks asks each block three questions per pass: unbounded for the flex basis, at the final width, and at the stretched height. With room for two, every pass evicted one, so editing one block of a 1,000-block document re-measured all 6,005 nodes. It now re-measures under 20.
- 427ce99: The renderers cull a node by where its subtree may paint rather than by its own box, so a child painting outside a parent that doesn't clip, as the docs say it may, is drawn when the parent's box is off screen or empty. The issue tracker's tour, an absolutely positioned panel inside an empty wrapper, was laid out and never drawn. Each layout record keeps that extent, the box whenever nothing reaches past it, so culling costs what it did.
- d3ab865: A predicted trackpad flick no longer springs off an edge it runs into, or steps back as it slows: room is judged from where the steps have really taken the container, each frame sets a clamped position, and a frame never moves against the latest step.
- 0bef08b: A precision device's scroll is predicted to the frame rather than paced behind it. Each frame puts the page where the input will have reached when the frame is shown, from the steps' velocity and their timestamps, which the shells now pass with each wheel event; the page stays as even as pacing made it without trailing the hand by a frame. `UiWheelController.wheel` takes the event's time, and `advance` the frame's.
- aa33728: A press in a field places the caret by the layout the press landed on. The offset is read before the press moves focus, so a field that draws itself differently once focused (one that shows hidden runs, or restyles its text) puts the caret where the person pressed in what they saw, not at the same x in the new layout.
- 6d51def: A `ref` is handed its node once the node's props are all written and it has the environment it will be under, wherever `ref` sits among the props. It used to fire as the builder reached it, so a node built this pass had the default environment: an overlay opened from a placeholder's ref, as a `Toast` mounted already open does, took the light theme in a dark app.
- 8c4f475: Revealing a node bigger than its scroll container brings it in by its start, unless it already fills the view, as CSSOM's `nearest` does. It was moved by its nearer edge, which for a tall node is its end: the issue tracker's issue page, which focuses the whole issue when it opens, opened scrolled to the bottom.
- 1d61bae: A scroll view with no size of its own along the axis it scrolls is its content's size, within its bounds, as the docs said and CSS does. A loose bound such as its own `maxHeight` was taken as its size, so a dropdown list capped at 280 pixels was 280 pixels of mostly empty panel when it held two options. A tight bound (a flexed or stretched size) still sizes it.
- 5d67836: The runtime keeps the accessibility tree as records by id plus each record's children in order, and works out a record's index only when it sends that record or the tree is asked for. A structural change used to renumber every record after it and rebuild the whole tree's order, a pass over the whole document on every Enter in a long editor. An Enter in a 5,000-line document now spends about 3 ms on semantics where it spent 7 to 10. The structural rebuild goes through `rewalkSemantics`, and `SemanticsMemory` is what each walk leaves for the next.
- 444371c: A change in the shape of the tree no longer rebuilds the whole accessibility tree, and no longer sends every later sibling an update. The tree is rebuilt from the nearest record above the change, and anything inside it that nothing touched is taken back as it was: renumbered if it moved, never described again, and a transparent subtree (a block of a long document) taken back as a run without being walked. Updates that only renumber a record whose siblings kept their order are no longer sent, since a mirror that applies removals and adds in order already has it in place: inserting a paragraph in a 5,000-line document sent 4,266 patches to the main thread, and now sends 2. `diffSemantics` gains a companion, `dropIndexShifts`.
- d617d34: A laid-out subtree that moves without changing size is shifted instead of placed again. Boxes are absolute, so inserting a row near the top of a long list moved every row below it, and each one was placed again all the way down: an Enter in a 5,000-line document placed 9,572 nodes and took 18 ms of layout. It now places 7 and takes about 3 ms. `LayoutStats` gains `shifted`, the number of subtrees moved this way.
- 2c572e3: Shortcuts can bind the space bar. `shortcut({ keys: 'Space', … })` never fired before: a shortcut string splits on whitespace, so the key can't be written as `' '`, and the name `Space` was kept as a literal key name that no press ever matched. `Space` (and `Spacebar`) now mean the space bar, with any modifiers, and `formatShortcut` prints it back as `Space`.
- 84fe6d5: A focused text field keeps its editing keys. An application-wide shortcut on `Mod+Z`, `Mod+A` or a word or line move no longer fires while keys go to a field, so undo in a field undoes the typing rather than the app's last change. Other modified keys, and Enter in a single-line field, still reach the registry.
- e73a5fc: Scrolled content is drawn on a whole device pixel. The offset keeps the fraction, so a trackpad's small steps still add up, but Canvas2D drew the content at the exact offset, and text between pixels rasterised differently each frame, shimmering as a flick slowed down.
- 1de054a: A frame's layout agrees with a fresh one when content arrives under a flex item whose basis is its content. The item's basis was read from a child whose `height: 100%` had nothing to resolve against yet, and the same child, resolved on the next measure, was then treated as a relayout boundary, so rows arriving in a list never reached the basis. The column kept sharing its height as it had while the list was empty, until something unrelated (a theme change, a resize) laid it out from the top, and an application's header then shrank under the reader. A scroll view with no size of its own passes the same on to its content, since under a loose bound its size is its content's.
- 9341d31: A trackpad's steps are no longer smoothed one at a time. Chrome on a Mac reports a trackpad's legacy `wheelDeltaY` as three times its pixel delta, so a 40-pixel step looked like a mouse wheel's detent and was animated while the steps around it weren't, which stuttered a flick, most of all as it slowed. Once an event that doesn't look notched arrives, the wheel is taken to be precise while events keep coming.
- 2e3e56d: A colour that's neither a palette name the node's theme carries nor a colour now warns on the console, once a name, instead of painting nothing in silence. The issue tracker used a `surfaceRaised` that no theme has, in six places; none of them ever painted.
- db1a6a1: A wrapping row's minimum height is all its lines, not its tallest item. In a column beside a sibling that grows, a wrapping row (a filter bar of chips, say) was squeezed to its first line and the rest spilled out over whatever came next. CSS counts every line, and so does this now.

## 0.4.2

### Patch Changes

- d27e076: **The wheel scrolls an editable that overflows.** A multiline field with a fixed
  height, or an unwrapped one narrower than its line, followed the caret and
  nothing else: a wheel over it did nothing. It now scrolls the field's text on
  either axis, clamped where the caret-follow offset is and without moving the
  caret, and a wheel the field has no room for chains to the scroll container
  around it, as one from a scroll container's end does.

  A multiline field also shows the overlay scrollbar a scroll container does,
  fading when idle, revealed by hovering its edge, and draggable once it shows.
  While hidden it takes no presses, so a click at the end of a line still places
  the caret. A single-line field draws none.

  `scrollRange(record, axis)` is the furthest a record can scroll, the one answer
  the layout engine's clamp, the scrollbars and the scroll sinks now all read.

- d6c52da: **`scrollWith`: a container that scrolls in step with another node.** Binding a
  container's `scrollY` to what `scrollPosition` reports leaves it a frame behind,
  because the report arrives after the frame is laid out. A line-number gutter
  beside a field, or a row header beside a grid, has to line up on every frame.
  `scrollWith` names the node to follow and `scrollWithAxis` the axes (`both` by
  default); the follower takes the leader's effective offset in the same layout
  pass that settles it, whatever moved the leader. It ignores its own offset on a
  followed axis, shows no scrollbar, and passes a wheel over it to the leader. An
  `overflow="hidden"` box that follows is scrolled all the same, as script scrolls
  one in CSS.

  `scrollPosition` on an `<editabletext>` reports how far the field has scrolled
  its own text, from the wheel, its scrollbar, the caret or a clamp.

## 0.4.1

### Patch Changes

- **Scroll layers: a scrolled container is shifted, not redrawn.** On Canvas2D,
  when a frame's only change is a scroll container's offset by a whole number of
  device pixels, the renderer copies the pixels it already drew inside it over by
  the scroll distance and redraws only the strip that came into view —
  pixel-for-pixel identical to a full redraw, and several times cheaper in
  software rendering. A layer is built only after the container has scrolled on a
  few quiet frames running (`scrollLayerSettleFrames`, default 3), so a
  virtualised list that mounts rows as it scrolls never builds one. Anything else
  — a fractional smooth-wheel offset, a zoom, content that changes as it scrolls,
  a caret or video inside — is drawn directly as before.
  `Canvas2DRendererOptions.scrollLayers` turns it off. WebGPU is unchanged.

  **Pictures that change every frame are no longer rasterised every frame.** On
  Canvas2D, a painter's recording whose drawing changed this frame is replayed
  straight onto the frame and rasterised only once it has held still for four
  frames, so a live layer is never turned into a bitmap it throws away. A picture
  seen for the first time, resized or re-themed is still rasterised at once.
  `PaintStats` counts the replays as `direct`.

  **A held mouse click is still a click.** A mouse press held past the long-press
  delay lost its Click, so a deliberate, slow press on a button did nothing. A
  mouse long press is now claimed only when a listener takes it (`preventDefault`
  on `LongPress`) or it moves into a Drag. A finger's hold is claimed as before.

  **`overscrollBehavior="contain"` keeps the wheel in a mounted app.** It was read
  from the tree's topmost node, which in a mounted app is the runtime's wrapper,
  not the app's root, and mid-chain it was honoured only on scroll containers. It
  is now honoured on any ancestor of the target, so a pan-and-zoom canvas can keep
  a ctrl-wheel or trackpad pinch from zooming the page.

## 0.4.0

### Minor Changes

- **`DoubleClick`, dispatched after a second Click on the same node.** The pointer
  controller pairs Clicks on the same node within 500 ms and 4 px — the window the
  editing and selection controllers already use for a word — and dispatches
  `DoubleClick` after the second, as the DOM's `dblclick` follows its `click`. A
  press that became a drag or was cancelled spends the pair.

  `onDoubleClick` on any element; `fireEvent` gains `doubleClick` and
  `contextMenu`.

- **A menu opened at a point stays on the screen.** A context menu's point was a
  top and a left and nothing more, so a menu asked for near the bottom or right
  edge opened off the screen.

  The layout engine gains `anchorPoint`, a point placed beside as an anchor of no
  size would be — the same flip and clamp — and overlays a `point` option that
  uses it. `Menu`'s `at` opens below and to the right of the point, and above or
  to the left when there is no room.

  Found by a spreadsheet's status bar, whose menu opened below the window.

### Patch Changes

- **An absolute box past its containing block keeps its explicit size.** With no
  room left on an axis, the loose constraint an absolute child was measured under
  came out `(0, 0)`, which reads as tight, and a box with an explicit width or
  height was laid out at zero on that axis — where one pixel of room would have
  left it whole.

  An explicit size is the box's own, as in CSS; the block no longer caps it.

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

- 025321a: **A finger can scroll a surface on both of its axes.** `UiTouchScroller` picked one
  axis per container from its flex direction, exactly as `UiWheelController` did
  before it was fixed, and dropped the other. So a viewport whose content overflows
  in both directions — a spreadsheet's, which is one `ScrollView` over content wider
  and taller than itself — could not be dragged sideways at all.

  Each axis is now asked separately whether the container has room, through a
  `hasScrollRoom` the wheel and the touch paths share rather than write twice, so
  the two cannot drift on which container takes a gesture. A fling coasts per axis
  and each axis passes the threshold on its own, so a diagonal throw coasts on both
  and a vertical one does not drift sideways by whatever the thumb happened to do.

## 0.2.1

## 0.2.0

### Minor Changes

- be07839: **A clip can be driven now.** `videoSource` sealed its playback inside a
  closure, so a video was two booleans: `loop` and `autoplay`, and no
  pause, no seek, no rate, and no way to read where it was. Anything that
  wanted a transport had to supply a `VideoResolver` of its own and drive
  the position itself.

  `VideoTransport` arrives through `onReady`, because a playback does not
  exist until a file has been fetched and a decoder configured, and a
  modifier attaches long before either. It carries `play`, `pause`,
  `seek`, `setRate`, `setVolume`, `setMuted` and `retry`, and the
  position, duration and state to read back.

  Nothing on it is reactive, deliberately. `gesso-core` has no cells, so
  it reports through `onChange` and the tier above wraps it in whatever
  its own state primitive is. `onChange` does not fire as the position
  moves: that happens on every frame of every clip, and a listener woken
  sixty times a second to move a scrubber by less than a pixel is how a
  video costs an application its frame budget. Read the position on the
  frames you are already drawing, or extrapolate it as `VideoControls`
  does, at ten a second.

  **A clip scrolled out of view stops decoding.** A hidden tab already
  stopped one, at the animation driver, but within a visible page nothing
  did, so a page of clips cost the sum of all of them however few were on
  screen. It never seeks, so coming back into view resumes rather than
  reloads, and a box laid out to nothing counts as not measured yet
  rather than as hidden.

  **This is the minor, and it is one line of it.** `UiModifierHost` gains
  a required `viewportBox()`, which is what the visibility rule is built
  on. A modifier receives a host rather than implementing one, so an
  application is unaffected; anything that implemented the interface
  itself has one method to add. The budget that interface documents is
  deliberately narrow, and the case for widening it is that a decoder, a
  poller, or anything else that costs whether or not it is looked at has
  no business running for a node a thousand pixels off the bottom.

  `VideoClock` is the seam for a clip whose time belongs to something
  else. Video drops frames and nobody can tell; audio can neither drop
  nor resample without being heard, so where the two must agree the sound
  leads and the picture follows. It is a seam rather than an
  implementation because `AudioContext` does not exist on a worker.

### Patch Changes

- be07839: **A 24fps clip played at 20 on a 60Hz display**, dropping one frame in
  six, for ever, on the commonest clip rate there is.

  An animation that declares `stepMs` is declaring a rate, and the driver
  was treating it as a gap between samples. Frames arrive on the
  display's refreshes, so a sample is nearly always served a little after
  it was due; measuring the next step from when it was _served_ rounds
  the period up to a whole refresh and then keeps the rounding. 41.67ms
  wanted, the refresh at 33.3ms too early, the one at 50ms serves it, and
  the next step measured from 50. The period is not 41.67ms but 50ms.

  The ideal time now advances by exactly `stepMs`, so the served times
  alternate between 33.3 and 50 and average out to the rate that was
  asked for. A rate that divides the refresh exactly was never in
  trouble, which is part of why this went unnoticed: 30fps on 60Hz was
  always right.

  Falling a whole step behind resynchronises rather than catching up. A
  stall or a hidden tab leaves a backlog whose samples are, for a video,
  pictures already past.

  None of this touches a value. A tween's output has always been a pure
  function of elapsed time, so nothing was shown at the wrong moment;
  what was wrong is how often anything was shown at all, which no
  assertion about values could have caught.

- be07839: **A clip you can seek, and a file you need not hold all of.** The media
  tier could play a looping clip from the beginning and not much else.

  A seek was a rewind: going backwards reset the decoder to sample zero,
  so reaching three quarters of the way through a clip decoded the other
  three quarters first. It now starts at the sync sample covering the
  target and throws away the frames between, so the cost of a seek is one
  group of pictures. Measured in a browser at 13 to 22ms for a 1280x992
  H.264 clip on a software decoder.

  **Presentation times are rebased to zero**, which sounds like
  housekeeping and was a clip that would not show its first frame.
  Anything encoded with B-frames has its first picture a reorder depth
  into the file: a six second clip at 24fps reports 6.083s and has
  nothing at all due at position zero. `present(0)` therefore found no
  frame, and since a paused clip never asks again, a still stayed blank
  for ever. Playing clips hid it by advancing past 83ms within two
  frames.

  Converting a decoded frame to a bitmap is asynchronous, so `present`
  returns having chosen a frame that is not drawable yet. The surface now
  says when one actually lands, through `VideoPlayback.onFrame`. Without
  it a scrub on a paused clip moved the scrubber and left the picture
  where it was.

  **Fragmented MP4 is read**, out of `moof`/`traf`/`trun` with defaults
  from `trex`, which is what a DASH or HLS segment is. Audio tracks are
  read too, through `demuxMp4Audio`, so a player can know whether to
  offer a mute button, though nothing here plays one. AV1 and VP9 codec
  strings are assembled from their configuration records rather than
  guessed: `av01` on its own is not a codec string, and a file reported
  that way never played at all.

  **A file need not be held whole.** `DefaultVideoResolver` takes a
  `fetchRange` as well as a `fetch`, and they are two products rather
  than a fast path and a slow one: a fifteen second loop is simplest held
  in one buffer, and an hour of video is a gigabyte nobody will watch all
  of. Given ranges, the resolver walks the top-level boxes to find the
  `moov` whether it is at the front of the file or the back, and media
  follows the decoder through `ByteSource`, whose `read` is synchronous
  and may answer null because the decoder is fed from inside a frame.

  `parseWebVtt` and `cueAt` read a caption track. They never throw: a
  caption file is content, usually someone else's, and one malformed cue
  in a hundred is not a reason to show none of them.

- be07839: **The render worker asks the compositor itself.** `UiHostFrameClock`
  was built on a premise that expired: that `requestAnimationFrame` is
  tied to the compositor and exists only on the main thread, which is why
  the shell ran a loop and forwarded a tick per refresh.

  `DedicatedWorkerGlobalScope.requestAnimationFrame` has been in Chrome
  since 69, Firefox since 99 and Safari since 16.4, which made it
  baseline in March 2023. Measured in a render worker: a median interval
  of 16.70ms with a range of 16.6 to 16.8, which is vsync and not a
  timer. Its timestamps are on the worker's own `performance.now()`
  timeline, so nothing needs translating.

  Counting `requestAnimationFrame` calls on the main thread over three
  seconds: **180 before, 0 after.** The shell is out of the frame path
  entirely, and with it goes the part of the design that was least
  defensible, that a worker's heartbeat depended on the thread the worker
  exists to be independent of. A blocked page used to stop the render
  worker's frames until a stall watch noticed.

  The forwarded path stays, feature-detected, for an older browser and
  for a nested worker on Chromium, which has no frame callback of its
  own. The contract is the same either way. Both stop for a hidden tab,
  which is not luck: a worker's animation frames are serviced by its
  owner window's rendering, and a window that is not rendering services
  none.

## 0.1.0

First public release.

The engine: the retained UI graph, typed properties and dirty flags; a layout
engine covering flexbox in full, CSS Grid with typed tracks, absolute, relative
and sticky positioning and overflow; one paragraph algorithm shared by the
engine and both renderers; `Canvas2DRenderer` and `WebGPURenderer` behind one
`UiRenderer` interface; pointer, wheel, keyboard, focus, gesture and
hit-testing input; and `UiEnvironment` for typed, scoped, reactive theming.

Layout is checked against headless Chrome: 239 generated cases agree within
0.1 px, with the divergences that remain pinned by name. Text breaking is
checked the same way across 124 paragraphs in seven faces, including CJK,
Arabic, Hebrew, Devanagari, Thai and emoji.

`engine.explain(node)` answers why a box is the size it is, in sentences, in
the order the rules applied.

Also in this release: the half of the accessibility mirror that lives below a
component. `UiEditingController.replaceText` is new, so a value set by an
assistive technology arrives as ordinary editing.
