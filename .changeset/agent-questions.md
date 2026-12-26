---
'gesso-framework': patch
'gesso-vite-plugin': patch
'gesso-electrobun': patch
---

Only the person answers a question about an agent's command. While one is open, for a `@confirm` command or a control marked `agentConfirm`, the screen tools that act (`ui_press`, `ui_type`, `ui_focus`, `ui_key`) are refused for every agent connected, whichever dialog the question is in, and the ones that read still answer. What the person approved is done to the control they were asked about, or not at all. An arrow key on a marked slider, or another control whose value it changes, asks as any other key does.

The person is now also asked before a command that has no description, and before one `serve` is given `confirm` wording for. An application whose channels are described, by the Vite plugin, `gesso-channels` or `describeChannel`, asks where its contract says to, as before. One whose channels are not described asks before every command, and refuses them where it gave agents no `confirm`: describe the channels.

The dev server's agent endpoint answers agents on the machine it runs on, also when it listens on the network with `--host`. To let one on another machine in, set the plugin's new `agentToken` and have the agent send it as `Authorization: Bearer <token>`. A page open on this machine answers an agent before one open on another; `windows_use` still picks any.

`render_frame` draws modules from where the project is served.
