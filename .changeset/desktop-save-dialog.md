---
'gesso-framework': minor
'gesso-electrobun': minor
'create-gesso-app': minor
---

`NativeService.saveFile({ name, contents, accept })` asks where to save a file and writes it there. A desktop window shows the system's own save dialog, which Electrobun does not have: `NSSavePanel` on macOS, `GetSaveFileNameW` on Windows, and on Linux the desktop portal's, or `zenity` or `kdialog` without one. A browser tab uses its save picker, or a download. The answer tells a save that failed from one the person cancelled. The main process can ask for itself with `showSaveDialog` from `gesso-electrobun/desktop`.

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
