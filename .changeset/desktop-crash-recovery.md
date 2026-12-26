---
'gesso-framework': minor
'gesso-electrobun': minor
'create-gesso-app': minor
---

A desktop app can come back from a crash, of a window or of the whole application.

A window's page runs in a process of its own, and when that process died the window froze for good. Give the transport your `open` returns a `reload`, and `createDesktopApp` notices within about 10 seconds (`pageTimeoutMs`) and loads the page again at the route it was at. It shows what it showed, because the application layer is in the main process; a scroll offset, or text no channel has heard of, is lost. `onPageLost` says when it happens.

`rememberSession({ file, fs, events })` keeps what was going on for the next run, should this one be killed or throw: the open windows and their routes, and any value you `keep` by name. The Electrobun template does both. In an app you already have:

```ts
const session = rememberSession({
  file: join(Utils.paths.userData, 'session.json'),
  fs,
  events: Electrobun.events
});
const draft = new BehaviorSubject(session.kept<string>('draft') ?? '');
session.keep('draft', draft);

const app = createDesktopApp({
  session,
  open: (receive, handle) => {
    // …the RPC and the window
    return {
      // …what it returns now
      reload: route => window.webview.loadURL(withWindowRoute('views://mainview/index.html', route))
    };
  }
});
if (!app.restoreWindows()) app.openWindow();
```

`serveRemoteChannels` now serves a page that is loaded again over the same transport as a new page. The connection of the page before it used to stay open and patch the new one's channels as well. If you drive it yourself, it has `ping`, `onAlive`, `onRoute` and `onReload` to do the same with.
