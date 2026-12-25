---
description: 'How an Image gets its picture: the image resolver that fetches, decodes and shares bitmaps, how to supply your own, and how SVG files are drawn.'
---

# Images and the resolver

A canvas has no `<img>` to give a URL to. An **image resolver** fetches
the file, decodes it into a bitmap, shares the bitmap between every
`Image` that names the same source, and closes it when nothing needs it
any more. This page explains the resolver and how to supply your own.
For the component's props, see [Image](/components/image).

<LiveExample id="mediaimages" height="320" />

<<< @/src/examples/MediaImagesExample.tsx#gallery

The large photo and the first thumbnail name one source, so the
resolver fetches and decodes it once for both. Choose another thumbnail:
the large photo shows a bitmap that is already decoded, so nothing is
fetched again. The spec beside the example counts three fetches and
three decodes for four `Image`s, before and after the change.

## What a source goes through

1. The resolver puts `fetch(src)` in the thread's fetch queue and gets
   a `Blob`. A response that is not `ok` rejects with its status.
2. `createImageBitmap(blob)` decodes it into an `ImageBitmap`.
3. The `imageSource` modifier writes the bitmap onto the node's `image`
   property.
4. The renderer draws it: Canvas2D with `drawImage`, WebGPU through its
   texture cache.

A source that ends in `.svg` or `.svgz`, or a `data:image/svg+xml` URL,
takes another path; see [SVG files](#svg-files).

## What the resolver guarantees

`DefaultImageResolver` from `gesso-core` is the resolver that the
runtime builds when you supply none:

| Guarantee                           | What it means for an app                                                   |
| ----------------------------------- | -------------------------------------------------------------------------- |
| One fetch and one decode per source | Several `Image`s on one URL share one bitmap, even if they ask at once     |
| A bitmap in use is never evicted    | Holders are counted first; only bitmaps nothing holds are in the LRU queue |
| A released bitmap stays cached      | A list scrolled back and forth does not fetch again, up to `capacity` (32) |
| Eviction closes the bitmap          | Decoded pixels are freed at once, not when garbage collection runs         |
| A failure is not cached             | The next request tries again                                               |
| At most 16 fetches open at once     | A screen of 2000 pictures cannot fill the page's request limit             |
| At most 4 to one host at once       | A stalled server keeps 2 of Chrome's 6 connections free for the page       |
| A fetch has 20 s to answer          | A server that stops answering frees its places in the queue                |
| A picture on screen goes first      | Pictures a reader can see are fetched before the ones below the fold       |
| A picture nobody wants is cancelled | A removed node's fetch leaves the queue, or its request is aborted         |

## Supplying a resolver

Give a resolver to the runtime where the root is declared. In a render
worker, that is the worker entry:

```ts
renderRoot(AppRoot).useMedia({ resolver: new DefaultImageResolver({ capacity: 128 }) });
```

On a single thread, the builder takes the same object:
`createSyncApp(AppRoot).useMedia({ resolver }).mountSync('#app')`. The
main thread cannot pass one to `createApp`, because a resolver is a
function and no function crosses a `postMessage`.

Supply it at start, not later. The tree is built when the runtime is
created, and each `Image` asks for its bitmap then.

`DefaultImageResolver` takes four options: `capacity`, `fetch` and
`decode` to replace those two steps, and `queue`. Replace `fetch` to add
headers or go through your own HTTP client. Your `fetch` gets an
`AbortSignal` as its second argument: give it to the request, so that a
timeout or a cancel closes the request. The example replaces both, so that it
paints its photos instead of downloading them:

<<< @/src/examples/MediaImagesExample.tsx#resolver

To write a resolver from scratch, implement `ImageResolver`:
`resolve(source)`, which returns a promise of a bitmap, `release(source)`
and `dispose()`. Two methods are optional: `peek(source)` gives a
bitmap that is already decoded, and `prioritize(source, visible)` hears
when a node that holds the source comes on screen or goes off it.

A spec gives the resolver to `renderTest` as `media: { resolver }`, as
the example's spec does.

A resolver that the runtime built is disposed with the runtime. A
resolver that you supply stays yours and is never disposed by the
runtime, because you may share it between runtimes.

## The fetch queue

A browser page can have only so many requests open. Past that limit,
Chrome fails every new request of the page with
`net::ERR_INSUFFICIENT_RESOURCES`, not only the picture requests. So the
default resolvers do not start a fetch for each source at once. They put
each fetch in a `FetchQueue`:

- At most 16 fetches are open at once, and at most 4 to one host. The
  others wait. Chrome opens at most 6 connections to a host over
  HTTP/1.1, and a request that gets no answer keeps its connection. So
  4 pictures that a stalled server does not answer leave 2 connections
  for the other requests of the page to that server.
- Pictures are fetched at low priority, so that when a connection is
  free, Chrome gives it to a request of the page first.
- A picture that a node on screen holds waits in front of the others.
  The `imageSource` modifier tells the resolver when its node comes on
  screen or goes off it, until the picture arrives.
- A fetch that runs for 20 s is aborted. It rejects with a
  `FetchTimeoutError`.
- When the last node that holds a source is removed before the picture
  arrives, the fetch leaves the queue, or its request is aborted.
- A `data:` or `blob:` source opens no request, so it does not wait in
  the queue.

Each thread has one shared queue (`sharedFetchQueue()`). The default
`DefaultImageResolver` and `DefaultSvgResolver` use it, so pictures and
SVG files together keep to the limit. To change the limit or the time,
give the resolvers a queue of your own:

```ts
const queue = new FetchQueue({ concurrency: 8, perHost: 6, timeoutMs: 10_000 });
renderRoot(AppRoot).useMedia({
  resolver: new DefaultImageResolver({ queue }),
  vectors: new DefaultSvgResolver({ queue })
});
```

`timeoutMs: 0` turns the time limit off.

### A server that does not answer

When a picture times out, or its request cannot reach the server, the
`Image` shows its placeholder, `onState` reports `failed`, and the
node's `srcFailed` says why and when it tries again:
`Fetching '/a.png' timed out after 20 s.; trying again in 5 s`. Then
the `Image` tries again. Each wait is two times the one before, to a
maximum of 60 s, for as long as the node is in the tree. When a try
loads the picture, `srcFailed` is cleared and `onState` reports
`loaded`.

A picture that the server answered with an error, such as a 404, and a
file that does not decode, are not tried again: the next try gets the
same answer. To stop the tries for a modifier of your own, give
`imageSource` the option `retry: false`.

## Where the decode happens

In the render worker, which is where `renderRoot` runs. The fetch and
the decode are off the main thread already, and the bitmap never
crosses a thread. On a single-thread runtime, `createImageBitmap`
decodes in parallel anyway, so only the fetch bookkeeping is on the
main thread. The resolver does not start a decode worker of its own.

## Holding a bitmap and letting it go

The bitmap is held by the `imageSource` modifier, whose life is the
node's. When the node is removed, the modifier releases its source in
the same step. A list that scrolls a thousand thumbnails past keeps
only the ones still on screen, plus the cache.

## SVG files

`createImageBitmap` cannot decode SVG in a worker, so an `Image` with
an SVG source does not use the image resolver. The file is fetched as
text, parsed in the worker by `parseSvg`, and drawn as vectors at
whatever size the node is laid out at. Each file is read once however
many nodes show it (`DefaultSvgResolver`). The code that reads and draws
SVG loads with the first such file, so an app without one never fetches
it.

```tsx
<Image src={new URL('./assets/kiln-logo.svg', import.meta.url).href} width={160} height={48} objectFit="contain" />
```

With no width or height, the node takes the file's own size. A
`currentColor` in the file is the theme's `text` colour.

What is drawn:

- Paths, basic shapes, groups, `<use>` and nested `<svg>`.
- Transforms, fills and strokes with their opacities, rules and dashes.
- Linear and radial gradients, clip paths and masks.
- One `<feDropShadow>` filter, and a `<style>` with simple selectors
  such as `.st0`.

Embedded images, other filters, patterns, markers and text on a path
are not drawn yet. A file that uses them draws the rest, and the console names
what it skipped, once per file. To draw a file without an `Image`, use
`<paint paint={svgPaint(parseSvg(text))} />`.

## Limits

- **No `srcset`.** Nothing picks a file for the device pixel ratio.
  Choose the file yourself.
- **Several URLs for one picture.** `src` may be a list, tried in
  order until one resolves. Only the URL that answered is held.
- **A bound `src` is followed.** A new value loads the new file and
  releases the old bitmap. A load that a newer value replaced before it
  arrived is dropped.
- **A failed load is a tinted box.** While a bitmap decodes, and after
  a failure, the box shows `placeholderColor`. `onState` reports the
  failure; [Image](/components/image#when-a-picture-will-not-load)
  shows how to draw something else.

## Next

[Icons](/media/icons) are drawn from paths in the worker instead of
fetched from a server.
