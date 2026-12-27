# gesso-react

## 0.14.1

### Patch Changes

- Updated dependencies [ab79459]
- Updated dependencies [f47eeab]
- Updated dependencies [3179efc]
- Updated dependencies [3f3ed73]
  - gesso-framework@0.14.1

## 0.14.0

### Patch Changes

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

- 4f5fff4: A Gesso app can be one panel of a page that is not Gesso's. `embedSurface(element, options)` from the new `gesso-framework/embed` entry mounts an app with the defaults a shared page needs: history in memory, so the page keeps its address bar; the title and the leave warning sent to `onTitle` and `onLeaveWarning`, so the page keeps its own; and Tab able to leave. `hostChannels` serves channels from the page's own thread, its state as their views and its callbacks as their commands, alone or in front of an application worker that serves the rest. The new `gesso-react` package is the same as a component and a hook: `<GessoSurface>` mounts and disposes the app with the component, and `useHostChannel` gives it a component's props and callbacks.

  Tab can leave an app at either end of its tab order. `createApp({ tabExit: true })` moves the page's focus to the control beside the host when Tab passes the app's last stop, or Shift+Tab its first, and Tab from the page lands on the app's first or last stop. It used to wrap inside the app, which in a page with other controls was a keyboard trap. A trap such as a dialog still wraps. `UiFocusManager.edgeExit` and `GessoRuntime.onTabExit` are the runtime's half. `createApp` also takes `onTitle` and `onLeaveWarning`, for any app whose page is not its own.

### Patch Changes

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
