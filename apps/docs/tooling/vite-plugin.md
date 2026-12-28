---
description: Add gesso-vite-plugin to a Vite config, and it writes the worker construction, the hot-replacement wiring, the error overlay and the devtools panel for you, describes your channels and serves them to AI agents.
---

# The Vite plugin

`gesso-vite-plugin` writes the code that every Gesso app needs around
its thread barrier and that nobody should write by hand: the `new
Worker(...)` lines, the hot-replacement wiring, the error overlay and
the devtools panel.
It also describes your channels for AI agents, and serves them to one
while the dev server runs.

```ts
// vite.config.ts
import { gesso } from 'gesso-vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [gesso()]
});
```

With it, the two files on either side of the barrier hold only what
is yours:

```ts
// main.ts
createApp({ history: { mode: 'path' } }).mount('#app');
```

```ts
// RenderWorker.ts
renderRoot(AppRoot).useService(Feed);
```

Without it, the shell constructs both workers itself:

```ts
// main.ts
const app = createApp({
  history: { mode: 'path' },
  renderWorker: () => new Worker(new URL('./RenderWorker.ts', import.meta.url), { type: 'module' }),
  appLogicWorker: () => new Worker(new URL('./AppWorker.ts', import.meta.url), { type: 'module' })
});
app.mount('#app');
```

and the render worker needs the `import.meta.hot.accept` lines that
[hot module replacement](/tooling/hot-module-replacement#the-two-lines-if-you-write-them)
shows. None of those lines is a decision, and each fails without an
error when it is wrong. The root component still has to be named in
the render worker, because a component cannot cross a `postMessage`.

The plugin is optional: nothing in `gesso-core` or `gesso-framework`
imports a bundler or mentions Vite. Write those lines yourself and the
app works the same, without the error overlay, the devtools panel or the
channel schemas until you wire them too.

## How it finds the entries

The shell is the module that calls `createApp` from `gesso-framework`.
Beside it, the plugin asks the bundler's resolver for the first of
these names that exists, each as `.ts` and then as `.tsx`:

| Entry              | Names tried, in order                                          |
| ------------------ | -------------------------------------------------------------- |
| Render worker      | `RenderWorker`, `render.worker`, `app.render.worker`, `worker` |
| Application worker | `AppWorker`, `app.worker`, `app.logic.worker`                  |

An app with no application worker gets no `appLogicWorker`, which is
what the scaffold makes. When a file with one of these names appears or
goes while the dev server runs, the page reloads with the new shape, so
an `AppWorker.ts` you add mid-session serves its channels on the next
load.

For other names, say so:

```ts
gesso({ renderWorker: './ui/paint.worker.ts', appLogicWorker: false });
```

The names go through the bundler, so your aliases apply, and a name
that does not resolve is an error when the server starts.

## What it writes

Into the shell, on the line of your call, so no line number moves:

```ts
const app = createApp(__gessoOptions({ history: { mode: 'path' } }));
```

`__gessoOptions` puts the worker factories and the overlay's `onError`
under your options, and spreads yours last, so anything you wrote wins.
A `renderWorker` in your options means the plugin leaves the
construction alone.

The construction is written out as `new Worker(new URL(...), { type:
'module' })` because that is the only form a bundler emits a worker
chunk for. It cannot see through a variable holding the URL, which is
why the plugin writes it into your module instead of the framework
hiding it. Each worker also gets the `workerName` option as its `name`,
which is how a worker reads a flag that only the page's URL carries.

Into the render worker entry, in development only, the plugin writes
the `import.meta.hot.accept` wiring for the module the root came from
and for the module of each `useService` class.
[Hot module replacement](/tooling/hot-module-replacement) explains what
that wiring keeps, and the reload warning the plugin prints when a save
will reload the page instead.

## The error overlay, by default

In a dev server, `onError` is wired to a reporter that loads
`gesso-devtools` the first time something throws, and draws the
[error overlay](/structure/errors-and-the-overlay) over the app. A page
that never throws never fetches the package, and a build has no
reference to it.

An `onError` you pass to `createApp` is kept: the plugin calls the
overlay first and then yours, so your reporter runs in development too.
The overlay covers the canvas's parent element. A page with several
apps should pass `overlay: false` and mount its own.
[Reporting errors](/tooling/reporting-errors) is what a shipped app
does instead.

## The devtools panel, by default

In a dev server, `Alt+Shift+D` or the button in the corner opens
[the devtools panel](/tooling/the-devtools-panel) beside the app. The
plugin adds it to a project that has `gesso-devtools` installed and says
nothing about it to one that does not. A build has no reference to it.
The app is asked for nothing until the panel is open.

```ts
gesso({ devtools: { button: 'top-right', shortcut: 'Mod+J' } });
```

`button` is a corner or `false`, `shortcut` is a key or `false`, and
`devtools: false` leaves all of it out.

## Workers resolve and build as workers

- **The `worker` export condition comes first.** Vite resolves
  dependencies for a page, with the `browser` condition, and a
  package's browser build may touch `document`, which a worker does not
  have. Every markdown parser built on micromark imports
  `decode-named-character-reference`, whose browser build does that, and
  a render worker that imports one dies with "document is not defined".
  The plugin adds the `worker` condition ahead of Vite's own, for the
  main thread as well. `workerConditions: false` turns it off.
- **rxjs comes in its modern build.** Its default build for a bundler is
  ES5. The plugin adds the `es2015` condition, which picks the one with
  native classes and takes 1.4 to 1.8 kB gzipped off a render worker.
  `workerConditions: false` turns this off too.
- **Workers are built as ES modules.** Vite builds workers as IIFE
  unless told otherwise, and an IIFE cannot be split, so a dynamic
  `import()` in a worker was inlined into every load. With the plugin a
  worker loads such a chunk only when it needs it. A `worker.format`
  you set yourself wins.

## Channels, described

A channel's contract is types and comments, and both are gone when the
module runs. The plugin reads each contract with TypeScript's checker
and adds a `describeChannel` call to the module, so the token carries a
JSON Schema of its view, commands and queries wherever it is imported
([channels and the barrier](/structure/channels-and-the-barrier) has
`channelSchema`). The JSDoc becomes each description, and the tags an
agent reads (`@destructive`, `@idempotent`, `@confirm`, `@hidden`) are
on [agents and MCP](/structure/agents-and-mcp#from-the-contract).

The plugin also checks each contract:

- A value that cannot cross a channel (a `Date`, a `Map`, a class
  instance, a function, an untyped `[]`) is a build warning naming its
  path.
- While the dev server runs, a contract that leaves an agent guessing,
  such as commands with no JSDoc, is a warning in the terminal, once
  per channel (`agentReadiness`).

Describing needs TypeScript 7 in the project; without it the plugin
says so once and the app runs undescribed: an agent's every command then
asks the person first, since none can be told from one marked `@confirm`. A bundle Vite does not
build, such as an Electrobun main process, is described ahead of time
with `gesso-channels`
([agents on the desktop](/structure/agents-on-the-desktop#describing-the-contracts-ahead-of-time)).

## An endpoint for agents

While the dev server runs, the plugin serves MCP at `/__gesso/mcp` and
prints the lines that connect an agent to it.
[Agents and MCP](/structure/agents-and-mcp#in-development-with-nothing-to-write)
covers what the agent sees and does there.

It answers agents on the machine the dev server runs on, and refuses a
request from any other, also with `--host`, or from a tunnel or proxy
that speaks for another machine. In a container or a virtual machine,
the host counts as another machine. To let one in, set `agentToken`, and
have the agent send it:

```ts
gesso({ agentToken: process.env.AGENT_TOKEN });
```

```bash
claude mcp add --transport http my-app http://192.168.1.20:5173/__gesso/mcp --header "Authorization: Bearer $AGENT_TOKEN"
```

An agent can do in the app what the person can, so make the token long
and random, and keep it out of the repository.

## Options

| Option              | Default        | What it does                                                                                 |
| ------------------- | -------------- | -------------------------------------------------------------------------------------------- |
| `renderWorker`      | found          | The render worker entry, as a path beside the shell                                          |
| `appLogicWorker`    | found          | The application worker entry, or `false` for none                                            |
| `overlay`           | `true`         | Wire the error overlay into `onError` in the dev server                                      |
| `devtools`          | `true`         | Open the devtools panel in the page, in the dev server; `{ button, shortcut }` to change how |
| `hmr`               | `true`         | Write the `import.meta.hot.accept` wiring                                                    |
| `diagnostics`       | `true`         | Say when a save will reload the page                                                         |
| `workerConditions`  | `true`         | Resolve a dependency's `worker` build first, and rxjs's modern build                         |
| `channelSchemas`    | `true`         | Describe each channel as JSON Schema                                                         |
| `checkerIdleMs`     | `0` (never)    | Close TypeScript's checker after this long without a read                                    |
| `agent`             | `true`         | Serve MCP for AI agents in the dev server                                                    |
| `agentPath`         | `/__gesso/mcp` | Where MCP is served; `/__gesso/mcp` keeps answering too                                      |
| `agentName`         | root folder    | The name the printed lines connect the endpoint under                                        |
| `agentToken`        | none           | What an agent on another machine must send as a bearer token; without it, none is answered   |
| `agentInstructions` | none           | What an agent is told when it connects                                                       |
| `agentPrompts`      | none           | Prompts the person runs in their agent, as slash commands                                    |
| `agentGate`         | none           | Decides, per tool call, whether an agent's call may go ahead                                 |
| `agentReadiness`    | `true`         | Warn where a channel's contract leaves an agent guessing                                     |
| `catalog`           | `true`         | Offer the project's components to agents; `{ libraries: [...] }` names which libraries       |

## Next

[Hot module replacement](/tooling/hot-module-replacement): what a
reload keeps, what it costs, and the one thing you still hand over.
