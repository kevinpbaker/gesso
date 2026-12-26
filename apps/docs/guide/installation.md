---
description: Set up a Gesso project with the scaffold or by hand, and check that it draws.
---

# Installation

A Gesso project is an ordinary Vite project that draws its interface
into a canvas. It needs three Gesso packages, RxJS, and one optional
Vite plugin. The scaffold writes every file on this page for you.

```bash
pnpm create gesso-app my-app
cd my-app
pnpm install
pnpm dev
```

The page then shows a screen drawn by a render worker. This is the
smallest screen that proves the setup works:

<LiveExample id="installcheck" height="120" />

<<< @/src/examples/InstallCheckExample.tsx#app

The elements need no import. They are intrinsic, resolved by
`jsxImportSource`, the same way `<div>` needs no import in React.

Read on to see what the scaffold writes, or to set a project up by hand.
[create-gesso-app](/tooling/create-gesso-app) has the scaffold's options.

## The packages

| Package             | What it is                                                                    |
| ------------------- | ----------------------------------------------------------------------------- |
| `gesso-core`        | The engine: elements, layout, the two renderers, input, text, theming         |
| `gesso-framework`   | Components, cells, the runtime, the shells, channels, routing                 |
| `gesso-components`  | The component library: inputs, overlays, structure, data, media               |
| `gesso-vite-plugin` | Writes the worker construction, hot replacement, the overlay and the devtools |
| `gesso-devtools`    | The error overlay and the devtools panel, in development only                 |
| `gesso-testing`     | `renderTest` and its queries, for testing a component with no browser at all  |

`gesso-core` and `gesso-framework` are what every application needs.
`rxjs` is a peer of both: a binding is an Observable, so RxJS is your
dependency as much as theirs. This is the scaffold's `package.json`:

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
    "gesso-components": "^0.14.0",
    "gesso-core": "^0.14.0",
    "gesso-framework": "^0.14.0",
    "rxjs": "^7.8.2"
  },
  "devDependencies": {
    "gesso-devtools": "^0.14.0",
    "gesso-vite-plugin": "^0.14.0",
    "typescript": "~7.0.2",
    "vite": "^8.2.0"
  }
}
```

Add `gesso-testing` and `vitest` when you write tests. The packages are
0.x, so a caret range stays on one minor version: move to a new minor on
purpose.

## Vite

One plugin. It writes the render worker's construction, the
hot-replacement wiring, the development error overlay and the devtools
panel, which `Alt+Shift+D` opens in the running app. Take it out
and the application still runs, with the worker construction written in
`main.ts`. [The Vite plugin](/tooling/vite-plugin) has the details.

```ts
// vite.config.ts
import { gesso } from 'gesso-vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [gesso()]
});
```

## TypeScript

`moduleResolution: "bundler"` is the line that must be right, because
the packages ship `exports` maps. The two `jsx` lines let you write
elements as markup.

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

JSX here is a spelling, not a runtime. It compiles to the element
factories and gives the same tree, so these two are the same:

```tsx
<row gap={8} y="center">
  <text text="Ready" />
</row>
```

```ts
Row({ gap: 8, y: 'center' }, Text({ text: 'Ready' }));
```

## A host to draw into

The canvas takes the size of its host element, so the host needs a size.
This is all the HTML a Gesso application needs:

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
        overscroll-behavior: none;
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

## Two entry files

The main thread creates the canvas, forwards events, and does nothing
else:

```ts
// main.ts
import { createApp } from 'gesso-framework';

createApp().mount('#app');
```

The render worker draws everything the person sees:

```ts
// worker.ts
import { renderRoot } from 'gesso-framework';
import { App } from './App';

renderRoot(App);
```

A component cannot cross `postMessage`, so the worker names the root
itself. `gesso-vite-plugin` finds `worker.ts` beside `main.ts` and writes
the `new Worker(...)` construction for you. [Workers](/guide/workers)
explains what runs where, how to write that construction by hand, and
when to mount on one thread with `createSyncApp` instead.

## Next

[Your first component](/guide/counter) adds state and a click to this
screen.
