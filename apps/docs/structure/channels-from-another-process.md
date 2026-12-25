---
description: "Serve channels from outside the page, such as a server on the person's machine or a desktop main process, over anything that carries a string, with gesso-framework/remote."
---

# Channels from another process

Usually a channel's data lives in an application worker in the same
page. Some applications keep it where a page cannot reach: a desktop
application's main process, or a local server that runs `git`, reads
files or holds a database. No port crosses a process boundary, so
`gesso-framework/remote` turns each channel port into a numbered stream
of text frames, and anything that carries a string moves them.

The example's low-stock list is served by Juniper's studio server. The
two halves are joined by a link that carries only strings, as a
WebSocket does; here both halves run in the example's worker, so the
page needs no server. Press Add 12:

<LiveExample id="remotestock" height="340" />

<<< @/src/examples/RemoteStockExample.tsx#link

## The two halves

| Half                  | Runs in                        | Does                                                                              |
| --------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| `createRemoteBridge`  | the page's main thread         | accepts the render worker's port handshakes and sends each port as a frame stream |
| `serveRemoteChannels` | the process that owns the data | turns frames back into the handshakes `serveChannels` answers, and replies too    |

Neither half knows the transport. Each takes a `send` function and has
a `receive` method, and whatever moves a string between the processes
goes between them. [Desktop windows](/structure/desktop-windows) use
Electrobun's RPC; a web app served by a local process can use a
WebSocket. The render worker attaches a channel by name, as it would to
an application worker's, and cannot tell the difference.

## Over a WebSocket

The page hands the bridge to the shell as its application layer.
Frames sent before the socket opens wait in a queue:

```ts
import { createApp } from 'gesso-framework';
import { createRemoteBridge } from 'gesso-framework/remote';

const socket = new WebSocket('ws://127.0.0.1:4317/channels');
const early: string[] = [];

const bridge = createRemoteBridge({
  send: frame => {
    const text = JSON.stringify(frame);
    if (socket.readyState === WebSocket.OPEN) socket.send(text);
    else early.push(text);
  }
});
socket.onopen = () => early.splice(0).forEach(text => socket.send(text));
socket.onmessage = event => bridge.receive(JSON.parse(event.data));

createApp({ appLogicWorker: bridge.endpoint }).mount('#app');
```

The process that owns the data serves one host per connection. In Bun:

```ts
import { serve } from 'gesso-framework';
import { serveRemoteChannels, type RemoteChannelHost } from 'gesso-framework/remote';

const channels = [serve(StudioStock, { view: { low: levels }, commands: { restock } })];

Bun.serve<{ host: RemoteChannelHost | null }>({
  hostname: '127.0.0.1',
  port: 4317,
  fetch(request, server) {
    // A WebSocket carries no CORS: check the origin, or any page the
    // person has open could connect to a server on their machine.
    if (request.headers.get('origin') !== 'http://localhost:5173') return new Response(null, { status: 403 });
    return server.upgrade(request, { data: { host: null } }) ? undefined : new Response(null, { status: 400 });
  },
  websocket: {
    open: socket =>
      (socket.data.host = serveRemoteChannels(channels, { send: frame => socket.send(JSON.stringify(frame)) })),
    message: (socket, message) => socket.data.host?.receive(JSON.parse(String(message))),
    close: socket => socket.data.host?.dispose()
  }
});
```

Check the origin as the code does. A local server that accepts any
origin lets every page the person has open drive it.

Each page gets its own host, and each host keeps its own record of what
its page has seen, so two tabs on the same data agree with nothing here
arranging it. The same `channels` can go to
[`agentSurface` and `mcpHandler`](/structure/agents-and-mcp#the-server)
in the same process, so an AI agent and the page drive one state.

## What crosses

A frame is a small JSON object: `open` names a channel, `data` carries
one channel message serialized into its `body`, and `close` ends the
stream. A fourth kind, `control`, is the desktop adapter's own traffic
and belongs to no channel ([The platform in a desktop
window](/structure/desktop-platform)). A message larger than `DEFAULT_CHUNK_BYTES` (one megabyte) is
split across frames, so no transport carries one enormous message.

Serialization follows the channel's own rules. Only [plain
data](/structure/channels-and-the-barrier#only-plain-data-crosses)
crosses, and `undefined` inside a value does not survive. Bytes in a
command are written as base64 and revived as the same kind of array on
the far side. A `SharedArrayBuffer` cannot cross to another process,
and the bridge throws an error that says so.

## Limits

- **A replica syncs once, when it attaches.** If the connection drops,
  the page needs a new bridge and a new shell; reloading the page is
  the simplest way. Call the old bridge's `dispose()` when the socket
  closes: every [request](/structure/channels-and-the-barrier#request)
  still waiting is then rejected, so a save does not wait for good.
- **The bridge carries channels, not the screen.** The agent tools that
  read and press the interface (`ui_snapshot`, `ui_press`) need the
  render worker, which is in the page.
- **`gesso-electrobun` re-exports both halves** as
  `createElectrobunBridge` and `serveChannelsToWindow`, the names its
  template uses.

## Next

[Embedding in a page](/structure/embedding): a Gesso app in one part of
a page that is not Gesso's, with channels served by the page itself.
