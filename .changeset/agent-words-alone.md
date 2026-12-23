---
'gesso-framework': minor
'gesso-vite-plugin': minor
---

An agent's call over MCP is answered in words alone by a tool that lists no `outputSchema`: the application's own tools, `tokens_view`, `render_frame` and the component catalog. A tool of the application's can list one (`AgentToolDefinition.outputSchema`), and its data is sent. A program that reads a tool's data without one asks for it with `_meta: { 'gesso/structured': true }` (`STRUCTURED_META`).
