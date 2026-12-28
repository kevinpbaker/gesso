---
description: Move an application from Gesso 0.12 to 0.13, with the code to change, the behaviour to check and the edits an existing desktop app needs.
---

# Upgrading to 0.13

No public name was removed in 0.13, so most applications need only the new version numbers. Two kinds of application need edits: one that handles every error source by name, and a desktop app made from the Electrobun template.

## Change the versions

The packages are 0.x, so `^0.12.0` never moves to 0.13 on its own. Set every `gesso-*` package in `package.json` to the same range, then install:

```json
{
  "dependencies": {
    "gesso-components": "^0.13.0",
    "gesso-core": "^0.13.0",
    "gesso-framework": "^0.13.0"
  },
  "devDependencies": {
    "gesso-devtools": "^0.13.0",
    "gesso-vite-plugin": "^0.13.0"
  }
}
```

Do the same for `gesso-electrobun`, `gesso-react`, `gesso-sync` and `gesso-testing` if you use them. They are released together, and the page and the render worker have to run the same version.

## Code that stops compiling

### A handler for every error source

`onError` now also hears what fails to build: a stream bound to a property that throws, a screen that throws as the router shows it, a modifier that throws. Each arrives with the new source `build`. A `switch` that covers every `RuntimeErrorSource` needs a case for it:

```diff
 switch (source) {
   case 'listener':
     return 'A button or field failed';
+  case 'build':
+    return 'Part of the screen could not be shown';
   // the other sources as before
 }
```

### A listener for a single-thread app

`GessoApp.onError` hears two more sources, `build` and `frame`. A listener whose type names only the old two no longer fits, so use the exported type:

```diff
+import type { SyncErrorListener } from 'gesso-framework';

-const report = (message: string, stack: string | undefined, source: 'renderer' | 'listener') => {
+const report: SyncErrorListener = (message, stack, source) => {
   send({ message, stack, source });
 };
 app.onError(report);
```

Expect more reports than before in either case. These failures happened in 0.12 too, and reached only a console.

### A stand-in for one of Gesso's own objects

Some interfaces have a new member, which matters only if you build the object yourself, usually as a fake in a test: `PaintSurface.blend`, `DesktopApp.setFrontWindow`, `RemoteBridge.native`, `RemoteChannelHost.sendNativeEvent` and `OverlayHandle.leave`.

## Behaviour to check

These compile as they are and act differently.

| What                                | In 0.12                                        | In 0.13                                                                    |
| ----------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| A `ScrollView` in a worker app      | The render worker scrolled it                  | The page scrolls it, so a busy worker does not hold it back                |
| Canvases in the host element        | One, unless the app used a `surface`           | The app's canvas first, then the page's own for scrolling and motion       |
| An `Image` with `alt=""`            | Role `image` with an empty name                | Decorative: no role and no name                                            |
| Text in a `role="button"` element   | Could be selected                              | Cannot, as in `<button>`; `selectable={true}` brings it back               |
| `CommandPalette`, searchable `Menu` | Letters scattered anywhere in keywords matched | Keywords, detail and group match a run of letters or the initials of words |
| `standardMenu` on Windows, Linux    | Mac items such as Hide and Bring All to Front  | File, Edit and Window, with what works there                               |
| Picture requests                    | All opened at once                             | 16 at a time, 4 to one host, 20 seconds each, then tried again later       |
| Agent tools over MCP                | Answered in words and in data                  | Words alone, unless the tool lists an `outputSchema`                       |

### Scroll views the page scrolls

A scrolled view's children sit in a box the builder makes. Code that walks nodes with `firstChild`, `nextSibling` and `parent` finds that box. Walk with `shownChildren(node)` and `shownParent(node)` from `gesso-core` to pass over it, or keep a part of the app as it was:

```tsx
<column pageScrollDefault={false}>
  <Legacy />
</column>
```

[Scrolling on the page](/layout/page-scroll) has the rest.

### Tests that look for an image

A query by the role `image` no longer finds a picture whose `alt` is empty. Give the picture a name if a person should hear about it, and take it out of the test if it is decoration.

### Programs that read a tool's data

A program that calls your app's tools over MCP and reads `structuredContent` gets words alone now. Give the tool an `outputSchema`, or ask for the data in the call with `_meta: { 'gesso/structured': true }`. [Agents and MCP](/structure/agents-and-mcp) has both.

## Edits for an existing desktop app

A project made with `create-gesso-app --template electrobun` keeps the code it was made with, so a new version of the packages does not fix these two. The code below is the same in templates from 0.9 to 0.12.

### Hear a window that is closed from its title bar

Until you add this, a window the person closes stays in `windowCount`, its channels go on being served, and `onLastWindowClosed` never fires for it. In `src/main/index.ts`, add two lines to what `open` returns:

```diff
 return {
   send: (frame: GessoFrame) => window.webview.rpc?.send.gessoFrame(frame),
   close: () => window.close(),
+  onClosed: closed => window.on('close', closed),
+  onFocused: focused => window.on('focus', focused),
   nativeWindow: window.ptr
 };
```

### Stop serving agents to every program on the machine

The old template starts an agent server in every build, released ones included, and asks for no token. Any program on the person's machine can read the app's channels and send their commands. The new one starts in a development build only, and asks for a token.

1. In `hutch.config.ts`, move Electrobun and its launcher together. The file below was checked with these versions, not with 2.0.1:

   ```diff
   -// @hutch cli=0.24.3
   +// @hutch cli=0.31.0
    export default {
      // the rest as it was
      electrobun: {
   -    version: '2.0.1'
   +    version: '2.0.8'
      }
    };
   ```

2. Copy [`agent.ts`](https://github.com/kevinpbaker/gesso/blob/main/packages/create-gesso-app/templates/electrobun/src/main/agent.ts) from the template to `src/main/agent.ts`.
3. In `src/main/index.ts`, call it where `serveDesktopAgent` was, with your app's name and your own channels:

   ```diff
   +import { startAgent } from './agent';

   -const agent = serveDesktopAgent([counter], {
   -  name: 'my-app',
   -  confirm: messageBoxConfirm(Utils.showMessageBox)
   -});
   -console.log(`AI agents can connect: claude mcp add --transport http my-app ${agent.url}`);
   +startAgent('my-app', [counter]).catch(error => console.error('Agents cannot connect:', error));
   ```

4. Take `serveDesktopAgent` and `messageBoxConfirm` out of the import from `gesso-electrobun/desktop` if nothing else uses them.
5. Connect your agent again with the line the app prints. The old connection carries no token, so it is refused.

If you have released a build of the app, release another: the copies people have go on serving agents until they are replaced. To offer agents in a release, see [who may connect](/structure/agents-on-the-desktop#who-may-connect).

### Worth taking, and not required

A new project also starts in the desktop's own light or dark appearance, opens native file pickers and menus, and can sign and update itself. An existing app runs without them. Each is a small piece to copy from [the template](https://github.com/kevinpbaker/gesso/tree/main/packages/create-gesso-app/templates/electrobun): `systemColorScheme`, `electrobunNative` with `native: bridge.native` in the view, and `src/main/updates.ts` with `RELEASING.md`.

## Check the upgrade

1. Run your typecheck. It finds everything under [code that stops compiling](#code-that-stops-compiling).
2. Run your tests, and look at any that count canvases, walk nodes or look for images.
3. In a desktop app, open two windows and close one from its title bar. `app.windowCount` should emit 1.

## Next

[Errors and the overlay](/structure/errors-and-the-overlay) lists every error source, and what each one costs the running app.
