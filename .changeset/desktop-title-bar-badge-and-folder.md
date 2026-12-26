---
'gesso-framework': minor
'gesso-electrobun': minor
'create-gesso-app': minor
---

A desktop app can draw its own title bar, put a count on its icon, and show a file in its folder.

`WindowTitleBar`, from the new `gesso-electrobun/title-bar`, is a title bar your page draws, with room for your own controls in it. It moves the window when dragged, maximizes it when pressed twice, and has the window's buttons on Windows and Linux; a Mac keeps its own. The page registers `windowDragIsland`, and the main process makes the window with `drawnTitleBar()` and returns it as `window`:

```tsx
// the render worker
<WindowTitleBar title="Juniper Stock">
  <Button label="Share" size="small" variant="plain" onClick={share} />
</WindowTitleBar>;

// the window
createApp({ islands: [windowDragIsland] /* … */ });

// the main process, in `open`
const window = new BrowserWindow({ ...drawnTitleBar(), title: 'Juniper Stock' /* … */ });
return { window /* … */ };
```

`app.setBadge(3)`, or `NativeService.setBadge(3)` in a screen, puts a count on the application's icon: in the Dock, over the taskbar button on Windows, on a Linux panel that shows one, and on an installed web app. Pass Electrobun's `Dock` to `electrobunNative` for macOS.

`NativeService.showInFolder(path)` shows a file in Finder, File Explorer or a Linux desktop's own file manager, and says when it could not. In the main process it is `showInFolder(path, { Utils })`.

If you wrote a `NativeHost` of your own, it has two more requests to answer, `showInFolder` and `badge`, and two more capabilities by the same names.
