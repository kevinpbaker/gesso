---
description: 'Use ShellService to reach the clipboard, urls, the page title, files and the platform preferences from a render worker, which has no window of its own.'
---

# Shell services

A render worker has no `window`, no `document`, no
`navigator.clipboard` and no `matchMedia`. The shell, the small piece of
code on the main thread that owns the canvas, has them. `ShellService`
is how a component asks the shell for something and reads what it
reports.

The example is an order's share panel. Press Copy link: the request
crosses to the main thread, which writes the clipboard, and the answer
comes back to the panel.

<LiveExample id="shellservices" height="260" />

<<< @/src/examples/ShellServicesExample.tsx#shell

## Asking the shell for something

```ts
const shell = ctx.inject(ShellService);
```

| Request                     | What the shell does                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `copyText(text)`            | Writes the clipboard; the promise says whether it landed                                                                       |
| `copyImage(png, text?)`     | Puts a PNG on the clipboard, with text beside it; the promise says whether it landed                                           |
| `readText()`                | Reads the clipboard for a Paste chosen from a menu; `null` when refused                                                        |
| `openUrl(url)`              | `window.open(url, '_blank', 'noopener,noreferrer')`                                                                            |
| `openRoute(url)`            | Opens the app at one of its own urls somewhere new; see [Routing](/structure/routing#links-and-opening-a-screen-somewhere-new) |
| `redirect(url)`             | Replaces the page with `url`, after a scheme check                                                                             |
| `openPopup(…)`              | Opens a popup window and says whether it opened; see [Signing in](/recipes/signing-in)                                         |
| `setTitle(title)`           | Writes `document.title`; a route's `title` calls it for you                                                                    |
| `warnOnLeave(on)`           | Has the browser ask before the page is closed or left, while work is unsaved                                                   |
| `requestFullscreen(enter)`  | Asks to fill the screen; `fullscreen` reports what happened                                                                    |
| `preferColorScheme(scheme)` | Asks the shell to report `light` or `dark` whatever the platform says, or `auto` again                                         |
| `setUiScale(scale)`         | Draws the whole interface larger or smaller; see below                                                                         |

A request reaches the shell one message after the click that caused it.
Most return nothing. The clipboard ones return a promise because a
browser can refuse: the clipboard wants a focused document, some
browsers want a fresh gesture, and a picture needs `ClipboardItem`.
Await the answer when you tell the person what happened, as the example
does, so a refusal is not reported as "Link copied". With no shell
installed, the answer is `false` at once.

`setTitle`, `warnOnLeave` and `preferColorScheme` are states, not
events: a shell that arrives later is told the current one, and saying
the same thing twice sends nothing. Turn `warnOnLeave` off as soon as
the work is safe, because a page with a `beforeunload` listener does not
go into the browser's back/forward cache.

### Leaving the page

`openUrl` opens a tab beside the app, and the router's `navigate` moves
between screens inside it. `redirect` replaces the page, and what the
app held in memory goes with it. A server sign-in needs exactly that:
the page goes to the app's server, on to the identity provider, and
comes back signed in.

```ts
signIn = () => this.shell.redirect('/api/auth/login');
signOut = () => this.shell.redirect('/api/auth/logout');
```

A relative url resolves against the page. The shell refuses a url whose
scheme is not `http`, `https` or the page's own, and warns on the
console instead, because `location.assign('javascript:…')` runs the
script. Check a redirect target built from data, such as a `returnTo`
from the address bar, all the same. `createApp({ onRedirect })` replaces
`location.assign` for a host that needs something else, after the check.

## What the shell reports

The shell sends each of these at start-up and again on every change, so
an app in dark mode never draws a light first frame. Each is a
read-only cell, because the shell is the only writer.

| Signal                           | Says                                                                 |
| -------------------------------- | -------------------------------------------------------------------- |
| `colorScheme`                    | `light` or `dark`; see [Light and dark](/guide/appearance)           |
| `contrast`                       | `high` when the person asked for more contrast                       |
| `pointer`                        | `coarse` on a touch screen, `fine` with a mouse                      |
| `windowActive`                   | whether the window is shown and has focus                            |
| `textScale`                      | the browser's text size over 16; see [Text](/guide/text)             |
| `viewportInsets`                 | what a notch or a soft keyboard covers; see [Insets](/layout/insets) |
| `fullscreen`, `uiScale`          | the result of the requests above                                     |
| `AnimationService.reducedMotion` | the motion preference, which the animation driver follows            |

The framework reads the motion preference itself, so it lives on
`AnimationService`. It reads nothing else here: what dark or high
contrast looks like is the application's theme. `currentColorScheme`
gives the value without a subscription, for a click handler.
`AnimationService.applyReducedMotion` is public, so an app can offer its
own motion setting; the last caller wins.

## Size, pixel ratio and scale

There is no viewport size on `ShellService`. A screen answers a size
change through layout. The shell watches the element the app was
mounted into, posts its CSS size and `devicePixelRatio`, and the runtime
lays out again and repaints in the same task, because resizing a canvas
clears it.

So an app is in CSS pixels throughout: `padding={16}` is 16 CSS pixels
on a laptop and on a 3x phone, and the ratio never reaches a component.
A zero-sized report, from a hidden host, is ignored.

`setUiScale(scale)` zooms the app, as an editor's View › Zoom does:
from 0.25 to 4, read back as `uiScale`. The runtime lays out at the
window's size divided by the scale and draws at the pixel ratio times
it, so text stays sharp. Pointer positions, layout reads and an agent's
clicks stay in the app's own pixels, and a `surface` keeps its size on
the screen. It works in a render worker only: under `GessoApp` it does
nothing. Pass `interceptKey` to `createApp` to keep Ctrl or Cmd with
`=`, `-` and `0` from zooming the browser as well.

## Files and folders

Pickers, downloads and `FileSystemFileHandle`s belong to the window, so
opening and saving are requests that return a promise of a
`ShellFileResult`:

```ts
const CSV = [{ description: 'CSV', mediaType: 'text/csv', extensions: ['.csv'] }];

// In the click handler, before anything slow: a picker needs the gesture.
const opened = await shell.openFiles({ accept: CSV });
if (opened.outcome === 'ok') {
  const [file] = opened.files; // name, mediaType, bytes, handle
}

const saved = await shell.saveFile({ name: 'orders.csv', text, mediaType: 'text/csv', accept: CSV });
// saved.saved: { name, handle, via: 'file' | 'download' }
```

| Request                            | What the shell does                                                     |
| ---------------------------------- | ----------------------------------------------------------------------- |
| `openFiles(options)`               | `showOpenFilePicker`, or a file input; reads each file's bytes          |
| `saveFile(options)`                | writes to `handle` when given; else `showSaveFilePicker`, or a download |
| `reopenFile(handle)`               | reads a remembered file, asking for permission again if it lapsed       |
| `recentFiles()`                    | lists remembered files and folders, most recent first                   |
| `forgetFile(handle)`               | stops remembering one                                                   |
| `openDirectory(options)`           | `showDirectoryPicker`; remembers the folder and reads nothing in it     |
| `reopenDirectory(handle, options)` | asks for a remembered folder again, in `read` or `readwrite` mode       |

| `outcome`     | Means                                                   |
| ------------- | ------------------------------------------------------- |
| `ok`          | it worked                                               |
| `cancelled`   | the person closed the picker: a decision, not a failure |
| `denied`      | the browser refused, most often for want of a gesture   |
| `unsupported` | this shell has no way to do it                          |
| `failed`      | anything else, with `error` saying what                 |

A handle is a number. The real handle cannot cross the barrier, so the
shell keeps it in IndexedDB and hands out its key, and the number names
the same file after a reload. The permission does not survive a reload,
so `reopenFile` and a save to a handle belong in a click handler too.
Without the File System Access API, as in Firefox and Safari, files
arrive with `handle: null` and a save is a download.

A folder is read by the thread that does the work, not through the
shell, so thousands of files never cross to the page:

```ts
// Render worker, in the click handler:
const { directory } = await shell.openDirectory({ mode: 'readwrite' });
if (directory !== null) files.send.openFolder(directory.handle);

// App worker:
import { rememberedDirectory } from 'gesso-framework';
const folder = await rememberedDirectory(handle); // a FileSystemDirectoryHandle, or null
```

## Limits

- **Only Chrome has run these.** WKWebView and WebView2 have not.
- **`openUrl` and `redirect` are not demonstrated here,** because they
  would take you off this page. The scheme check is covered by a spec.
- **The clipboard's `execCommand` fallback has no test.** It runs when
  `navigator.clipboard` is missing or refuses.
- **The file pickers were replaced in automation** by functions that
  return Origin Private File System handles, since automation cannot
  click a native dialog. The file-input and download fallbacks are
  covered only by specs.
- **A dismissed file input reports `cancelled` only where the browser
  fires `cancel`.** Elsewhere the promise waits.

## Next

[Undo and redo](/structure/undo): the application's own undo stack,
and how it shares Mod+Z with a text field.
