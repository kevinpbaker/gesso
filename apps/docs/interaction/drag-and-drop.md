---
description: 'Make a drag mean something: carry a typed payload to a drop zone, reorder a list as a row crosses it, scroll a list at its edge, take files dragged in from the desktop, and let things be dragged out into other applications.'
---

# Drag and drop

`draggable` moves a node and nothing else. To make a drag land somewhere, add three modifiers: `dragSource` says what is carried, `dropTarget` marks where it can go, and `reorderable` turns the rows of a list into both. They share one drag session per app, so a zone never does its own hit testing.

The shipping desk's packing queue below reorders as you drag. Focus a row and press Alt with an arrow key to move it from the keyboard.

<LiveExample id="packingqueue" height="290" />

<<< @/src/examples/PackingQueueExample.tsx#queue

## A list that reorders

`reorderable` goes on each row, with the list's name, the row's index and an `onMove(from, to)` that changes your data:

| Option         | What it does                                                       |
| -------------- | ------------------------------------------------------------------ |
| `list`         | Names the list, so a row cannot be dropped into a different list   |
| `index`        | Where the row sits now                                             |
| `onMove`       | Moves the row in your data                                         |
| `axis`         | `'y'` (default), `'x'` or `'both'`                                 |
| `start`        | `'press'` (default) or `'longPress'`, for a list that also scrolls |
| `dragging`     | Properties written on the row while it is carried                  |
| `onDragChange` | Hears the row picked up and put down                               |

The order commits **as the carried row crosses each row**, not when you let go. The screen always shows the real order, there is no second "preview" order to keep in step, and a drag given up half way leaves a coherent list. Take the index from `Each`'s second argument, as the example does, so a row that moves is built again with its new index.

The carried row is placed from its own layout box and the point where you took hold of it, so it stays under the pointer after each reorder, whatever the row heights. A crossing waits for the layout it caused, so two moves in one frame cannot decide against stale boxes. Put [`animateLayout`](/appearance/motion) on rows to slide them into their new places.

`reorderable` has no keyboard path of its own. Give each row a key handler, as the example does with Alt and the arrow keys, so a person without a pointer can reorder too.

## What is carried

A payload is a type and some data:

```ts
interface UiDragPayload {
  readonly type: string;
  readonly data: unknown;
}
```

`type` is your app's own word, such as `'packing/order'`. A drop zone says which types it takes. A string type, not a class, lets a file from the desktop arrive the same way: it crosses the worker boundary as a message, and a message cannot carry a prototype.

## A source and a zone

```tsx
<row
  modifiers={[
    draggable({ keepOffset: false, dragging: { opacity: 0.7 } }),
    dragSource({ payload: { type: 'packing/order', data: order.id } })
  ]}>
  ...
</row>

<column
  modifiers={[
    dropTarget({
      accepts: 'packing/order',
      onDrop: payload => markPacked(String(payload.data)),
      over: { borderColor: 'controlAccent', backgroundColor: 'controlBackgroundHovered' }
    })
  ]}>
  ...
</column>
```

They are two modifiers because they are two jobs. `draggable` moves a node and knows nothing about what it is. `dragSource` knows what is carried and moves nothing, so a colour swatch can stay where it is while its colour is carried off.

`dropTarget` takes these options:

| Option                         | What it does                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------- |
| `accepts`                      | A type, a list of types, or a function of the payload                         |
| `onDrop(payload, at)`          | Takes the drop. Return `'move'`, `'copy'` or `'link'`; nothing means `'move'` |
| `over`                         | Properties the zone shows while a payload it accepts is over it               |
| `onEnter`, `onOver`, `onLeave` | Hear the payload arrive, move and go                                          |
| `autoScroll`                   | Scrolls the zone when a drag is held near its edge (below)                    |

`over` belongs to the modifier because only the drag session knows that "something this zone would take is over it". The zone's box is where it is seen, so a row scrolled half out of view is half a target.

### Which zone wins

The deepest zone that holds the point and accepts the payload wins. A tie goes to the zone registered first. Depth, not paint order, decides, because a row inside a list is the more exact answer than the list. A zone that does not accept the payload is passed over, so it never blocks the zone behind it.

## The drop reports back

`dragSource` takes an `onEnd(result, velocity)`. `result` is `{ node, effect }`: the zone that took the drop and what it did. It is `null` when the drag was let go over nothing that would take it, which is the case where the source puts its node back. `velocity` is in pixels per second, the unit a spring's `velocity` takes:

```ts
dragSource({
  payload: () => ({ type: 'packing/order', data: order.id }),
  onEnd: (result, velocity) => {
    if (result === null) {
      slideBack(order.id, velocity);
    }
  }
});
```

## Scrolling at the edge

```ts
dropTarget({ accepts: 'packing/order', onDrop: markPacked, autoScroll: { edge: 40, speed: 700 } });
```

On a scroll container, a drag held within `edge` pixels of an edge (default 48) scrolls it, up to `speed` pixels per second (default 900). It runs on a timer, because a person holds the row still at the edge and waits, and a still pointer sends no events. It follows the pointer inside the zone, not the zone winning the drop, so a list whose rows are zones of their own still scrolls.

## Files from the desktop

Both browser shells, `createApp` and `createSyncApp`, turn a file dragged onto the canvas into an ordinary drag with the type `gesso/files`. A zone for files is a zone like any other:

```ts
dropTarget({
  accepts: 'gesso/files',
  onDrop: payload => {
    for (const file of payload.data as readonly UiDroppedFile[]) {
      importPhoto(file);
    }
    return 'copy';
  }
});
```

Each `UiDroppedFile` has `name`, `mediaType`, `size`, `lastModified` and an optional `bytes` (`ArrayBuffer`). While the drag is in flight the browser shows only each file's type, so `name` is empty and `bytes` is absent until the drop. The worker shell transfers the buffers instead of copying them.

## Out of the application

`dragOut` lets a person drag something out of your application: a line of text into a mail, a link into another tab, a picture into a document, a file into a folder. Drag one of these into another window.

<LiveExample id="dragout" height="290" />

<<< @/src/examples/DragOutExample.tsx#out

It is the platform's own drag, because nothing else can leave the window. So the pointer carries a picture of the element while the element stays where it is, and `dragSource`, whose drag ends at the window's edge, is a modifier of its own.

| Option       | What it does                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `data`       | What is carried, or a function that answers it, now or later                                         |
| `payload`    | What your own drop zones are offered while the drag is over them. Without it none of them takes it   |
| `dragging`   | Properties written on the element while the drag runs                                                |
| `onStart`    | Hears the drag start                                                                                 |
| `onEnd(end)` | Hears it end. `end.effect` is what was done with it, and `end.inside` the zone of yours that took it |

`data` has any of `text`, `html`, `url` and `files`, and the application it is dropped on takes the one it likes best. A file has a `name`, and either its `bytes` (a `Blob` or a buffer) or, in a desktop window, the `path` of one that is on disk already.

A function is asked as the pointer comes to rest on the element, not as the drag starts, because a browser takes the data in the event that starts the drag and at no other time. Until it has answered there is nothing to drag. So answer quickly, and keep what was slow to make.

A mouse or a pen drags out, and a finger does not: a finger on the canvas pans. There is no keyboard way to drag either, so give the same thing a **Copy** or a **Save** button. [Shell services](/structure/shell-services) has both.

### What each system lets out

Text, HTML and a link leave every browser and every window. A file is up to the system:

| Where                      | A picture                    | Another file      | Several files |
| -------------------------- | ---------------------------- | ----------------- | ------------- |
| Desktop, macOS and Windows | Yes                          | Yes               | Yes           |
| Desktop, Linux             | Yes                          | Yes               | The first     |
| Chrome and Edge            | Yes                          | macOS and Windows | The first     |
| Safari and Firefox         | As the browser drags its own | No                | No            |

So offer text beside a file where the text is any use: a spreadsheet takes the lines of a CSV as well as the file, and every browser can carry them.

- **In a desktop window** the files are put on disk as the pointer comes to rest, in the system's folder for temporary files, and taken away later. A file you give by its `path` is dragged from where it is. macOS and Windows run the drag from the main process, which needs `ffi` passed to `electrobunNative`, as the template does; only the files go then, and not the text beside them. `NativeService.capabilities.dragFiles` says whether a window can.
- **On Linux** WebKitGTK reads the addresses of two files as one that leads nowhere, so the first goes alone.
- **In a browser** a page may not put a file in a drag. Chromium fetches one from the page once it is dropped, except on Linux. `DataTransferItemList.add(file)`, which looks like the way, reaches the same page only: what lands elsewhere is the file's name.
- **macOS does not say** what became of files from a desktop window, so `end.effect` is null there.

## Next

[Canvas editing](/interaction/canvas-editing) moves, resizes and rotates shapes on a board. To dismiss a sheet or a toast with a swipe, see [touch and gestures](/interaction/touch-and-gestures#swipe-to-dismiss).
