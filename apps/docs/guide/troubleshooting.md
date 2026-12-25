---
description: 'Find what is wrong with a Gesso app from what you see: a blank page, a value that stays the same, data that does not arrive, and the error messages explained.'
---

# Troubleshooting

Find the heading that matches what you see or what the error says. Each
one gives the usual cause and the fix.

## Look here first

A canvas shows no broken element, so a Gesso app can fail and still look
fine. Three places say what happened:

- **The page.** Under `npm run dev` with
  [the Vite plugin](/tooling/vite-plugin), an error in the render worker
  is drawn over the app, with the line that threw it.
- **The browser's console.** Without the overlay, the page prints
  `[gesso render worker: <source>]` and the error. Warnings are there
  too, and some mistakes only warn.
- **The type checker.** Run `npm run typecheck`. Vite does not check
  types, so an app with a type error still starts.

[Errors and the overlay](/structure/errors-and-the-overlay) explains what
each source means.

## Installing and starting

### npm stops with `Cannot read properties of null (reading 'edgesOut')` {#edgesout}

This is npm 10, which comes with Node 22, failing on vitest 4. Your
project is fine. Use Node 24 or later, or run that one install with a
newer npm:

```bash
npx npm@11 install --save-dev gesso-testing vitest@4
```

### `createApp() was given no render worker` {#no-render-worker}

Nothing told the page which file draws the app. Add `gesso()` to the
plugins in `vite.config.ts`, or pass `renderWorker` to `createApp`
[yourself](/guide/workers#naming-the-worker-yourself).

### `gesso-vite-plugin found no render worker beside …` {#found-no-render-worker}

The plugin looks beside the file that calls `createApp`, for one of a
few names. `worker.ts` is one. Rename the file, move it, or give the
plugin its name: `gesso({ renderWorker: './paint.ts' })`.
[How it finds the entries](/tooling/vite-plugin#how-it-finds-the-entries)
has the list.

### `Failed to resolve import "react/jsx-runtime"` {#jsx-runtime}

The compiler took your markup for React's. `tsconfig.json` needs both of
these lines:

```json
{ "jsx": "react-jsx", "jsxImportSource": "gesso-framework" }
```

## The page is blank

### There is no error

The element that you mount into has no height. The canvas fills it, so
it has none either. Give the element a size, and give the page one too
if the size is a percentage:

```css
html,
body {
  height: 100%;
}
#app {
  height: 100vh;
}
```

### `the render worker failed to start: its script did not load` {#script-did-not-load}

The browser asked for the worker's file and did not get it. Look for a
404 in the network panel.

If it happens to people just after you release, their tab is from the
version before, and it asks for a file that the new release replaced. A
reload fixes it. Keep the last release's files on the host for a while,
and they will not see it.

### `document is not defined`, or `window is not defined` {#document-is-not-defined}

Components run in a worker, which has no page. If the line is yours, ask
the shell for what you need, such as the clipboard or a link:
[Shell services](/structure/shell-services) has the list. If it is a
library's, the library needs a page, and cannot run in a component.

### `OffscreenCanvas is unavailable` {#offscreencanvas-is-unavailable}

The browser is too old to draw from a worker. If you have to support it,
[mount on one thread](/guide/workers#when-one-thread-is-right).

## Something does not change

### A value stays at what it was first

The component read `.value` while its body ran. The body runs once, so
that is one reading for ever:

```tsx
<text text={`${count.value} orders`} />               // stays at the first count
<text text={computed(() => `${count.value} orders`)} />  // follows it
```

The same goes for an `if` or a `? :` in the body: use
[`Show`](/guide/lists-and-conditionals). The console warns about an input
or a `computed` that was read this way, and names the component. It does
not warn about an `internalState`.

### A list does not show what was added

The array was changed in place, and a cell compares the array and not
what is in it. Write a new one:

```ts
orders.value.push(order); // nothing hears about it
orders.value = [...orders.value, order];
```

### A command was sent, and the view still has the old value

`send` puts a message in a queue for another thread, so the line after
it runs first. Bind to the view, and the screen changes when the answer
arrives. Do not read the view back in the handler that sent the command.

### A field drops or repeats letters while someone types

Its `value` comes from a channel. Each letter goes to another thread and
comes back, and one that comes back late replaces what was typed since.
Let the field keep its own text, and send the changes:

```tsx
<TextArea label="Notes" defaultValue={note} onChange={text => notes.send.write(text)} />
```

`defaultValue` is read once, when the field is made, so make the field
after its data has arrived. If the same field can show another record, put
it in an `Each` keyed by the record's id, as
[the tutorial](/guide/tutorial#_4-open-one-glaze) does.

### A link or a button does nothing

Something threw, and the app kept its last good screen. Read the console.
`listener` means that your handler failed. `build` means that the handler
worked, and the screen it opened could not be made.

## Data does not arrive

### `Channel '…' is not attached. Did you forget useChannel(...)?` {#not-attached}

A component asked for a channel that `worker.ts` did not register. Add
`.useChannel(Orders)` after `renderRoot(App)`.

### `Channel '…' was registered with neither a worker nor a source` {#neither-a-worker-nor-a-source}

The channel is registered, and nothing supplies its data. Either there is
no application worker, or the plugin did not find it: name the file
`AppWorker.ts` and put it beside `main.ts`. To feed the channel from the
render worker instead, pass `useChannel(Orders, { source })`.

### `… published 'orders'[0].at, which is not plain data` {#not-plain-data}

Only plain objects, arrays, strings, numbers, booleans and null cross
between threads. The message names the value that is something else, here
a `Date`. Send `date.toISOString()` or `date.getTime()`, and format it on
the screen. A `Map` or a `Set` crosses as an array.

### `Service '…' is not registered` {#service-not-registered}

Add `.useService(Cart)` in `worker.ts`. If the message goes on to say
that a different class of that name is registered, you saved the file
that defines the service while the app ran. Reload the page.

### Saved data is gone

Browsers keep storage for each address, port included, and only on a
secure page. So data saved under `npm run dev` is not there under
`npm run preview`, and a phone that opens `http://192.168.0.7:5173` has
no storage at all. Use `localhost` or `https`. A private window forgets
everything when it closes, and some refuse to store at all.

`persisted` says why it could not save in `saveError`, so
[show it](/structure/persistence#when-storing-fails).

## Something is drawn wrong

### The app stays light on a dark computer

A canvas takes nothing from the page or the system by itself. Choose the
theme at the root, from what the page reports:

```tsx
const { colorScheme } = ctx.inject(ShellService);
const theme = computed(() => (colorScheme.value === 'dark' ? darkTheme : lightTheme));
```

A colour written as a hex value stays the same in both. Use the theme's
names, such as `surface` and `textMuted`.
[Light and dark](/guide/appearance) has the rest.

### A box is the wrong size, or text is missing from a row

In a test, print `ui.explainText(node)`. It says which rule gave the box
its width and its height, and which neighbour took the space.
[Asking the engine why](/layout/explain) reads one with you.

### A web font is not used

A font from the page's CSS does not reach the worker.
[Declare it](/appearance/fonts) with `useFonts`.

### A picture stays empty

The worker fetches a picture as data, so a picture on another site needs
that site's permission: an `Access-Control-Allow-Origin` header. Without
it the fetch is refused, although the same address works in an `<img>`.
Serve the picture from your own site if you cannot change theirs.

## Errors that name your markup

### `A bare string child ('…') is only allowed inside <text> or <button>` {#bare-string}

Text needs an element: `<column><text text="Orders" /></column>`.

### `JSX fragments are not supported` {#fragments}

Use a `<column>` or a `<row>` in place of `<>…</>`.

### `Duplicate key '…'` {#duplicate-key}

Two children of one parent have the same key. Two lists side by side
share their parent's keys, which React does not do. Give each list its
own `<column>`, or [make the keys differ](/guide/lists-and-conditionals#keys-in-a-plain-map).

### `Property 'width' has an invalid length '100%'` {#invalid-length}

A length is a number of pixels or a value from `gesso-core`:
`width={percent(100)}`.

### `Component '…' cannot take 'modifiers'` {#cannot-take-modifiers}

A component has no box of its own to attach one to. The controls take
[`rootModifiers`](/components/#layout-is-yours) instead. For your own
component, put `modifiers` on an element inside it.

### `… was given both 'value' and 'defaultValue'` {#both-value-and-default}

Pass `value` when your app keeps the value, or `defaultValue` when the
control does.

## After you deploy

### Reloading a screen shows the host's "not found" page

The host looks for a file called `/orders/4999`. Set it to answer every
address with `index.html`. Hosts call this a rewrite, or a single-page
app fallback. If yours cannot, keep the url after a `#`:

```ts
createApp({ history: { mode: 'hash' } }).mount('#app');
```

### The app works at the root of a site and not in a folder

At `https://example.com/shop/`, the router sees `/shop/` and matches no
route. Keep the url after a `#`, as above, and build with the folder's
name so that the files are found: `vite build --base=/shop/`.

### It works on your computer, and you cannot see what fails elsewhere

A release has no overlay. Pass `onError` to `createApp` and
[send what it hears](/tooling/reporting-errors) to somewhere you look.

## Still stuck

Search the [issues](https://github.com/kevinpbaker/gesso/issues), and
open one if yours is not there. Say which version you use, what you did
and what you saw, and paste the whole message: most of them name the
component and the line.

## Next

[Errors and the overlay](/structure/errors-and-the-overlay): where each
kind of error is caught, and what it costs the running app.
