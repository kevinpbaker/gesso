---
'gesso-vite-plugin': minor
---

`checkerIdleMs` closes TypeScript's checker after that many milliseconds without a read, and the next read starts a new one (default 0, never). The checker reads channels and the component catalog; its process holds about half a gigabyte for a real project, which an editor that keeps several dev servers open can give back while nobody asks. A read after the close costs what the first one did, and sees every file as it is on disk then.
