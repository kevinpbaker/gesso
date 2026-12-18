---
'gesso-vite-plugin': patch
---

An agent's call no longer fails because the page reloaded under it, as a page does when the application's source changes. A tool's call made while the page is gone waits up to `reloadWaitMs` (default 30 seconds) for it to come back. A call the page went before answering is sent to the page that comes back, once, if the page had not taken it or the tool is marked read-only. For any other tool, the agent is told the call may or may not have been done, and to look before calling it again. Before, the agent was told to call again, or that no page was open.
