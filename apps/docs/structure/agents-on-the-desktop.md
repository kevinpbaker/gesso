---
description: "Let an AI agent operate an Electrobun desktop app: serve its channels over MCP from the main process, relay each window's screen tools, describe the contracts ahead of time, and keep a covered window answering on macOS."
---

# Agents in a desktop app

A [desktop app](/structure/desktop-windows) serves its channels from Electrobun's main process, so that is where an agent connects. `serveDesktopAgent` from `gesso-electrobun/desktop` serves the same [agent surface](/structure/agents-and-mcp) as a web app's, over MCP with `Bun.serve`. A project from `create-gesso-app --template electrobun` has this wired already, in `src/main/agent.ts`, for development builds only.

## Serving the channels

```ts
import { Utils } from 'electrobun/main';
import { createDesktopApp, messageBoxConfirm, serveDesktopAgent, windowsChannel } from 'gesso-electrobun/desktop';
import { serve } from 'gesso-framework';

const stock = serve(Stock, stockSource(store));

const app = createDesktopApp({ channels: window => [stock, windowsChannel(app, window)] /* , open: … */ });

const agent = serveDesktopAgent([stock], {
  name: 'juniper-stock',
  token: installToken, // made once for each install, and kept where only this person can read it
  confirm: messageBoxConfirm(Utils.showMessageBox)
});
console.log(
  `claude mcp add --transport http juniper-stock ${agent.url} --header "Authorization: Bearer ${installToken}"`
);
```

It listens on `127.0.0.1:7310`, or on the next free port of the nine after it, and refuses any request that carries an `Origin`, which is how a web page the person has open would reach it. It answers only requests addressed to the loopback names, so a rebinding DNS name cannot reach it either.

`messageBoxConfirm` puts a `@confirm` command to the person in the operating system's own dialog: the question, its detail and the agent that asks, with Decline as the first and default button, so Enter and Escape both decline. Without `confirm`, such a command is refused. While the person is being asked, a window's screen tools take no action, so a `confirm` of your own that asks in a window is answered by the person too.

Pass the channels in rather than letting the server read them from the app, because the per-window ones are about a window an agent does not have. `serveDesktopAgent` also takes `mcpHandler`'s `prompts` and `around` ([serving agents](/structure/agents-serving)).

## Who may connect

Those checks keep web pages out, and not the other programs on the machine: any of them can reach the port and send the headers it expects. **Always pass a `token`**, and a request without it is refused with 401. The template makes one with `randomBytes` the first time the app runs and keeps it in the app's data folder, readable by that person's account only, so an agent stays connected from one run to the next. A program running as the same person can still read that file, as it can read the rest of what the app keeps for them.

The template starts the server only when `Updater.getLocalInfo()` answers `dev`, so a build made with `hutch run build` serves no agents. To offer agents in a release, make it something the person turns on, and show them the line to connect with, because nobody reads the console of an app they installed.

Apps made from the template before this did neither: they serve every program on the machine, in every build. To bring one up to date, take [`agent.ts`](https://github.com/kevinpbaker/gesso/blob/main/packages/create-gesso-app/templates/electrobun/src/main/agent.ts) from the template, and call its `startAgent` where `src/main/index.ts` calls `serveDesktopAgent`.

## Describing the contracts ahead of time

Electrobun bundles the main process with its own build, which takes no plugins, so the Vite plugin never sees the contracts there. `gesso-channels`, a command in `gesso-vite-plugin`, describes them ahead of time:

```bash
gesso-channels src/shared/Stock.ts --out src/shared/channels.described.ts
```

It reads the contracts with the same checker and writes a module that attaches each schema when imported; the main process imports it once. `--check` writes nothing and fails when the module is out of date. In the template, every script that builds runs it first, and `hutch run typecheck` runs the check.

## Relaying the window's screen

The [screen tools](/structure/agents-on-the-screen) (`ui_*`, `tokens_view` and `render_frame`) are answered by each window's render worker, which the main process cannot reach. The window's page can, and already talks to the main process over the RPC, so it relays them:

```ts
// in the window's page
import { relayScreenAgent } from 'gesso-electrobun/view';

const app = createApp({/* … */});
const relay = relayScreenAgent(app, message => view.rpc?.send.screenAgent(message));
// in the RPC's message handlers: screenAgent: message => relay(message)
app.mount(host);

// in the main process
import { createScreenAgent } from 'gesso-electrobun/desktop';

const screen = createScreenAgent();
// for each window: const relayed = screen.attach(message => window.webview.rpc?.send.screenAgent(message));
// in that window's RPC handlers: screenAgent: message => relayed.receive(message)
const agent = serveDesktopAgent(channels, { screen: dev ? screen.surface : undefined });
```

Only the screen tools cross, because the main process already serves the channels. An app whose state lives in its window, such as an editor with nothing in the main process to serve, passes `createScreenAgent({ windowChannels: true })` so the window's channels cross too. Agents operate the window attached last.

Offer the screen in development, not to every agent that holds the token: pressing the screen's buttons is everything the person can do, including clicking through a confirmation the screen draws that is not marked `agentConfirm`. `render_frame` loads a module from where the window is served; a window whose modules are served from elsewhere says where with `renderRoot(App).loadModulesWith(path => import(...))`.

## A window behind another app's, on macOS

An agent usually works while the person is in their AI app, with your window behind it. WebKit stops a covered window's page after about four minutes, so the screen tools and any window-held channels wait until the window comes forward. Channels served from the main process are not affected. Call `keepRunningWhenCovered` on the window's web view, as [Gesso on Electrobun](/structure/gesso-on-electrobun#what-macos-adds) shows.

A window that keeps running can also ask its questions where nobody sees them: a `@confirm` asked in the app's own dialog, or an `agentConfirm` control, opens a dialog in a window that may be behind the AI app or on another Space, and the agent waits. `attach` takes `onAsking`, called while the window has a question on screen, and `askForAttention(ffi)` bounces the app's Dock icon until the person brings the app forward:

```ts
import * as ffi from 'bun:ffi';
import { askForAttention } from 'gesso-electrobun/desktop';

const relayed = screen.attach(message => window.webview.rpc?.send.screenAgent(message), {
  onAsking: () => {
    const why = askForAttention(ffi);
    if (why !== null) console.warn(`The person is not told the app is asking: ${why}`);
  }
});
```

## The project's components

The [design tools](/structure/agents-designing) can be served from the main process too. `gesso-vite-plugin/catalog` carries the catalog without Vite, and `serveDesktopAgent` offers it after the channels and the screen, adding its instructions to the app's:

```ts
import * as fs from 'node:fs';
import { openCatalog } from 'gesso-vite-plugin/catalog';

const catalog = await openCatalog({ root: projectRoot, fs });
const agent = serveDesktopAgent(channels, { screen: screen.surface, catalog: catalog ?? undefined });
// on quit: catalog?.dispose();
```

`openCatalog` answers null when TypeScript 7 is not installed, because the checker reads the components. Given `fs`, it watches `root`, so a component saved in a new file is in the next answer. Like the screen tools, it belongs in development or in a tool that works on a project on the person's own machine: a packaged app has no TypeScript in it.

## Limits

- **The screen needs the window's relay.** Without `relayScreenAgent` and `createScreenAgent`, an agent gets the channels only.
- **On Windows only the channels have run, in CI.** The check of the scaffold is refused without a token and sends its commands with one ([Gesso on Electrobun](/structure/gesso-on-electrobun#checking-the-template)). The screen and catalogue tools have not run there.

## Next

[Serving agents](/structure/agents-serving): the server's guards, scopes, prompts and WebMCP.
