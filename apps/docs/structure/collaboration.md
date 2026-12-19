---
description: 'Let several people edit one document at once with gesso-sync: a Yjs room in the application worker, served to the view as plain data, with presence, reconnect, an offline copy and undo of your own edits.'
---

# Editing together

When several people edit one list, board or sheet at once, each edit has to apply where it was made, reach everyone else, and merge with what they did meanwhile, including while they were offline. `gesso-sync` does this with a [Yjs](https://yjs.dev) document in the application worker. The view reads plain data from a [channel](/structure/channels-and-the-barrier) and sends commands, and cannot tell that the data is shared.

```bash
npm install gesso-sync yjs y-protocols lib0
```

<LiveExample id="collaboration" height="300" />

Two people's copies of Juniper's packing app share one sync server. Tick an order on one screen and it ticks on the other. Turn one **Online** switch off, tick orders on both screens, and turn it on again: both edits are merged.

<<< @/src/examples/CollaborationExample.tsx#room

## A room

A room is one shared document and what keeps it shared: the connection, the offline copy, and who else is there. In an application it lives in the application worker:

```ts
// packing.app.worker.ts
import * as Y from 'yjs';
import { createRoom, websocketTransport } from 'gesso-sync';
import { IndexedDbStorage } from 'gesso-framework/worker';

const room = createRoom(new Y.Doc(), {
  transport: websocketTransport({ url: 'wss://sync.example.com', room: 'packing-list' }),
  storage: { adapter: new IndexedDbStorage(), key: 'packing-list' },
  presence: { name: 'Luca Bianchi' }
});
```

Without `transport` the document is local only, and without `storage` nothing outlives the worker.

## Crossing the barrier with `snapshot`

A Yjs type is a class instance with history inside it, so it cannot cross the barrier. `snapshot(type, project)` is a cell that holds `project(type)` (by default `toJSON()`) and computes it again once per transaction that touched the type. The channel diffs it as it does any view key, so ticking one order crosses as one changed field.

- **Snapshot each part that changes on its own**, not the whole document, which would be diffed in full on every edit anyone makes.
- **Every value is checked**, because other people's edits can make a plain value stop being plain (a `Uint8Array` in a map). The snapshot then ends with an error naming the path. `{ check: false }` turns this off for a large type you know is safe.

The room's own cells (`status`, `connection`, `unsent`, `peers`, `error`) are already plain data, so serve them as they are.

## Edits apply at once

`room.transact(label, edit)` runs `edit` as one Yjs transaction. The document changes at once, the snapshot follows, and the update goes to the server when a connection is open. Nothing is rolled back, because a shared document merges edits instead of refusing them: two people who tick the same order agree on one answer. That is why a room does not use [`mutate`](/recipes/loading-and-saving#an-optimistic-like), which is for a write that a server can refuse.

`unsent` counts local changes that have not been written to an open connection. The example's "1 change waiting for the network" line reads it. The y-websocket protocol has no acknowledgement, so `unsent` counts what was not sent, not what the server stored.

## Where a room stands

`status` uses the [statuses every request uses](/recipes/loading-and-saving#one-vocabulary-for-a-request), so a skeleton and a retry screen work as they do anywhere:

| `status`  | Means                                                        |
| --------- | ------------------------------------------------------------ |
| `loading` | there is nothing to show yet                                 |
| `ready`   | there is a document, from the offline copy or the first sync |
| `failed`  | there is no offline copy and the server could not be reached |

A room with an offline copy is `ready` before the network answers. A `failed` room becomes `ready` when a later connection syncs.

| `connection` | Means                                                       |
| ------------ | ----------------------------------------------------------- |
| `offline`    | no connection; one is waiting to be tried, or never will be |
| `connecting` | a connection is being opened                                |
| `syncing`    | open, and the two sides are swapping what the other lacks   |
| `online`     | open, and this side holds everything the server held        |

`error` is the last thing that went wrong, as a sentence, and goes back to null when a connection syncs.

## Reconnecting

A connection that closes is tried again. The wait doubles each time from 500 ms to 30 seconds, and each wait is a random point between half and all of that, so a server that drops everyone is not met by everyone at once. On each connection the two sides swap state vectors, so only what each lacks travels.

`disconnect()` closes the connection on purpose and stays offline until `reconnect()`, which is what the example's switch calls. Edits still apply and are kept, and they merge on reconnect.

When the server refuses a connection, for an expired token or a document this person may not open, the room stops: `connection` is `offline`, `error` says why, and nothing is retried. Call `reconnect()` once the cause is fixed.

`websocketTransport` speaks the y-websocket protocol, which y-websocket's own server, y-sweet and y-partykit all answer. `params` is called again on each connection, so the token sent is the latest:

```ts
websocketTransport({
  url: 'wss://sync.example.com',
  room: 'packing-list',
  params: async () => ({ token: await auth.freshToken() })
});
```

A query string can end up in an access log, so send a short-lived token, never a long-lived secret. A transport is any object with `connect(handlers)` (see `SyncTransport`), so a room can also run over a desktop RPC.

## Who else is here

`presence` is what this person shows the others, and `room.peers` is what the others show, as plain data ordered by id. The example's "Also here" line reads it.

```ts
room.setPresence({ focus: '#4998' });
// on the other screens: peers = [{ id: 1234, presence: { name: 'Luca Bianchi', focus: '#4998' } }]
```

`setPresence` merges into what was set before and sends at most once per `presenceInterval` (50 ms by default). Disconnecting says goodbye, so the others see the person leave at once. A peer's presence came from someone else's code, so check its shape before you draw it. Keep the caret and the hover on the render thread ([what must not cross](/structure/channels-and-the-barrier#what-must-not-cross)).

## The offline copy

`storage` keeps the document in any [`StorageAdapter`](/structure/persistence), written once edits stop for `settle` (250 ms by default) and read back when the room is made. `save()` writes it now. An edit made before the copy is read merges with it, and nothing is written until it has been read. When storage is denied or full, the document works in memory and `error` says so.

## Undo

Undo in a shared document cannot put the old value back, because that would also wipe out what someone else typed since. `bindUndo` puts each local transaction on an [`UndoStack`](/structure/undo) as an entry that removes this person's change and leaves everyone else's:

```ts
import { UndoStack } from 'gesso-framework/worker';
import { bindUndo } from 'gesso-sync';

const undo = new UndoStack();
bindUndo(room, undo);

room.transact('Rename list', () => meta.set('name', name));
undo.undo(); // the rename, and nothing anyone else did
```

The label passed to `transact` is the entry's label, so `undoLabel`, `canUndo` and Mod+Z work as for any entry. The same label again within 500 ms (`captureTimeout`) extends the entry before it, so a run of typing undoes as one. Other people's edits never appear on this person's stack. An AI agent works through the same commands ([Agents and MCP](/structure/agents-and-mcp)), so its edit merges, reaches everyone live, and lands on the stack of the person whose app it was made in.

## Testing without a server

`createMemoryRelay()` is a sync server in memory. The example runs on one, and so can a spec:

```ts
const relay = createMemoryRelay();
const luca = createRoom(new Y.Doc(), { transport: relay.transport('packing-list') });
const marisol = createRoom(new Y.Doc(), { transport: relay.transport('packing-list') });

relay.dropAll(); // a network drop
relay.setReachable(false); // a server that is down
relay.deny('token expired'); // a refusal
```

## Limits

- **No server is included.** Run y-websocket's server, y-sweet or y-partykit, or a host that serves one.
- **A server cannot refuse one edit**, only the connection, so a rule such as "only the owner may delete an order" needs a server of your own.
- **The text editor is not bound to `Y.Text`.** Shared rich text with each person's caret is not built yet. Plain strings in a `Y.Map` work.
- **Undo can skip.** When someone else has already deleted everything an entry would undo, `Y.UndoManager` moves to the entry before it, so one press undoes two of your edits.
- **Tested in Node, not yet against a real server in a browser.** The specs run rooms over the in-memory relay.

## Next

[Errors and the overlay](/structure/errors-and-the-overlay): what happens when something in the application throws, and where the report goes.
