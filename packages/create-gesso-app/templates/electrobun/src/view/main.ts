/**
 * The window's main thread, and its whole job.
 *
 * It builds the bridge to the main process, hands it to the shell as
 * the application layer, and mounts. Every patch goes from the main
 * process straight into the render worker as a body this thread
 * carries and never reads, which is what keeps a webview's main thread
 * a transport rather than a router.
 */
import type { GessoFrame } from 'gesso-electrobun';
import { createElectrobunBridge, windowRoute } from 'gesso-electrobun/view';
import { createApp } from 'gesso-framework';
import { Electroview } from 'electrobun/view';

import type { GessoWindowRPC } from '../shared/rpc';

const bridge = createElectrobunBridge({
  send: frame => view.rpc?.send.gessoFrame(frame),
  // The main process is the only side that knows, so the shell is told
  // rather than left to ask `matchMedia`, which lies in this webview.
  // It is what `auto` follows; a screen that asks for `light` or `dark`
  // (`ShellService.preferColorScheme`) still gets it.
  onColorScheme: scheme => shell.setPlatformColorScheme(scheme)
});

const rpc = Electroview.defineRPC<GessoWindowRPC>({
  maxRequestTime: 30_000,
  handlers: {
    requests: {},
    messages: { gessoFrame: (frame: GessoFrame) => bridge.receive(frame) }
  }
});
const view = new Electroview({ rpc });

const host = document.getElementById('app');
if (host === null) {
  throw new Error('index.html has no #app element to mount into.');
}

const shell = createApp({
  // Written out literally, and it has to be: a bundler emits a chunk
  // for a worker it can see constructed, and cannot see through a
  // variable holding the URL.
  renderWorker: () => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }),
  // The application layer is in another process, so this is the bridge
  // rather than a data worker. The render worker cannot tell.
  appLogicWorker: bridge.endpoint,
  // A window has no address bar, so its routes are its own. It starts
  // at the route the main process opened it at, if it was given one.
  history: { mode: 'memory', initialUrl: windowRoute() },
  // A link in a desktop application belongs in the person's browser,
  // which only the process outside this window can reach.
  onOpenUrl: url => bridge.openUrl(url),
  // A Cmd-click on an in-app link opens another window of this
  // application, at that route.
  onOpenRoute: url => bridge.openRoute(url),
  // File pickers, the clipboard, notifications, menus and deep links
  // (`NativeService`) are the operating system's, answered by the main
  // process. A screen asks the same way it would in a browser tab.
  native: bridge.native,
  // The window is all app: a key pressed before anything is clicked is its.
  pageKeys: true,
  onError: (message, stack, source) => console.error(`[gesso ${source}] ${message}`, stack)
});
shell.mount(host);

// The devtools: a button in the corner, and Alt+Shift+D. `hutch run dev`
// and `start` build this page in Vite's development mode. Every other
// build puts its own mode here, which leaves the whole branch out, so an
// application made for people carries none of it.
if (import.meta.env.MODE === 'development') {
  void import('gesso-devtools').then(({ mountDevtools }) => mountDevtools(shell));
}
