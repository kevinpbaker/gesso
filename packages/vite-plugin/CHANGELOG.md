# gesso-vite-plugin

## 0.14.1

### Patch Changes

- ab79459: Only the person answers a question about an agent's command. While one is open, for a `@confirm` command or a control marked `agentConfirm`, the screen tools that act (`ui_press`, `ui_type`, `ui_focus`, `ui_key`) are refused for every agent connected, whichever dialog the question is in, and the ones that read still answer. What the person approved is done to the control they were asked about, or not at all. An arrow key on a marked slider, or another control whose value it changes, asks as any other key does.

  The person is now also asked before a command that has no description, and before one `serve` is given `confirm` wording for. An application whose channels are described, by the Vite plugin, `gesso-channels` or `describeChannel`, asks where its contract says to, as before. One whose channels are not described asks before every command, and refuses them where it gave agents no `confirm`: describe the channels.

  The dev server's agent endpoint answers agents on the machine it runs on, also when it listens on the network with `--host`. To let one on another machine in, set the plugin's new `agentToken` and have the agent send it as `Authorization: Bearer <token>`. A page open on this machine answers an agent before one open on another; `windows_use` still picks any.

  `render_frame` draws modules from where the project is served.

## 0.14.0

### Minor Changes

- 678b0a7: The devtools panel opens inside your app while you develop it. Press `Alt+Shift+D`, or the button in the corner, and the node tree, a node's report, the streams, the workers' consoles and the frame profiler open beside the app, which gets smaller to make room. Before, the panel had to be put on the page by hand, or loaded as an extension built from the repository, and a desktop window could not have the extension at all.

  - **With `gesso-vite-plugin`** there is nothing to add: a dev server puts the panel in the page of a project that has `gesso-devtools` installed. `gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } })` changes the corner and the key, and `devtools: false` leaves it out. A browser that a test drives has no button.
  - **In a desktop window** made from the Electrobun template, `hutch run dev` and `hutch run start` have it. An app you already have needs `gesso-devtools`, a few lines in its view and `--mode development` on two scripts; [the devtools panel](https://gesso-docs.vercel.app/tooling/the-devtools-panel#in-a-desktop-window) has them.
  - **Anywhere else**, `mountDevtools(app)` from `gesso-devtools` is the one call.

  A production build has no trace of it. The panel in the page listens to nothing from outside the page; only `connectDevtools`, which the Chrome extension needs, still does.

  The frame profiler also says how often the display refreshes, beside the frames the app drew. `createApp` and `createSyncApp` apps say which `element` they are mounted in.

## 0.13.0

### Minor Changes

- 3ab0f3e: An agent's call over MCP is answered in words alone by a tool that lists no `outputSchema`: the application's own tools, `tokens_view`, `render_frame` and the component catalog. A tool of the application's can list one (`AgentToolDefinition.outputSchema`), and its data is sent. A program that reads a tool's data without one asks for it with `_meta: { 'gesso/structured': true }` (`STRUCTURED_META`).
- 3ab0f3e: `library_search` gives the 15 best matches and says how many there are; `from` goes on, and `most` asks for up to 50. A component that every word finds comes before one that a single word finds, and of two alike the more used one is first.

### Patch Changes

- 2669018: A page says it is open to an agent once its app is mounted and lists its tools, also when the page loaded before its dev server could hear it. A dev server started again holds an agent's calls while its page comes back, rather than refusing them.
- a86721a: An agent's call no longer fails because the page reloaded under it, as a page does when the application's source changes. A tool's call made while the page is gone waits up to `reloadWaitMs` (default 30 seconds) for it to come back. A call the page went before answering is sent to the page that comes back, once, if the page had not taken it or the tool is marked read-only. For any other tool, the agent is told the call may or may not have been done, and to look before calling it again. Before, the agent was told to call again, or that no page was open.
- 9ee8a21: An agent is told the application's own version as it connects, with the plugin's new `agentVersion` option; it was always told 0.0.0. The screen tools (`ui_*`, `tokens_view`, `render_frame`) say what they do in about half the words, as every session reads them before its first call.
- 615fa4e: library_search puts a component whose name the words say, and that many files use, before one whose text only has the words: "primary button dashboard" finds ButtonPrimary first. library_get lists ten of the files that use a component and how many there are, with `uses` to go on. A library_overview page is about 3k tokens.
- 07400b1: library_overview answers a big catalog a page at a time (about 14k tokens, text and structured content together), with its folders and how many each holds and the `from` of the next page, and `folder` lists one folder or library alone. Read whole, a catalog of 850 components was 560 KB, which Claude Code refuses as one answer. A catalog that fits on one page is answered as before.
- c6e9153: An application built with the plugin takes rxjs's modern build in place of its ES5 one, through the `es2015` export condition. A render worker that draws one `Text` is 257.8 kB gzipped instead of 259.3, and 299.5 instead of 301.3 from the published packages. `workerConditions: false` turns it off, with the `worker` condition.
- ae193cb: A component's uses include the file it is declared in, where that file draws it (a part drawn by the page beside it). The catalog left that file out of `usedIn` always, as it did when a use was found by name and the declaring file named every component it declared. Uses are found by the tags a file writes now, so a part drawn only in its own file was said to be used nowhere: in budsense-mockz, 114 of 550 components are drawn in their own file, and all 86 that the catalog said were used nowhere are among them.
- a6d61d7: Two fixes found by the first Windows run of the desktop template. `gesso-channels --check` no longer reports a described module as out of date only because Git checked it out with CRLF line endings. `create-gesso-app --local` now starts `pnpm` through `cmd` on Windows, where it is a `.cmd` shim and failed with `ENOENT`.
- 49cefff: The plugin finds a worker entry that ends in `.tsx`. It looked for `RenderWorker.tsx` and `AppWorker.tsx`, and for every other name only as `.ts`, so an application whose render worker was `worker.tsx`, which is what the README showed, failed to build with "found no render worker". Every name it looks for now works with either ending, `.ts` first.
- bc464b3: A worker's build puts the modules it loads at start and a lazy chunk also imports in a chunk of their own, `worker-shared`, so no lazy chunk imports the worker's entry chunk. WebKit runs a worker's entry again when a chunk imports it: in a render worker that was a second `renderRoot`, which took every message from the one drawing. Calcwright's desktop app on Linux drew its first frame and then answered no click, key or resize, and a resized window showed that frame stretched. A worker that loads nothing on demand is built as before, and an application that sets its workers' `codeSplitting`, `advancedChunks` or `manualChunks` keeps its own.

## 0.12.0

### Patch Changes

- 783f302: A dev server started in a new process lists the page's tools before the page answers. What the page last listed is kept in a file in the server's cache folder as well as in the module. Before, a server that an agent host renewed listed only its own tools until the page answered, and an agent that listed its tools while the page reloaded kept only those.
- 3cac2b5: The component catalog reads a Windows project whose tsconfig is on another drive. A whole path that starts with a drive (`C:/…`) was taken as one from the project's root, so the tsconfig was not found and the catalog said the project had no components. A root or tsconfig written with `\` is read too, and `openCatalog` leaves out `node_modules` in what Windows says changed.

## 0.11.1

## 0.11.0

### Minor Changes

- b281e40: `checkerIdleMs` closes TypeScript's checker after that many milliseconds without a read, and the next read starts a new one (default 0, never). The checker reads channels and the component catalog; its process holds about half a gigabyte for a real project, which an editor that keeps several dev servers open can give back while nobody asks. A read after the close costs what the first one did, and sees every file as it is on disk then.

## 0.10.0

### Minor Changes

- ae2cd97: An AI agent's `@confirm` command is put to the person in their own words, on the app's own screen, and an agent can tell a no from nobody being asked.

  - **Wording.** Text after the tag is the question, with `{parameter}` for an argument: `@confirm Delete the note {id}?`. For wording from the data, `serve(token, { confirm: { remove: id => ({ title, detail, action }) } })` (and `useChannel`'s `source`) words each command's question on the thread that owns the data. `AgentConfirmation` gains `question` and `agent`, the client's own name from MCP's `clientInfo`, which `mcpHandler` and the dev server now pass through.
  - **In-app dialog.** `renderRoot(App).useAgentConfirm(ask)` (and the single-thread builder's) asks on the canvas before the page's `window.confirm`. `gesso-components` adds `agentConfirmDialog()`, drawn with `Dialog`, and new projects use it.
  - **Answers.** `confirm` may answer `'approved' | 'declined' | 'unavailable'` or `{ unavailable: why }`, as well as a boolean. A hidden window, a browser that suppressed its dialog, an in-app question unanswered for `AGENT_CONFIRM_MS` (110 s) and an app with no way to ask now tell the agent that nobody could be asked and why, where they used to say the person declined or hold the call until it timed out.
  - `messageBoxConfirm` in `gesso-electrobun` shows the question, its detail and which agent asks, with the question's own word on its button.

- bf88d7b: Agents can hear changes without asking. A surface may `watch` (`AgentSurfaceChange`: a resource changed, or the tools did); `agentSurface` and `combineSurfaces` do. `mcpHandler` then opens MCP's GET event stream for a session, answers `resources/subscribe` and `resources/unsubscribe`, sends `notifications/resources/updated` once per burst of changes to a subscribed view and `notifications/tools/list_changed` to every open stream, and says `subscribe` and `listChanged` in its capabilities; a surface that cannot watch still declines the stream with 405. The dev server's endpoint opens the same stream and says when a window with other tools connects.
- 3028448: An agent is told how to operate a Gesso app when it connects: read a channel's `_view` first, a command answers with the view after it, a read-only query reads without moving the person's screen, and `ui_snapshot` with the screen tools covers the rest. `handleMcpMessage` adds `OPERATE_INSTRUCTIONS` after the application's own `instructions`; `operate: false` leaves it out. The dev server answers `initialize` under the name it printed (`agentName`, else the project's folder) before a page connects and after, where it said `gesso` and then the page's title, and it no longer refuses an agent's handshake before any page has opened.
- fee3339: A channel can declare queries, functions that return data, so an AI agent can read what the view does not hold without changing the person's screen. Declare them as `queries: {} as { find(filter: IssueFilter): readonly IssueRow[] }` in `defineChannel` (or as the third type argument of `channel`), and answer them in `serve(token, { queries })` or `useChannel`'s `source`, with plain data or a promise of it. Each becomes a `<channel>_<query>` agent tool marked `readOnlyHint` and `idempotentHint`, described from its JSDoc and `@returns`; it answers with what the query returns and moves nothing on the screen. The Vite plugin writes `ChannelSchema.queries`, checks each answer is plain data, and counts undescribed queries in its agent-readiness warning. New types: `Query`, `QueriesOf`, `QueryHandlers`, `QuerySchema`. `AGENTS.md` in new projects says when to use one.
- 45bc5dd: The dev server says where a channel's contract leaves an AI agent guessing: commands with no JSDoc, an undescribed one whose name says it may not be undone (`reset`, `remove`, `delete` …) and that is not marked `@destructive` or `@confirm`, and inputs that are bare number codes. One warning per channel, said again only when it changes. `agentReadiness: false` turns it off.
- dbf00da: `mcpHandler` decides what each agent may do. `authorize(request)` returns an `AgentGrant` (`{ subject?, scopes }`) or null for a 401, and every tool says the scope it needs under `_meta['gesso/scope']`: `<channel>:read` for a view, a query or a view resource, `<channel>:write` for a command (which includes read), `screen` for `ui_*`, `design` for `tokens_view` and `render_frame`, and `app:read` or `app:write` for an app's own tools (`AgentToolDefinition.scope` overrides). `@scope name` on a command or query gives it its own; on the token, it names the channel's scopes. An agent is listed only what its grant holds, a call outside it gets HTTP 403 with `WWW-Authenticate: Bearer error="insufficient_scope"`, and `around` is told the grant. With `oauth: { resource, authorizationServers }`, a 401 points at the protected resource metadata (RFC 9728) that `mcpHandler` answers at `/.well-known/oauth-protected-resource`, also given by `protectedResourceMetadata`. `token` still works and grants every scope.
- e6f260a: An agent can choose which window of the app answers it. The newest window still answers by default; while more than one is open, the dev server's endpoint lists `windows_list`, which numbers the open windows with their titles and addresses, and `windows_use`, which sends that agent's calls to the window it names until the window closes. Other agents are unaffected, and the tools list says when the window tools come and go.
- 4c93b5a: The component catalog an agent reads (`library_overview`, `library_search`, `library_get`) includes `gesso-components` by default whenever the project has it, so an agent told to use what the project has finds `Button` rather than being asked whether it meant `NavItem`. `catalog: { libraries: [] }` offers the project's own components alone. A named library installed from the registry is now read at all: the dev server resolved it to its pre-bundled copy in `node_modules/.vite/deps`, which has no declarations, and its declarations were read outside the project that imports them, so only a workspace link ever worked. `library_overview` names the library each count came from.
- bf31a52: A channel marked `@hidden` on its token is written as `internal` alone, with an empty view and no commands, instead of its whole JSON Schema. An agent is offered nothing of such a channel, so nothing read the schema, and every bundle that imports the token carried it. Its contract is still read, and anything in it that cannot cross a thread is still reported. In Calcwright, whose engine and autosave channels are internal, the render worker went from 3,411 kB to 2,469 kB (838 kB to 771 kB gzipped) and the application worker from 1,589 kB to 646 kB (283 kB to 218 kB gzipped).

### Patch Changes

- e7e0e70: The screen tools answer with less. `ui_snapshot` takes `ref` (a control and what is in it), `within` (what is under each control or group whose name has these words, ignoring case) and `role` (only the controls of that role), alone or together; without them it reads the whole window as before. `ui_press`, `ui_type`, `ui_focus` and `ui_key` now answer with what changed since the outline the agent's MCP session last read: each changed line with the lines it is under, the control acted on, what has focus and a `Gone:` line, up to 120 lines. With nothing read before, they answer with the dialog, menu or list open on top, else the whole window, and `full: true` gives the whole outline. While a modal layer is open, what is behind it is left out of the outline and a control there is refused, as it takes no input from a person either.

  `render_frame` sends its PNG once, as the image. Its structured content no longer carries the same PNG in base64 as `data`, which went over some clients' limits at scale 2; it carries `bytes`, the PNG's size, instead. Through WebMCP, which has no image blocks, the picture is still in the structured answer.

  `AgentCallContext` has a new `session`, the MCP session a call belongs to, and relays name it in `_meta` under the new `AGENT_SESSION_META` (`gesso/session`), as they name the agent under `AGENT_META`. The Electrobun screen relay now passes the caller on to the window, so a screen action asks the person in the agent's name there too.

- 82f1f23: `render_frame` draws the theme it says it drew. A root that picks its theme from `ShellService.colorScheme`, as every new project's does, drew light whatever was asked, while the answer said dark; the frame's shell now reports the scheme asked for (`renderFrame`'s new `colorScheme`). A frame given a height that drew nothing but its background says so (`RenderedFrame.blank`), as one with no height already did. In a dev server, a component of the project drawn without an input it requires is refused before it is drawn, naming the input: the issue tracker's `NewIssueDialog` drew as an empty frame because nobody passed `open`.

## 0.9.0

### Patch Changes

- c8226fc: `render_frame`, `tokens_view`, `library_search` and `library_get` end their descriptions with an example call, and the theme argument says it is a string as well as listing its words. Small local models copy an example's shape more reliably than they read a schema, and some clients drop a field that has no `type`.

## 0.8.4

## 0.8.3

## 0.8.2

### Patch Changes

- c6b74f1: `agentInstructions` reaches an agent with `catalog: false` too. The dev server only told an agent the application's own instructions alongside the catalog's, so an application that turned the catalog off had its instructions dropped.
- c17fddb: MCP prompts. `mcpHandler`, `handleMcpMessage` and `serveDesktopAgent` take `prompts`, and the Vite plugin `agentPrompts`: messages the application wrote, with `{{name}}` for each argument, which the person runs in their agent as slash commands. Answered by `prompts/list` and `prompts/get`, and the server says it has them as an agent connects. The dev server answers them itself, so they are offered before any page is open.

## 0.8.1

### Patch Changes

- 294f893: `agentPath` serves the dev server's MCP endpoint at a path of the application's own, such as `/__my-app/mcp`, and the lines the server prints give that address. `/__gesso/mcp` keeps answering too, so an agent connected before the path changed still reaches it. `createAgentBridge` takes the paths it answers as `paths`.
- 58309f0: A worker entry added beside the shell while the dev server runs, such as an `AppWorker.ts` written after the page first loaded, is now constructed on the next load. The dev server kept the shell it had transformed before the file existed, so every channel the new worker served failed with "registered with neither a worker nor a source" until a restart. Removing an entry is followed the same way.

## 0.8.0

### Patch Changes

- b80e4ab: The dev server's start says how to connect any agent, not only Claude Code: the endpoint, which any MCP client connects to, and the line to add it in Claude Code, Codex and Gemini CLI. `agentName` names the server in those lines, the root folder's name unless given.

## 0.7.0

### Minor Changes

- fe71a86: An application can offer an agent tools of its own, beside its channels' and its screen's: `renderRoot(App).useAgentTools([...])`, and `useAgentTools` on the app builder. A tool is a name, a description, an input schema and a `run` that may answer with text, data and pictures (`agentText`, `agentImages`, `agentError` from `gesso-framework/agent`); its arguments are checked against the schema first. In `gesso-vite-plugin`, `agentInstructions` adds an application's own words to what an agent is told when it connects, and `catalog.exclude` leaves folders of generated code out of the component catalog, so they are not counted as uses.

### Patch Changes

- cedb9ff: A call the dev server's agent bridge sent to a page that then closed or reloaded is answered at once, saying the page closed and to call again, rather than left to time out; a tool that waits on purpose would otherwise have kept the agent waiting for its whole wait.
- 3910bc9: `gesso({ catalog: { root } })` reads another project's components for the agent endpoint, rather than those of the project Vite serves: for an application that designs one, such as a design editor serving the project it works on from another folder. The dev server watches that folder too, so a component saved in a new file there is in the next answer.
- 4198183: The component catalog reads a project's components through the tsconfig it was given, not whichever one sits beside them, and keeps working when a tsconfig it had seen is deleted while the dev server runs: TypeScript refusing the update is a fresh checker, and a failed read is a warning and an empty catalog, never an unhandled rejection that ended the server.
- 0e73baa: The dev server's agent endpoint now offers the project's own components, so an AI agent designing a screen uses what is there instead of drawing it again from boxes. `library_overview` lists every component in one line each, `library_search` finds the ones a few words describe, and `library_get` gives one in full: each input's type, default and meaning, examples, and the files that already use it. They are read from the files the project's tsconfig includes, a component saved in a new file is in the next answer, and they are answered on the dev server, so an agent can read them before a page is open. A library's components join only when named: `gesso({ catalog: { libraries: ['gesso-components'] } })`, and `catalog: false` leaves the tools out.

  `tokens_view` joins the screen tools: the colours, type styles, corner radii, spacing scale and shadows of the theme in force, by name and value, at a control or at the application's outermost content. An agent told the names writes `backgroundColor="surface"` rather than a colour that will not follow the theme into dark mode. `GessoRuntime.themeAt(id)` gives the same theme to anything else that asks.

- 4a13fb4: `ContractReader.readComponents(file)` describes every component a module exports, as the channel reader already describes channels: what each one is for, from its JSDoc, and each input as JSON Schema with its TypeScript type, its description, its `@default`, and whether it is required. A callback, a child and a value only code can make are named for what they are rather than rejected. A type several inputs share, such as `UiLength`, is described once under `$defs`, and an input inherited from a shared props type says which one. Point it at a library's index and it reads the whole library: all 55 of `gesso-components` in under half a second. It is the catalog an AI agent designing with the library reads, so that it reaches for `Badge` instead of drawing one from boxes.

  Every component in `gesso-components` now opens with a one-line JSDoc summary, so hovering one in an editor says what it is. Twelve had their description only in the design note at the top of the file, which attached to whatever was declared under it.

- 4894062: The component catalog can be served from a desktop app's main process. `gesso-vite-plugin/catalog` carries it without Vite: `openCatalog({ root, fs })` reads the project's components with the checker and watches `root` with the `fs` it is given, so a component saved in a new file is in the next answer, and answers null when TypeScript 7 is not installed. `serveDesktopAgent` takes it as `catalog` and offers `library_overview`, `library_search` and `library_get` after the channels and the screen, with the catalog's instructions added to the app's, so an agent designing in a desktop app builds with the project's own components.
- 9c411b1: An application's agent tool can say it waits on purpose, for a person or for its next task, with `waitsUpToMs`: it is listed under MCP's `_meta` as `gesso/waitsUpToMs` (`WAITS_UP_TO`), and the bridges between the agent and the thread, the dev server's and the render worker's, give a call of it that long, where they gave up on every call after two minutes.

## 0.6.30

## 0.6.29

## 0.6.28

## 0.6.27

### Patch Changes

- 4c4ef97: Saving the module a render worker's route table comes from reloads the page instead of half replacing it. When `renderRoot(App).useRoutes(ROUTES)` imported `ROUTES` from the same module as `App`, the plugin hot-replaced that module, and the new `App` was drawn over routes that still resolved the old screens: a page that showed some of a change and not the rest, with nothing to say why. Routes are read once when the runtime is built, so the plugin now leaves such an entry unwired, warns why, and the save reloads. Keep the route table in a module of its own to keep hot replacement for the rest of the app.

## 0.6.26

## 0.6.25

## 0.6.24

## 0.6.23

## 0.6.22

## 0.6.21

## 0.6.20

## 0.6.19

## 0.6.18

## 0.6.17

## 0.6.16

### Patch Changes

- 1f60081: A channel's view may hold a `SharedArrayBuffer`. It is a handle on memory, so reference equality is the right comparison for it, and posted to another thread it is shared rather than copied: the app worker and the render worker can read one large document without sending it, and what changes is a small plain value saying which version to read. It needs a cross-origin isolated page. A desktop window's channels refuse it by name rather than sending `{}`, an agent is shown its size, and `gesso-vite-plugin` describes it in a view's schema instead of warning. A command still may not take one from an agent.

## 0.6.15

## 0.6.14

## 0.6.13

## 0.6.12

### Patch Changes

- In a dev server, an `onError` the application passes to `createApp` is now called as well as the error overlay's reporter, overlay first, instead of replacing it. An application that records its own failures keeps recording them in development and still gets the overlay.

## 0.6.11

## 0.6.10

## 0.6.9

### Patch Changes

- 7af6f56: `@hidden` on a view key keeps it from AI agents. The Vite plugin lists such keys in `ChannelSchema.hidden`, and the agent surface leaves them out of every tool result, the view resource and the output schema, so an application can keep geometry, clipboard text and the like out of an agent's context. A tool's text result is now compact JSON rather than indented, as the same view is in its structured content.

## 0.6.8

## 0.6.7

## 0.6.6

## 0.6.5

## 0.6.4

## 0.6.3

## 0.6.2

### Patch Changes

- e3615bf: The first start of a dev server no longer fails its first page load. Vite's dependency scan never saw the workers the shell constructs or the overlay and agent bridge it loads lazily, so an app with Gesso installed from npm found those packages only when the page asked for them: Vite re-optimized, answered "504 (Outdated Optimize Dep)" for modules already served, and reloaded. The plugin now shows the scan the shell as the dev server serves it and imports each worker entry for it, so everything is pre-bundled up front.

## 0.6.1

## 0.6.0

## 0.5.1

### Patch Changes

- 4958693: A page reloaded after saving a service's module no longer fails with "Service '…' is not registered. A different class of that name is registered". The render worker accepts its services' modules, and Vite leaves a module that accepts an update importing the version from before the save while every other importer moves on, so the reloaded page ran two copies of the service's module, and kept doing so until the dev server restarted. The plugin now keeps the worker entry's imports at the version the rest of the graph imports.

## 0.5.0

### Minor Changes

- f265910: An AI agent can drive a web application while it runs in development. `gesso-vite-plugin` serves MCP at `/__gesso/mcp` on the dev server and prints the `claude mcp add` line to connect; the agent then sees every channel the open page can reach, the ones its render worker feeds and the ones its application and channel workers serve, and its commands change the page as a click would. Messages travel down the HMR socket to the page, which answers them against the render worker, which asks each worker behind it over a `gesso:agent` port. A command marked `@confirm` is put to the person with the browser's dialog first. The endpoint refuses requests from browser pages, the newest open tab answers, and `agent: false` turns it off. A build carries none of it.

  `gesso-framework/agent` gains what the bridge is made of: `serveAgentPort`, `remoteSurface` and `combineSurfaces` for a surface across threads, `connectDevAgent` for the page's half, and `AgentSurfaceLike` for a surface whose answers are promises, which `handleMcpMessage` and `mcpHandler` now accept. `WorkerApp.openRenderPort(key)` opens a port to the render worker. The scaffolded `AGENTS.md` says how to connect.

- c38f97e: A single-thread app can be driven by an AI agent too. `createSyncApp(...)` builders now answer `openRenderPort('gesso:agent')` from the page, with the channels fed there, whatever their channel workers serve, and the screen tools, so the dev server endpoint and WebMCP work exactly as they do for `createApp`. `useWebMcp(true | false | { confirm })` is the builder's form of `createApp({ webmcp })`. In a dev server, `gesso-vite-plugin` now hands a `createSyncApp` builder to the agent bridge and turns WebMCP on unless the app's own `useWebMcp(false)` says otherwise. The screen tools run a pending frame after each action on the main thread as they do in the render worker, so a background tab still reports what changed. `serveApplicationAgent` in `gesso-framework/agent` is the assembly both configurations share.
- 96f4bdc: A channel can describe itself. `describeChannel(token, schema)` attaches a JSON Schema of the channel's view and of each command, and `channelSchema(token)` reads it back, so anything that meets an application only at run time can ask a channel what it holds and what its commands take: an AI agent being handed the channel as tools, a devtools panel, a test that drives an app by its commands.

  `gesso-vite-plugin` writes the schema for you. It reads each contract with TypeScript 7's checker and takes the descriptions from the JSDoc you already wrote: on the token, on each view key, on each command, and `@param` for its parameters. Four tags annotate a command for an agent: `@destructive`, `@idempotent`, `@confirm` and `@hidden`. A value that cannot cross a channel, such as a `Date`, a `Map` or an untyped `[]`, is reported as a build warning naming its path. The plugin needs `typescript` 7 or later installed, says so once if it is not, and `channelSchemas: false` turns the whole thing off.

- 88d93b3: A command may carry bytes. An `ArrayBuffer` or a typed array in a command's parameters is no longer reported as unable to cross a channel, because a command's argument is structured-cloned and bytes clone as themselves; a file can be sent as its bytes, with no base64 pass on the render thread. The schema describes such a field as a base64 string tagged `x-gesso-binary` with the type it becomes, and the agent surface decodes an agent's base64 back into that type before the command is sent. Bytes in a view key are still a warning, since a view is diffed.
- fa859bb: A desktop app serves its channels to AI agents. `serveDesktopAgent(channels, options)` in `gesso-electrobun/desktop` serves them over MCP from the main process with `Bun.serve`, which Cottontail provides, on `127.0.0.1:7310` or the next free port after it, refusing any request a web page sends, and reports the URL to connect. `messageBoxConfirm(Utils.showMessageBox)` puts a `@confirm` command to the person with the native dialog, Decline by default. The screen tools are not offered there, since the screen is in each window's render worker.

  Electrobun bundles the main process with its own build, which takes no plugins, so `gesso-vite-plugin` now ships `gesso-channels`, a command that reads contracts with the same TypeScript 7 checker and writes a module describing them, for the main process to import once; `--check` fails when it is out of date.

  The Electrobun template uses all of it: the counter is served to agents as the app starts, `hutch run channels` writes `src/shared/channels.described.ts` before every build, `hutch run typecheck` checks it is current, and the contract's JSDoc is written for an agent to read. The template moves to TypeScript 7, clearing the projected config's `baseUrl`, which TypeScript 7 removed, and to Vite 8, with `vite.config.ts` using `import.meta.dirname` and an explicit `.ts` import as Vite 8's config loader asks.

- cf3b16a: `createApp({ webmcp: true })` offers an application's channels to an AI agent in the browser through WebMCP. Once the app mounts, every tool the agent surface offers, a view tool per channel and a tool per command, is registered with `document.modelContext.registerTool` (or the older `navigator.modelContext`), and removed when the app is disposed. View tools carry `readOnlyHint`, `@destructive` commands carry `consequentialHint`, a call answers with the view it left or rejects with the sentence that says why, and a `@confirm` command is put to the person with `window.confirm` unless `webmcp: { confirm }` supplies the application's own dialog. In a browser without WebMCP nothing is registered and nothing fails. The code loads on demand, so the shell is no bigger for an app that does not ask.

  `gesso-framework/agent` adds `registerWebMcpTools`, `connectWebMcp`, `pageModelContext` and `confirmInWindow`. `gesso-vite-plugin` turns `webmcp` on in a dev server; the app's own setting still decides.

### Patch Changes

- 4624080: Dependencies resolve their `worker` build ahead of their `browser` one. Application code runs in workers, and a package's browser build may reach for `document`: every markdown parser built on micromark imports `decode-named-character-reference`, whose browser build does, and a render worker that imported one died on start with "document is not defined". Pass `workerConditions: false` to resolve as Vite does by default.
- f3a9544: Workers are built as ES modules, matching the module workers the plugin constructs, so a dynamic import in a worker becomes a chunk loaded when it runs instead of being inlined into the worker. Vite's default, IIFE, cannot split. An application that sets `worker.format` keeps its choice.

## 0.4.2

## 0.4.1

## 0.4.0

## 0.3.0

## 0.2.1

## 0.2.0

## 0.1.0

First public release.

`gesso()` finds an application's worker entries, writes the constructions and
the hot-replacement wiring, and mounts the development error overlay.

It is optional by design: nothing in `gesso-core` or `gesso-framework`
mentions Vite, and the literal `new Worker(new URL(...))` construction stays
the documented fallback. The plugin's factories go in first, so your own
options spread over them.

It also names the one failure that looks like a bug in the framework: a save
that reloads the page instead of replacing a module, because a module is
reached from the main thread as well as from the render worker.
