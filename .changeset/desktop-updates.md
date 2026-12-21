---
'gesso-electrobun': patch
'create-gesso-app': patch
---

Ship an Electrobun application, signed and self-updating. `keepUpToDate` in `gesso-electrobun/desktop` looks for a newer release shortly after launch and every six hours, downloads it in the background and asks with a native dialog (`messageBoxRestart`, Later by default) before restarting into it; it does nothing in a dev build or one with no release url. The Electrobun template now calls it, signs and notarizes on macOS and signs on Windows when the build's environment carries the credentials, and comes with a release workflow that builds all six desktop targets from a `v<version>` tag onto a draft GitHub Release, plus a `RELEASING.md` that lists every credential and where it comes from.
