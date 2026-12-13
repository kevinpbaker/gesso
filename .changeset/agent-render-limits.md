---
'gesso-framework': patch
---

The agent's tool list takes `render_frame`'s picture limits from a module of their own, `agent/renderLimits.ts`, not from `agent/render.ts`. Taking them from `render.ts` put its drawing graph in a desktop app's main process, where Bun's bundler left the theme modules lazy and never set up: the app failed on start with "undefined is not an object (evaluating 'parseCache.get')".
