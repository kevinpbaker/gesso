---
description: Record every command and patch that crosses a channel, read which click caused them, and put the view back to what it showed at any step.
---

# The action log

A channel is the barrier between a screen and the state behind it:
commands go one way, patches come back. Everything the app does with
its data crosses it, so the action log records it there, on one
timeline for every channel it taps. Use it to answer "what did the
screen do, and why, when that happened".

This page uses a stock channel for one product:

<<< @/src/examples/ActionLogExample.ts#channel

## Reading the timeline

Each line is a time since the first entry, a glyph, and what crossed:

```text
   0ms  ↑ docs-stock.sell()           #1
   2ms  ↓ docs-stock onHand, status   #1
  16ms  ▣ frame 42                    #1
 1.4s   ↑ docs-stock.restock(12)      #2
```

| Glyph | Entry                                                           |
| ----- | --------------------------------------------------------------- |
| `↑`   | A command the screen sent, with its payload                     |
| `↓`   | A patch batch from the data side, with the view keys it changed |
| `▣`   | The frame that drew what came before it                         |
| `!`   | An error the channel reported                                   |

The `▣` lines and the `#1` at the end come from the worker
configuration's tap, described below. `#1` is the cause: the input that
started the chain.
Every entry one click produced carries the same number, and hovering
it names the input, such as `pointerDown (120, 48)`. That is how you
see one press produce three patch batches where you expected one: the
screen shows only the last, correct value.

## Wire it up

The log stands on the wire, between a replica and the port it talks
over. In the single-thread configuration, wrap the data worker's handle
with `tap`, and every channel opened on it is recorded:

```ts
const actions = createActionLog();
const panel = mountActionLogPanel(host, actions);

const data = actions.tap(
  workerHandle(() => new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' })),
  [Stock, Orders]
);
const app = createSyncApp(AppRoot).useChannel(Stock, { worker: data }).useChannel(Orders, { worker: data });
```

The tokens give the log each channel's starting view, since the first
patch is a change from it. A channel served on the same thread is
tapped with `actions.tapPort(port, Stock)`.

In the worker configuration the replicas live in the render worker, so
the log goes there too. `tapRenderWorker` wraps the worker's messages
after `renderRoot` and hands you the tapped application worker:

```ts
const app = renderRoot(AppRoot);
const actions = createActionLog();
const data = tapRenderWorker(actions).applicationWorker([Stock, Orders]);
app.useChannel(Stock, { worker: data }).useChannel(Orders, { worker: data });
```

It also records which input caused each chain and closes each chain on
the frame that drew it. Its entries go to the page as devtools events,
so you read them in [the devtools panel](/tooling/the-devtools-panel)'s
**Actions** tab. Guard either setup with `import.meta.env.DEV`: a log
in a production build holds patches nobody reads.

## Going back to a step

Click a step in `mountActionLogPanel`, or call `actions.jumpTo(seq)`,
and the view shows what it showed then. **This changes the view, not
the data.** The data worker never learns that you went back:

<<< @/src/examples/ActionLogExample.spec.ts#travel

Three sales take the count from 6 to 3. Jumping to the first sale puts
the view at 5 while the data worker still holds 3. A sale sent while
pinned still runs, so the data worker goes to 2, and its patch is
recorded and held. `jumpTo(null)`, the panel's **Live** button, catches
the view up.

The jump is sent to each replica as one full set per key, the message a
reconnecting client gets. Nothing downstream can tell a replay from a
reconnect, so the replica's own batching still applies.

The log keeps the last 200 entries; pass `createActionLog({ limit })`
to change that. An entry that falls off is folded into a base state
first, so an old step still rebuilds exactly.

## Limits

- **It is not undo.** It shows what the screen showed. The state behind
  the barrier carried on, and nothing on this side can rewind it.
- **The cause of a patch is inferred.** A command's cause is known,
  because it is sent inside the input's handler. The patch batch that
  follows on that channel is given the same cause until a frame draws
  it or another command replaces it.
- **The devtools panel's Actions tab reads only.** To go back to a step,
  use `mountActionLogPanel` in the page, which needs the log on the
  same thread.

## Next

[The devtools panel](/tooling/the-devtools-panel): the tree, the
streams, the console, the frames and the actions, in one place.
