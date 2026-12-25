---
'gesso-vite-plugin': patch
---

An application built with the plugin takes rxjs's modern build in place of its ES5 one, through the `es2015` export condition. A render worker that draws one `Text` is 257.8 kB gzipped instead of 259.3, and 299.5 instead of 301.3 from the published packages. `workerConditions: false` turns it off, with the `worker` condition.
