---
description: "Put a Gesso app in one part of a page that is not Gesso's, such as a grid or an editor inside an existing React, Vue or plain page, with embedSurface and gesso-react."
---

<script setup>
import EmbeddingHost from '../src/examples/EmbeddingHost.vue';
</script>

# Embedding in a page

Nobody rewrites an application to try a framework. The usual way in is
one panel, such as the grid that stutters at fifty thousand rows. That
panel becomes a Gesso app, mounted into one element with
`embedSurface`, and the page around it stays what it was.

Below, the search field and the line beside it are this page's own
HTML, written in Vue. The order list is a Gesso app in one `<div>`.
Type a name or an order number, then press Open:

<EmbeddingHost />

The field's text reaches the list as a channel's view, served from this
page's thread, and Open comes back to the page as a command. Here is
the list's side:

<<< @/src/examples/EmbeddingExample.tsx#list

| Piece            | From                    | Does                                                                   |
| ---------------- | ----------------------- | ---------------------------------------------------------------------- |
| `embedSurface`   | `gesso-framework/embed` | mounts an app into an element, with the defaults a shared page needs   |
| `hostChannels`   | `gesso-framework/embed` | serves channels from the page's own thread: its state, its callbacks   |
| `<GessoSurface>` | `gesso-react`           | `embedSurface` as a component, mounted and disposed with it            |
| `useHostChannel` | `gesso-react`           | a component's props as a channel's view, its callbacks as the commands |

## The app is an ordinary Gesso app

It has a contract, a render worker and whatever serves its channels.
The contract goes in a file of its own, because the page imports it and
should not bundle the app's components to do so:

```ts
// orders.contract.ts
import { defineChannel } from 'gesso-framework';

export const OrderSearch = defineChannel('order-search', {
  view: { query: '' },
  commands: {} as {
    /** Opens an order in the page around the list. @param id The order, such as `#4999`. */
    open(id: string): void;
  }
});
```

```tsx
// orders.render.worker.ts
renderRoot(OrderResults).useChannel(OrderSearch);
```

The worker registers the channel with no `worker` or `source`, so it
attaches to the application layer, and `embedSurface` makes the page
that layer.

## In React

```tsx
// Orders.tsx, in the React app
import { GessoSurface, useHostChannel } from 'gesso-react';
import { OrderSearch } from './orders.contract';

const ordersList = () => new Worker(new URL('./orders.render.worker.ts', import.meta.url), { type: 'module' });

export function Orders({ query }: { query: string }) {
  const navigate = useNavigate();
  const search = useHostChannel(OrderSearch, { query }, { open: (id: string) => navigate(`/orders/${id.slice(1)}`) });
  return <GessoSurface renderWorker={ordersList} channels={[search]} colorScheme={theme} style={{ height: 480 }} />;
}
```

When `query` changes, the list has the new value on the next frame.
When the list calls `open`, the latest render's callback runs, so a
closure over state is never stale.

`<GessoSurface>` mounts the app when it mounts and disposes it when it
unmounts: its workers stop, the canvas goes, and the channels are no
longer served. Its options are read once, at mount. A later render
changes only `colorScheme`, without a remount. To start again with
other options, change its `key`. A ref gives `focus()`.

## In Vue, or a plain page

`embedSurface` is the same thing without React. The demo above is this,
in a Vue component: create the surface in `onMounted` and dispose it in
`onUnmounted`.

```ts
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { BehaviorSubject } from 'rxjs';
import { embedSurface, serve, type EmbeddedSurface } from 'gesso-framework/embed';
import { OrderSearch } from './orders.contract';

const host = ref<HTMLElement>();
const query = ref('');
const opened = ref<string | null>(null);
const served = new BehaviorSubject('');
watch(query, text => served.next(text));
let surface: EmbeddedSurface | undefined;

onMounted(() => {
  surface = embedSurface(host.value!, {
    renderWorker: () => new Worker(new URL('./orders.render.worker.ts', import.meta.url), { type: 'module' }),
    channels: [serve(OrderSearch, { view: { query: served }, commands: { open: id => (opened.value = id) } })]
  });
});
onUnmounted(() => surface?.dispose());
```

A plain page calls the same function on an element and keeps the
handle for as long as the app should run.

## What the page keeps

An app that is the whole page owns the address bar, the title and the
keyboard. An embedded one does not, and `embedSurface` turns those
defaults round:

- **The address bar.** History is `memory` unless you pass one, so an
  embedded router keeps its routes to itself. An app that owns
  everything under one hash can pass `{ mode: 'hash', base }`; an app
  in a host product's frame passes the host's history, as
  [Routing](/structure/routing#the-url-and-back-and-forward) shows.
- **The title and the leave warning.** `ShellService.setTitle` and
  `warnOnLeave` go to `onTitle` and `onLeaveWarning`, and nowhere when
  you give neither.
- **The keyboard.** Keys pressed elsewhere on the page are not the
  app's. Tab past the app's last stop moves to the page's next control,
  and Shift+Tab before its first to the one before. Tabbing in lands on
  the first or last stop, and a dialog inside the app still keeps Tab
  inside it. This is `tabExit`, which `createApp` takes too.

## Channels from the page

`channels` are served on the page's own thread by `hostChannels`, and
the render worker attaches to them by name. Give `appLogicWorker` as
well and the page serves the channels it names while the worker serves
the rest: the rows can live in a worker while the query comes from the
page. An AI agent's tools then describe the worker's channels, which
are the app's data.

Serving costs the page's thread a structural diff for each value that
changes, and only [plain
data](/structure/channels-and-the-barrier#only-plain-data-crosses)
crosses. Keep the rows in a worker, and give the page's channels the
query, the selection and the theme of the moment.

## Size and appearance

The app fills its host's content box and follows its size, so the host
needs a height of its own. A canvas has no content to be tall with, so
a host sized only by its content is zero tall, and `embedSurface` warns
when it is. A CSS height, or a place in a flex or grid layout, is
enough.

`colorScheme` is `light`, `dark` or `auto`, and `setColorScheme` on the
handle changes it without a remount, as the demo does when you switch
this site's theme. The app's own theme is the render worker's: read
`ShellService.colorScheme` at the root and pick one, as [Light and
dark](/guide/appearance) shows.

## Limits

- **The render worker is written by hand.** `gesso-vite-plugin` writes
  it only into a `createApp` call, so `renderWorker` is required.
  `new Worker(new URL('./x.ts', import.meta.url), { type: 'module' })`
  works in Vite and webpack 5.
- **Keep `@vitejs/plugin-react` off the worker.** It adds React Refresh
  to every `.tsx` it transforms, and Refresh reads `window`, which a
  worker does not have. Use `react({ exclude: /\.worker\.tsx?$/ })`,
  and a `/** @jsxImportSource gesso-framework */` pragma at the top of
  the worker gives it Gesso's JSX.
- **`OffscreenCanvas` is required**, as for any worker app.
- **Serving channels brings RxJS onto the page's thread.** Without
  `channels`, the page's bundle has none of it from here.
- **Under React's `StrictMode`** in development, the surface mounts
  twice, so a first pair of workers starts and stops at once.
- **Tab order is document order.** A page that orders its controls with
  positive `tabindex` is not followed when Tab leaves the app.

## Next

[Shell services](/structure/shell-services): what a component in the
render worker asks of the thread that has the window.
