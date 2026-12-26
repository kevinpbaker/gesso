---
'gesso-electrobun': patch
'create-gesso-app': patch
---

A desktop save that fails leaves the file it would have replaced as it was. `NativeService.saveFile` now has the new file written beside the old one, puts it on the disk and moves it into place, so a full disk or a crash part way no longer costs the old file. It keeps the file's permissions and owner, and a link still leads to it. For that moment the disk needs room for both files.

Applications that pass their own `writeFile` to `electrobunNative` get this with nothing to change. It is given the path of a new file in the same folder, with the same extension, rather than the path the person chose, so one that does more with `path` than write to it takes the chosen path from what `saveFile` resolves with. It should return its promise.

`replaceFile(path, contents)`, from `gesso-electrobun/desktop`, is the same for files the main process saves itself. Use it in place of `Bun.write` for a person's files.
