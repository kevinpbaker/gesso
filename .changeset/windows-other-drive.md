---
'gesso-vite-plugin': patch
---

The component catalog reads a Windows project whose tsconfig is on another drive. A whole path that starts with a drive (`C:/…`) was taken as one from the project's root, so the tsconfig was not found and the catalog said the project had no components. A root or tsconfig written with `\` is read too, and `openCatalog` leaves out `node_modules` in what Windows says changed.
