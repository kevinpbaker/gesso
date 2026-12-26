<div align="center">

<img src="brand/gesso-mark.svg" width="88" alt="">

# Gesso

### Fast apps your AI can drive. On the web and the desktop.

[![npm](https://img.shields.io/npm/v/gesso-framework?label=npm&color=BE9A6E)](https://www.npmjs.com/package/gesso-framework)
[![CI](https://github.com/kevinpbaker/gesso/actions/workflows/ci.yml/badge.svg)](https://github.com/kevinpbaker/gesso/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/npm/l/gesso-framework?color=555)](LICENSE)

Gesso is a TypeScript UI runtime that draws your whole interface from a worker.<br>
Your code can work as hard as it likes, the frame rate does not notice,<br>
and every app it builds is an MCP server your users' own AI can operate.

<img src="brand/readme/worker-vs-main.gif" width="720" alt="Two copies of one ticking component. The main thread is blocked for three seconds: the main-thread copy freezes for the whole block, and the copy in Gesso's render worker keeps ticking.">

<sub>One component, twice. The main thread is blocked for three seconds. Only one copy notices.</sub>

```bash
pnpm create gesso-app my-app
```

**[Try it live](https://gesso-docs.vercel.app)** · [Docs](https://gesso-docs.vercel.app/guide/what-is-gesso) · [Why Gesso](https://gesso-docs.vercel.app/guide/why-gesso) · [How it works](ARCHITECTURE.md) · [Proof](PROOF.md)

</div>

---

## Built with Gesso

Four applications, every pixel drawn by Gesso. Each opens in a browser, no account needed.

<table>
<tr>
<td width="50%" valign="top">
<a href="https://calcwright.app"><img src="brand/showcase/calcwright.png" alt="Calcwright: a steel beam check on engineering paper, with its load, shear and moment diagrams"></a><br>
<b><a href="https://calcwright.app">Calcwright</a></b>: an engineering worksheet, like Mathcad. Type the math with its units, and the checks and the beam drawing follow.
</td>
<td width="50%" valign="top">
<a href="https://design.mockz.app/?repo=kevinpbaker/mockz-sample"><img src="brand/showcase/mockz.png" alt="Mockz: the Components page of the sample design, with a Button marked Ready for dev and a Card with a row picked in the inspector"></a><br>
<b><a href="https://design.mockz.app/?repo=kevinpbaker/mockz-sample">Mockz</a></b>: a design tool, like Figma, whose screens are Gesso TSX that developers can read.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://gesso-sheets.vercel.app/"><img src="brand/showcase/sheets.png" alt="Tessera: a sales dashboard of formulas, a line chart and a bar chart"></a><br>
<b><a href="https://gesso-sheets.vercel.app/">Tessera</a></b>: a spreadsheet, with formulas that spill, charts and scenarios.
</td>
<td width="50%" valign="top">
<a href="https://gesso-logic.vercel.app/"><img src="brand/showcase/logic.png" alt="gessologic: an 8-bit CPU wired to ROM, memory and a pixel display, running Pong"></a><br>
<b><a href="https://gesso-logic.vercel.app/">gessologic</a></b>: a logic simulator. An 8-bit CPU of 8,559 gates plays Pong at 18 kHz while you rewire it.
</td>
</tr>
</table>

## Fast

Every web framework you have used shares one thread between your work and your interface. Parse a file, diff a document, sort a hundred thousand rows, and the pointer sticks while the two take turns. The usual fix is to move the work into a worker and post the results back, by hand, per feature, forever.

Gesso moves the **interface** instead, and moves it once. Layout and paint run in a render worker on an `OffscreenCanvas`, your application gets a worker of its own, and the main thread only forwards input. In the demo above, each copy ticks every 40 ms:

|                 | Worst gap between two ticks, main thread blocked for 3 s |
| --------------- | -------------------------------------------------------: |
| **Main thread** |                                                 3,007 ms |
| **Gesso**       |                                                    43 ms |

One run in headless Chrome, the one in the GIF. [Press the button yourself](https://gesso-docs.vercel.app/guide/why-gesso).

- **A small main thread.** The shell is held under a <!-- proof:shell-budget-kb -->20<!-- /proof --> kB gzipped budget, and CI greps its bytes for Canvas2D calls so the engine cannot creep back.
- **Cost follows the change, not the tree.** A text edit deep in a 10k-node page re-measures fewer than 20 nodes. A scroll frame re-measures none. Both are CI budgets.
- **A hundred thousand rows.** `LazyColumn` mounts what is on screen plus an overscan band, and keeps the row under your eye still when estimates above it change.
- **Idle means idle.** An app with nothing moving reports `ticks 0.00` in its frame metrics.

## AI first

A Gesso app already declares what it holds and what it can be asked to do, as a channel of plain data and typed commands. That is an AI agent's tool list, so **every Gesso app is an MCP server with nothing more written.** This is the channel the scaffold writes:

```ts
// clicks.ts: the count, as a channel both sides import
import { defineChannel } from 'gesso-framework';

/** How many times the button has been pressed. */
export const Clicks = defineChannel('clicks', {
  view: {
    /** The count so far. */
    count: 0
  },
  commands: {} as {
    /**
     * Adds to the count, as the button does.
     * @param by How many to add; 1 when left out.
     */
    add(by?: number): void;
    /** Puts the count back to 0. The person is asked first. @destructive @confirm */
    reset(): void;
  }
});
```

From that, an agent gets `clicks_view`, `clicks_add` and `clicks_reset`, described from the JSDoc and checked against the types. Because `reset` is marked `@confirm`, the person is asked on screen before it runs. For anything no channel covers, `ui_snapshot`, `ui_press`, `ui_type` and `ui_key` read and operate the screen the way a screen reader does.

- **Bring your own AI.** Your app holds no model, no API key and no AI bill. The person connects the AI they already use (Claude, Codex, Gemini or any MCP client) and it works the app through the same channels your interface does.
- **While you develop,** `pnpm dev` serves MCP at `/__gesso/mcp` and prints the lines to connect Claude Code, Codex or Gemini CLI.
- **In the browser,** `createApp({ webmcp: true })` registers the same tools with WebMCP. **On a server or a desktop,** `mcpHandler` from `gesso-framework/agent` serves them over HTTP.
- **Easy for an agent to write, too.** New projects carry an `AGENTS.md`, the docs are published as [llms.txt](https://gesso-docs.vercel.app/llms.txt), and most wrong guesses are type errors. [Built for AI agents](https://gesso-docs.vercel.app/guide/built-for-agents) has the rest.

## Thirty seconds of code

A component is a function that runs **once**. State is a cell, and a cell bound to a prop updates that prop and nothing else:

```tsx
// Counter.tsx: a component with state of its own
import { Button } from 'gesso-components';
import { computed, input, internalState, type Inputs } from 'gesso-framework';

export function Counter(inputs: Inputs<{ label?: string }>) {
  const label = input(inputs.label, 'Count');
  const count = internalState(0);
  const caption = computed(() => `${label.value}: ${count.value}`);

  return (
    <row gap={12} x="center" y="center">
      <text text={caption} textStyle="title" />
      <Button label="Add one" onClick={() => count.value++} />
    </row>
  );
}
```

Notice what isn't there. No re-render pass, so nothing to memoise and no dependency array to keep honest. No virtual DOM: a component's identity _is_ its node's identity. No CSS: `gap` and `x` are typed props on a layout engine, so `y="middle"` is a compile error. No colours: `Button` reads the theme. The same function mounts in a worker, on the main thread, or in a vitest test with no browser.

Two more files make it an app. The render worker names the root, and the page mounts it:

```ts
// worker.ts: the render worker, where everything is drawn
import { renderRoot } from 'gesso-framework';
import { Counter } from './Counter';

renderRoot(Counter);
```

```ts
// main.ts: the main thread's entire job
import { createApp } from 'gesso-framework';

createApp().mount('#app');
```

With `gesso()` from `gesso-vite-plugin` in your Vite config, the plugin finds `worker.ts` and writes its `new Worker(...)` line. An application with real work gives it a third file, an app worker; [How it works](ARCHITECTURE.md) shows one.

## Runs anywhere

```bash
pnpm create gesso-app my-app --template electrobun    # the same app, as a native desktop app
```

| Target      | How                                                                                           | Status                                |
| ----------- | --------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Web**     | `vite build` writes static files. Any host serves them: Vercel, Cloudflare, Netlify, a bucket | Shipping: the four apps above         |
| **macOS**   | [Electrobun](https://electrobun.dev), in the system's own WKWebView                           | Runs                                  |
| **Linux**   | Electrobun, in WebKitGTK                                                                      | Runs                                  |
| **Windows** | Electrobun, in WebView2                                                                       | Opens in CI; not yet used by a person |

A desktop app is the same components and the same channels. Its state lives in the main process, so every window shows the same state, and the window is the platform's own webview, not a bundled Chromium. [Gesso on Electrobun](apps/docs/structure/gesso-on-electrobun.md) goes from nothing to a native window.

### Browsers

Gesso needs `OffscreenCanvas` and module workers. Where they are missing, `createApp` throws and names `createSyncApp`, which runs the same components on the main thread. WebGPU is optional: without it, Gesso paints with Canvas2D.

| Browser            | Status          | How we know                                                                  |
| ------------------ | --------------- | ---------------------------------------------------------------------------- |
| **Chrome, Edge**   | Supported       | Every gate in CI runs in Chrome                                              |
| **Firefox**        | Works           | `pnpm check:browsers --browser firefox` passes in Firefox 162; not yet in CI |
| **Safari** (macOS) | Works           | `pnpm check:browsers --browser safari` passes in Safari 27; not yet in CI    |
| **Safari** (iOS)   | Checked by hand | [CONTRIBUTING.md](CONTRIBUTING.md) says how                                  |

## Is it for you?

Gesso is a runtime for **applications**: editors, dashboards, tools, anything with a hundred thousand rows or a computation the interface must not wait on.

| Reach for it when                                                   | Don't when                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Your app does real work and the interface must not feel it          | Your screen is a document, an article or a marketing page                                                           |
| A scroll through 100,000 rows has to stay at 60 fps                 | Crawlers, view-source or browser extensions need to read it                                                         |
| You want layout you can reason about and ask questions of           | Most of the screen is form fields or someone else's DOM ([DOM islands](apps/docs/guide/dom-islands.md) cover a few) |
| You want tests that run in node and query what a screen reader sees | You need the React ecosystem more than you need the thread                                                          |

[Why Gesso](https://gesso-docs.vercel.app/guide/why-gesso) compares it framework by framework. To adopt it one panel at a time inside a React app, use `gesso-react`.

## Proof, not promises

A figure in this README is written by a script, and CI fails when the repository stops agreeing with it.

| Claim                           | Evidence                                                                                                                                | Run it                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Layout matches Chrome           | <!-- proof:layout-cases -->280<!-- /proof --> conformance cases, every box within 0.1 px of Chrome's                                    | `pnpm test:run`            |
| Text breaks where Chrome breaks | <!-- proof:text-paragraphs -->151<!-- /proof --> paragraphs in seven scripts, from Latin and CJK to Arabic, Devanagari and colour emoji | `pnpm fixtures:text:check` |
| The main thread stays small     | The shell is under its <!-- proof:shell-budget-kb -->20<!-- /proof --> kB budget, and holds no Canvas2D call                            | `pnpm check:bundle`        |
| The packages work as published  | Each package is packed, installed into a fresh Vite app, typechecked, built and clicked in Chrome                                       | `pnpm check:install`       |
| This README's code compiles     | Every code block above is typechecked under `strict` against the packages                                                               | `pnpm readme:check`        |
| It stays this way               | More than <!-- proof:tests -->9,800<!-- /proof --> tests in more than <!-- proof:test-files -->700<!-- /proof --> files, on every push  | `pnpm test:run`            |

Not claimed: no screen reader has been run against Gesso, and the worker figures above are Chrome's alone. [PROOF.md](PROOF.md) lists every claim, which ones are checked by hand, and which CI jobs are switched off and why.

## Packages

All are on npm under MIT. `pnpm create gesso-app` installs the ones a new app needs.

| Package             | What it is                                                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gesso-framework`   | Components, cells, the frame runtime, channels, routing and the worker barrier                                                                       |
| `gesso-core`        | The retained graph, layout, text, the two renderers, input and theming                                                                               |
| `gesso-components`  | <!-- proof:components Words -->Fifty-nine<!-- /proof --> components under one contract: themed, keyboard operable, announced to assistive technology |
| `gesso-testing`     | Mount a component with no browser and query it as a screen reader would                                                                              |
| `gesso-devtools`    | The error overlay, and the devtools panel that opens inside the app while you develop it                                                             |
| `gesso-vite-plugin` | Finds an app's worker entries and writes their wiring and hot replacement. Optional                                                                  |
| `gesso-electrobun`  | Runs an app in an Electrobun window, with its state in the main process                                                                              |
| `gesso-react`       | Mounts a Gesso app inside a React app, one panel at a time                                                                                           |
| `gesso-sync`        | Collaborative channels over Yjs, with presence, offline storage and undo of your own edits                                                           |
| `create-gesso-app`  | The scaffold, with a browser template and a native window template                                                                                   |

## Status

Gesso is pre-1.0 and the API still moves, in the open: each package's public surface is committed as an API report, so an addition or a removal shows up as a diff in review, and every release says in its `CHANGELOG.md` what changed and why.

- **Use it:** `pnpm create gesso-app my-app`, then the [docs](https://gesso-docs.vercel.app). [Installation](apps/docs/guide/installation.md) covers setting a project up by hand.
- **Understand it:** [How it works](ARCHITECTURE.md) has the threads, the barrier, the frame and a map of every part.
- **Work on it:** [CONTRIBUTING.md](CONTRIBUTING.md) has the playground, the scripts and the gates. Security reports go to [SECURITY.md](SECURITY.md).

_gesso_ (**JESS**-oh): the primer coat that makes a raw canvas take paint. Licensed [MIT](LICENSE), root and every package.
