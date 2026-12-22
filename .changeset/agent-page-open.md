---
'gesso-framework': patch
'gesso-vite-plugin': patch
---

A page says it is open to an agent once its app is mounted and lists its tools, also when the page loaded before its dev server could hear it. A dev server started again holds an agent's calls while its page comes back, rather than refusing them.
