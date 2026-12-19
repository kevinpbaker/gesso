---
description: Scaffold a new Gesso project with create-gesso-app, and know what each file it writes is for.
---

# create-gesso-app

`create-gesso-app` writes a new Vite project whose interface is built,
laid out, painted and hit-tested in a render worker. The files it
writes are ordinary, so nothing else on this site depends on your having
used it. It exists because a worker app has four files that must agree,
and when they disagree you get a blank canvas, not an error.

```bash
pnpm create gesso-app juniper-admin
```

```text
Created juniper-admin in juniper-admin.

  cd juniper-admin
  pnpm install     # or npm install
  pnpm dev
```

`npm create gesso-app@latest juniper-admin` does the same. The project
depends on the published `gesso-*` packages by version range and
installs them from the registry. `pnpm dev` starts Vite, and the page
shows a count with an **Add one** button, drawn by the render worker.
Save `src/App.tsx` and the screen changes without a page reload.

## Options

| Option              | What it does                                                           |
| ------------------- | ---------------------------------------------------------------------- |
| `--name <name>`     | The new project's package name. Defaults to the directory's name       |
| `--template <name>` | `web` (the default) for a browser, or `electrobun` for a native window |
| `--force`           | Write into a directory that already has files in it                    |
| `--local`           | Install the packages from a Gesso checkout, not the registry           |
| `--no-build`        | With `--local`, pack the packages without building them first          |
| `-h`, `--help`      | Print the usage text                                                   |

`--local` and `--no-build` are for working on Gesso itself: they pack
the packages from the checkout you run the command in, so a project can
try changes that are not released yet.

## What it writes

```text
AGENTS.md           the framework's rules, for a coding agent
CLAUDE.md           one line pointing Claude Code at AGENTS.md
README.md           the project's commands, and what each file is for
package.json        the dependencies, and the dev, build, preview and typecheck scripts
.gitignore          node_modules, dist, *.local and .DS_Store
index.html          a host element with a size, and nothing else
tsconfig.json       bundler resolution, and the two lines that turn on JSX
vite.config.ts      one plugin: gesso-vite-plugin
src/main.ts         the main thread: create the app, mount it into #app
src/worker.ts       the render worker: name the root component, give the channel its data
src/App.tsx         the screen
src/clicks.ts       the clicks channel: the count, and what can be asked of it
```

Four of those matter even if you write them yourself.

**`src/main.ts` names no worker.**

```ts
const app = createApp({ pageKeys: true });
app.mount(host);
```

`host` is the `#app` element. `pageKeys: true` sends a key pressed
before anything is clicked to the app, because the app is the whole
page. [The Vite plugin](/tooling/vite-plugin) finds `worker.ts` beside
`main.ts` and writes the worker construction, the error overlay and
the hot-replacement wiring.

**`src/worker.ts` names the root and feeds the channel.** It calls
`renderRoot(App)`, then `useChannel(Clicks, ...)` to give the `clicks`
channel its data, then `useAgentConfirm(agentConfirmDialog())`, so that
when an AI agent asks to reset the count, you are asked in a dialog on
the screen. The root must be named here, in the worker, because a
component cannot cross `postMessage`.

**`index.html` gives the host element a size.** A canvas in an element
with no height paints nothing, and nothing reports it.

**`tsconfig.json` has the two lines that turn on JSX:**

```json
{ "jsx": "react-jsx", "jsxImportSource": "gesso-framework" }
```

JSX compiles to `createElement` calls and adds nothing at run time.
Nothing in the framework needs it, but the examples on this site use it.

## The Electrobun template

`--template electrobun` writes a project that opens in a native window:
a count served from the main process, a button that opens a second
window on the same count, and a switch that changes the appearance of
every window. Electrobun comes from a launcher called Hutch, not from a
package manager, so the project is set up with `hutch install` and run
with `hutch run dev`; the generated README says how to get `hutch`.
[Gesso on Electrobun](/structure/gesso-on-electrobun) is the guide from
scaffold to window, and [desktop windows](/structure/desktop-windows)
explains the four files.

## Next

[Installation](/guide/installation) adds Gesso to a project you
already have, and [your first component](/guide/counter) starts on the
screen the scaffold gave you.
