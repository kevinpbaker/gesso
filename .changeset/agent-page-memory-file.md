---
'gesso-vite-plugin': patch
---

A dev server started in a new process lists the page's tools before the page answers. What the page last listed is kept in a file in the server's cache folder as well as in the module. Before, a server that an agent host renewed listed only its own tools until the page answered, and an agent that listed its tools while the page reloaded kept only those.
