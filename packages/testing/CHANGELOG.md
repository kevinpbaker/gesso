# gesso-testing

## 0.14.1

### Patch Changes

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

### Patch Changes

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

- f539fbe: A screen reader can scroll a Gesso app and step its values.

  - **Scrolling.** The hidden element for anything that scrolls now scrolls itself, and the app follows it. A reader's cursor moving on to something out of sight brings it into view, its page commands work, and a lazy list makes the next rows as it is read. Before, only moving focus scrolled anything. A scroll container with no role and no label has a record of its own, without either.
  - **Values.** "Increment" and "decrement" on a slider, and in Safari on a number field, now step that control, wherever focus is. The key Chrome and Safari make for it used to go to whatever had focus. A component of your own that answers the arrow keys needs only a role and a `valueNow`.

  A scrolled frame also sends less: how far the container is scrolled, and no longer every row's box.

  If you read `onSemantics` updates yourself, `boxes` no longer has what only scrolled. Take each container's place from `scrolls`, and add `scrolled` to a box to get one that a scroll does not change. `UiSemanticsAction` has the new actions `increment`, `decrement`, `scroll` and `key`.

- fe890dd: The code that reads and draws SVG files loads with the first `Image` given one, side by side with the file, instead of before every app's first frame. A render worker is about 8 kB gzipped smaller to start. `parseSvg`, `svgPaint` and `drawSvg` are exported as before. In a test, `settle()` waits for it.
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

### Patch Changes

- b6ef2a4: An autocorrection or a spelling suggestion replaces the word it corrects. It was inserted at the caret, beside the word, so "teh" corrected to "the" became "tehthe". The caret stays where it was, and the correction is one undo step. `onBeforeInput` hears which word in the new `event.replaces`, and `fireEvent.beforeInput` takes the same as its third argument.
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

### Patch Changes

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

### Patch Changes

- ff62a0e: `renderTest`'s canvas double now reports its transform, as a browser's context does. Without it, the renderer could not say where on the surface something was drawn. Every caret blink and fading scrollbar counted as drawn somewhere unknown and made the next frame whole, which no browser does. Pictures and decorations were also not put on device pixels. A spec that counts whole frames, or reads an image's exact drawn size, now sees what a browser draws: an image's edges are within a pixel of the exact scale.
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

### Patch Changes

- 58c1378: `GessoMatchers` is exported from `gesso-testing/matchers`, for a project that takes Gesso's packages from their source in another checkout and so has to declare the matchers on its own `vitest`.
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

- gesso-core@0.8.4
  - gesso-framework@0.8.4

## 0.8.3

### Patch Changes

- d0edb10: `settle()` now waits for three turns in a row with no frame asked for before it calls the tree quiet. It returned after one quiet turn, so after a command to a channel served with `serveForTest` it sometimes returned before the patch came back, and the next query failed now and then.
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

- Updated dependencies
- Updated dependencies [5df787f]
- Updated dependencies [f2dc13c]
- Updated dependencies
  - gesso-core@0.8.1
  - gesso-framework@0.8.1

## 0.8.0

### Patch Changes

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

### Patch Changes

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

- Updated dependencies [0e62c11]
  - gesso-framework@0.6.29
  - gesso-core@0.6.29

## 0.6.28

### Patch Changes

- gesso-core@0.6.28
  - gesso-framework@0.6.28

## 0.6.27

### Patch Changes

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

- Updated dependencies [fcf0d04]
  - gesso-core@0.6.17
  - gesso-framework@0.6.17

## 0.6.16

### Patch Changes

- 4eed2fd: A node can take text without being a field: `textInput` makes it a surface that keeps and draws its own text, such as a code editor, and receives typed text through `onBeforeInput`, IME composition through the new `onCompositionStart`, `onCompositionUpdate` and `onCompositionEnd`, and the clipboard through `onPaste` and its state's `clipboard`. Keys belonging to an open IME composition (the Enter that commits a candidate, the arrows that choose one) are no longer forwarded as keys, which inserted a line on commit in a field too. A key whose `onKeyDown` called `preventDefault()` now keeps its text out, as in a browser; `UiKeyboardEvent.textFollows` says whether text follows a key at all. `fireEvent` gains `beforeInput`, the composition events, `copy` and `cut`.

  Key events carry `code`, the physical key (`KeyZ`), so a shortcut can match Option+Z on a Mac, where the key is `Ω`.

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

- gesso-core@0.6.6
  - gesso-framework@0.6.6

## 0.6.5

### Patch Changes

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

### Patch Changes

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

- Updated dependencies [77195a4]
- Updated dependencies [6b71716]
- Updated dependencies [581cf89]
- Updated dependencies [13c096f]
- Updated dependencies [db7040b]
  - gesso-core@0.5.1
  - gesso-framework@0.5.1

## 0.5.0

### Minor Changes

- b43ada6: A frame that throws now fails the test: `renderTest`'s `frame()` and `settle()` throw the error from the frame that ran it, where before the frame was abandoned as it is in an application and the test went on against the last good picture. `allowFrameErrors: true` keeps the old behaviour for a test about that recovery.
- b7c9514: A paste carries the clipboard's HTML along with its text. The shell read only the plain text, so a copy from a web page or a document arrived without its headings, lists and links. `UiBeforeInputEvent`, `UiPasteEvent` and an editing group's edit now have `html` (null when the clipboard had none); the field still inserts the plain text, and an editor that keeps structure can cancel that and convert the HTML. `fireEvent.paste` takes the HTML as a second argument.

### Patch Changes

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

- Updated dependencies
- Updated dependencies
  - gesso-core@0.4.1
  - gesso-framework@0.4.1

## 0.4.0

### Minor Changes

- **`DoubleClick`, dispatched after a second Click on the same node.** The pointer
  controller pairs Clicks on the same node within 500 ms and 4 px — the window the
  editing and selection controllers already use for a word — and dispatches
  `DoubleClick` after the second, as the DOM's `dblclick` follows its `click`. A
  press that became a drag or was cancelled spends the pair.

  `onDoubleClick` on any element; `fireEvent` gains `doubleClick` and
  `contextMenu`.

- **The coordinate path names the device, so a spec can press with a finger.**
  `fireEvent.pointerDown`, `pointerMove` and `pointerUp` take
  `pointer: 'mouse' | 'touch' | 'pen'`, passed to the controller as a
  `UiPointerDevice` with the ids a browser gives each. A mouse when absent, as
  everywhere.

  Every touch behaviour the engine has — a pan that scrolls, a long press that
  asks for a menu, the finger's slop — was reachable only from a shell until now.

### Patch Changes

- **`toHaveText('')` matches a field that is empty.** `textProperty` answers
  `undefined` for empty text, so that `getByText` does not find every empty node
  on the page — and `toHaveText` used it directly, so asserting that a field had
  been emptied failed with "it has none". That was true, and not the answer to the
  question asked of one node.

  The matcher now reads a node whose value or text is the empty string as showing
  `''`, and the queries keep their rule.

  Found by gessosheet, whose rules bar spec had to assert an emptied field
  indirectly.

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

### Patch Changes

- Updated dependencies [025321a]
- Updated dependencies [025321a]
- Updated dependencies [025321a]
  - gesso-framework@0.3.0
  - gesso-core@0.3.0

## 0.2.1

### Patch Changes

- gesso-core@0.2.1
  - gesso-framework@0.2.1

## 0.2.0

### Patch Changes

- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
- Updated dependencies [be07839]
  - gesso-core@0.2.0
  - gesso-framework@0.2.0

## 0.1.0

First public release.

`renderTest(root)` builds, lays out and describes a tree on a manual clock,
then answers `getByRole`, `getByLabel` and `getByText` -- with `query`,
`getAll` and `find` variants -- from the very semantics tree the accessibility
mirror hands to the platform. There is no second definition of what a control
is for a test to drift away from.

It also carries `fireEvent` (pointer, wheel, keyboard, focus and typing, all
through the real controllers), `getLayout`, `explainText`, `settle` and a
`debug()` print of the tree.

The root entry imports no test runner, so it works under Vitest, under
`node:test`, or in a plain script. The matchers -- `toHaveBox`, `toHaveText`,
`toHaveSemantics`, `toHaveFocus` -- are behind `gesso-testing/matchers`,
because `expect.extend` is a side effect on a global. A `toHaveBox` that
misses prints the node's layout explanation beneath it.
