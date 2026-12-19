---
description: Add gesso-vite-plugin to a Vite config, and it writes the worker construction, the hot-replacement wiring and the error overlay for you, describes your channels and serves them to AI agents.
---

# The Vite plugin

`gesso-vite-plugin` writes the code that every Gesso app needs around
its thread barrier and that nobody should write by hand: the `new
Worker(...)` lines, the hot-replacement wiring and the error overlay.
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

Without it, the same two files read:

```ts
// main.ts
const app = createApp({
  history: { mode: 'path' },
  renderWorker: () => new Worker(new URL('./RenderWorker.ts', import.meta.url), { type: 'module' }),
  appLogicWorker: () => new Worker(new URL('./AppWorker.ts', import.meta.url), { type: 'module' })
});
app.mount('#app');
```

```ts
// RenderWorker.ts
const app = renderRoot(AppRoot).useService(Feed);
import.meta.hot?.accept('./AppRoot', module => {
  app.reload(module.AppRoot, [module.Feed]);
});
```

None of those lines is a decision, and each fails without an error when
it is wrong. The root component still has to be named in the render
worker, because a component cannot cross a `postMessage`.

## How it finds the entries

The shell is the module that calls `createApp` from `gesso-framework`.
Beside it, the plugin asks the bundler's resolver for the first of
these names that exists:

| Entry              | Names tried, in order                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| Render worker      | `RenderWorker.ts`, `RenderWorker.tsx`, `render.worker.ts`, `app.render.worker.ts`, `worker.ts` |
| Application worker | `AppWorker.ts`, `AppWorker.tsx`, `app.worker.ts`, `app.logic.worker.ts`                        |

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

## Workers resolve and build as workers

- **The `worker` export condition comes first.** Vite resolves
  dependencies for a page, with the `browser` condition, and a
  package's browser build may touch `document`, which a worker does not
  have. Every markdown parser built on micromark imports
  `decode-named-character-reference`, whose browser build does that, and
  a render worker that imports one dies with "document is not defined".
  The plugin adds the `worker` condition ahead of Vite's own, for the
  main thread as well. `workerConditions: false` turns it off.
- **Workers are built as ES modules.** Vite builds workers as IIFE
  unless told otherwise, and an IIFE cannot be split, so a dynamic
  `import()` in a worker was inlined into every load. With the plugin a
  worker loads such a chunk only when it needs it. A `worker.format`
  you set yourself wins.

## Channels, described

A channel's contract is types and comments, and both are gone when the
module runs. The plugin reads each contract with TypeScript's checker
and adds a `describeChannel` call to the module, so the token carries a
JSON Schema of its view, commands and queries wherever it is imported.
`channelSchema(token)` reads it back; see
[channels and the barrier](/structure/channels-and-the-barrier).

The JSDoc on the token, a view key, a command or a query becomes its
description, `@param` describes a parameter, and four tags mark a
command:

| Tag            | Means                                                                                 |
| -------------- | ------------------------------------------------------------------------------------- |
| `@destructive` | It cannot be undone                                                                   |
| `@idempotent`  | Sending it twice changes nothing more than sending it once                            |
| `@confirm`     | A person approves it first. Text after the tag is the question to ask                 |
| `@hidden`      | For the app's own components, not for an agent; also on a view key or a whole channel |

[Agents and MCP](/structure/agents-and-mcp) is how an agent uses the
schema. Write the comments for a reader who has never seen the code.

While the dev server runs, the plugin warns where a contract leaves an
agent guessing, once per channel and again only when that changes:

```text
The channel Issues in src/issues/IssuesContract.ts is hard for an AI agent to use:
  - 7 of its 11 commands have no JSDoc, so an agent reads only their names: setQuery, setWindow, update, clearSelection, undo, redo, reset. Write a sentence on each, for someone who has never seen the code.
  - reset has no JSDoc, and its name says it may not be undone, so agents are offered it with no confirm. Mark it `@destructive @confirm`, or `@hidden` to keep it from agents.
```

A value that cannot cross a channel (a `Date`, a `Map`, a class
instance, a function, an untyped `[]`) is a build warning naming its
path. Bytes in a command are allowed, and an agent sends them as
base64. Describing needs TypeScript 7 in the project; without it the
plugin says so once and the app runs undescribed.

A bundle Vite does not build, such as an Electrobun main process, is
described ahead of time with the package's command:

```bash
gesso-channels src/shared/Counter.ts --out src/shared/channels.described.ts
```

`--check` fails instead of writing when that file is out of date.

## An endpoint for agents

While the dev server runs, the plugin serves MCP at `/__gesso/mcp`, so
an AI agent can read the open page's channels and send their commands.
When the server starts it prints the lines that connect Claude Code,
Codex and Gemini CLI. The same endpoint offers the project's own
components and those of `gesso-components`, so an agent building a
screen uses what is there.
[Agents and MCP](/structure/agents-and-mcp#in-development-with-nothing-to-write)
covers what the agent sees and does.

## Options

| Option              | Default        | What it does                                                                           |
| ------------------- | -------------- | -------------------------------------------------------------------------------------- |
| `renderWorker`      | found          | The render worker entry, as a path beside the shell                                    |
| `appLogicWorker`    | found          | The application worker entry, or `false` for none                                      |
| `overlay`           | `true`         | Wire the error overlay into `onError` in the dev server                                |
| `hmr`               | `true`         | Write the `import.meta.hot.accept` wiring                                              |
| `diagnostics`       | `true`         | Say when a save will reload the page                                                   |
| `workerConditions`  | `true`         | Resolve a dependency's `worker` build ahead of its `browser` build                     |
| `channelSchemas`    | `true`         | Describe each channel as JSON Schema                                                   |
| `checkerIdleMs`     | `0` (never)    | Close TypeScript's checker after this long without a read                              |
| `agent`             | `true`         | Serve MCP for AI agents in the dev server                                              |
| `agentPath`         | `/__gesso/mcp` | Where MCP is served; `/__gesso/mcp` keeps answering too                                |
| `agentName`         | root folder    | The name the printed lines connect the endpoint under                                  |
| `agentInstructions` | none           | What an agent is told when it connects                                                 |
| `agentPrompts`      | none           | Prompts the person runs in their agent, as slash commands                              |
| `agentGate`         | none           | Decides, per tool call, whether an agent's call may go ahead                           |
| `agentReadiness`    | `true`         | Warn where a channel's contract leaves an agent guessing                               |
| `catalog`           | `true`         | Offer the project's components to agents; `{ libraries: [...] }` names which libraries |

## Without the plugin

Nothing in `gesso-core` or `gesso-framework` imports a bundler or
mentions Vite. Write the "without it" lines above yourself and the app
works the same; you lose the overlay, the hot replacement and the
channel schemas until you wire them yourself.

## Next

[Hot module replacement](/tooling/hot-module-replacement): what a
reload keeps, what it costs, and the one thing you still hand over.
