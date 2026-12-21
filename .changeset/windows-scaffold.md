---
'gesso-vite-plugin': patch
'create-gesso-app': patch
---

Two fixes found by the first Windows run of the desktop template. `gesso-channels --check` no longer reports a described module as out of date only because Git checked it out with CRLF line endings. `create-gesso-app --local` now starts `pnpm` through `cmd` on Windows, where it is a `.cmd` shim and failed with `ENOENT`.
