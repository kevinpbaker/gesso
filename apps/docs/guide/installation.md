---
description: Set up a project against the Gesso packages, and choose between the worker and single-thread configurations.
---

# Installation

An application starts from three Gesso packages and a bundler that
understands workers. A Gesso project is an ordinary Vite project that happens to draw its interface
into a canvas, with no build step of its own and one optional plugin:
[`gesso-vite-plugin`](/tooling/vite-plugin) writes the worker
construction, the hot-replacement wiring and the development error
overlay, all of which you can also write yourself.

The quickest way to get one is the scaffold,
[create-gesso-app](/tooling/create-gesso-app), which writes every file
on this page for you:

```bash
pnpm create gesso-app my-app
cd my-app
pnpm install
pnpm dev
```

Read on if you want to know what those files are and why, or to set a
project up by hand.

## The packages

| Package             | What it is                                                                   |
| ------------------- | ---------------------------------------------------------------------------- |
| `gesso-core`        | The engine: elements, layout, the two renderers, input, text, theming        |
| `gesso-framework`   | Components, cells, the runtime, the shells, channels, routing                |
| `gesso-components`  | The component library: inputs, overlays, structure, data, media              |
| `gesso-vite-plugin` | Writes the worker construction, hot replacement and the error overlay        |
| `gesso-devtools`    | The error overlay and the inspector, in development only                     |
| `gesso-testing`     | `renderTest` and its queries, for testing a component with no browser at all |

`gesso-core` and `gesso-framework` are what an application always
needs. `rxjs` is a peer of both: an Observable is the binding, so it is
your dependency as much as theirs. The other packages are for one job
each: [`gesso-react`](/structure/embedding) mounts Gesso inside a React
app, [`gesso-sync`](/structure/collaboration) lets people edit together,
[`gesso-electrobun`](/structure/gesso-on-electrobun) makes a desktop
app, and [`create-gesso-app`](/tooling/create-gesso-app) is the
scaffold.

This is the scaffold's `package.json`:

```json
{
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "gesso-components": "^0.12.0",
    "gesso-core": "^0.12.0",
    "gesso-framework": "^0.12.0",
    "rxjs": "^7.8.2"
  },
  "devDependencies": {
    "gesso-devtools": "^0.12.0",
    "gesso-vite-plugin": "^0.12.0",
    "typescript": "~7.0.2",
    "vite": "^8.2.0"
  }
}
```

Add `gesso-testing` and `vitest` when you write tests. The packages are
0.x, so a caret range stays on one minor version: move to a new minor
on purpose.

## Vite

One plugin. Take it out and the application still runs, with the
worker construction written in `main.ts` instead.

```ts
// vite.config.ts
import { gesso } from 'gesso-vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [gesso()]
});
```

## TypeScript

Nothing exotic. `moduleResolution: "bundler"` is the line that has to be
right, because the packages ship `exports` maps. The two `jsx` lines let
you write elements as markup, which is how this site's examples are
written.

```json
{
  "compilerOptions": {
    "target": "es2023",
    "module": "esnext",
    "lib": ["ES2023", "DOM"],
    "types": ["vite/client"],
    "moduleResolution": "bundler",
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "strict": true,
    "noEmit": true,

    "jsx": "react-jsx",
    "jsxImportSource": "gesso-framework"
  },
  "include": ["src"]
}
```

JSX here is a spelling, not a runtime. It compiles onto the element
factories and produces the identical tree, so these two lines are the
whole of the difference:

```tsx
<row gap={8} y="center">
  <text text="Ready" />
</row>
```

```ts
Row({ gap: 8, y: 'center' }, Text({ text: 'Ready' }));
```

Drop the `jsx` lines and the second form still works. Nothing in the
framework requires JSX, and there is no runtime cost either way. The
documentation uses markup because nested layout reads better as markup.

## A host to draw into

The canvas is sized to its host element, so the host needs a size. This
is the whole of the HTML a Gesso application needs:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>My app</title>
    <style>
      html,
      body {
        margin: 0;
        height: 100%;
      }
      #app {
        width: 100vw;
        height: 100vh;
      }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

## Two configurations

**The worker route is the one to build on.** Components, layout, paint
and input all run in a render worker; the main thread creates the
canvas, forwards events and does nothing else, so main-thread work
cannot delay a frame.

```ts
// main.ts: the main thread's entire job
import { createApp } from 'gesso-framework';

createApp().mount('#app');
```

```ts
// worker.ts: everything the person sees
import { renderRoot } from 'gesso-framework';
import { App } from './App';

renderRoot(App);
```

`gesso-vite-plugin` finds `worker.ts` beside `main.ts` and writes the
`new Worker(new URL(...))` construction, the only form a bundler emits
a chunk for. Without the plugin, write it yourself:

```ts
createApp({
  renderWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
}).mount('#app');
```

A component cannot cross `postMessage`, which is why the root is named
inside the worker rather than passed to it. That one constraint is the
reason for the second file.

**Single-thread** mounts the same tree on the calling thread:

```ts
import { createSyncApp } from 'gesso-framework';
import { App } from './App';

createSyncApp(App).mountSync('#app');
```

Use it for tests, for headless rendering, and where `OffscreenCanvas` is
not available. It is not the default for an interactive application,
because everything the framework does is then competing with everything
else on the main thread.

Both configurations run the identical runtime, so a screen written for
one runs unchanged on the other.

## Check it works

Draw something with no state in it at all:

```tsx
// App.tsx
export const App = (
  <column gap={8} padding={24}>
    <text text="Hello from a worker" />
  </column>
);
```

There is no import: the elements are intrinsic, resolved by
`jsxImportSource`, the same way `<div>` needs no import in React.

`pnpm dev`, and the text is on a canvas. [Your first
component](/guide/counter) is the next ten minutes.
