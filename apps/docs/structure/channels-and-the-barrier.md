---
description: 'What a channel sends across the barrier: one token, typed commands out, patches in, one structural differ, and the plain-data rule.'
---

# Channels and the barrier

A channel is the contract between an application's data and the
screen that shows it. Commands go out from the view and batches of
patches come back, with an answer for a command that asked for one. [State and
services](/guide/state-and-services) shows how to declare, register and
read one; this page is what happens on the wire, and what that means
for how you shape the data.

The example is Juniper's packing desk, with its data on the far side of
a channel. The panel on the right is the wire: every message, as it
crosses. Tick an order:

<LiveExample id="barrier" height="340" />

`↑` is a command leaving the view, and `↓` is a batch of patches
arriving at it.

## The token is the whole contract

A channel is a name, the value each view key holds before anything is
sent, and the shape of the commands:

<<< @/src/examples/BarrierExample.tsx#contract

There is no store base class, no action type, no reducer and no
selector. The framework subscribes to one Observable of plain data per
view key, diffs it and ships patches. Where the Observables come from
is the application's business:

<<< @/src/examples/BarrierExample.tsx#store

An api client, a repository and a view model is one arrangement, and a
single subject is another. The barrier treats both the same, and the
code above the source has no framework import, so bare vitest tests it
and it stays out of the render worker's bundle. The token module is the
only thing both threads import.

`channel<View, Commands>(name, initial)` makes the same token from
interfaces you already have. It is not deprecated.

## Where each half runs

| Thread             | Holds                                                                             |
| ------------------ | --------------------------------------------------------------------------------- |
| Shell (main)       | the canvas, input forwarding, and the platform APIs that exist only there         |
| Application worker | api, storage, domain models, view models: plain RxJS, the `ChannelSource` objects |
| Render worker      | components, layout, input, rasterization, and each channel's replica              |

The application layer is a worker because `FileSystemSyncAccessHandle`,
the fast OPFS path an SQLite-wasm build needs, exists only in a
dedicated worker. The patch stream does not pass through the shell: it
hands the render worker a port to the application worker, and from then
on the two talk directly, so a busy main thread does not hold up data
or frames. [Workers](/guide/workers) covers the split itself.

## One differ, and what it costs

Each view key is subscribed on the first sync, so a channel nobody
watches costs nothing. When a key emits, its newest value is compared
with what the other side holds, and the difference is posted as patches:

| Patch    | Says                                                      |
| -------- | --------------------------------------------------------- |
| `set`    | this path now holds this value                            |
| `delete` | this key or index is gone                                 |
| `splice` | this array changed length here, and here is what is in it |

Paths are relative to the key, so the replica applies a patch to the
value it holds without the previous one. Applying shares structure with
the old value wherever the patch did not reach, and mutates nothing.

The array differ trims a common prefix and suffix and recurses. It is
not a minimal edit script: append, prepend, remove one and edit in
place each give one small patch, and a re-sort replaces the middle.

**Granularity is the tuning knob.** Declare keys finely: `orders` and
`summary` apart, never one `state` object. A key holding a large array
is diffed whenever any part of it changes, and two values that change
for different reasons are two keys. In the panel, ticking the second
order posts `set orders[1].packed`, not the list.

Everything a command publishes crosses as one message when the command
returns, which is why `set summary` rides with the row. A change made
elsewhere, by a timer or a fetch, crosses at the end of its task with
every other key that changed in that task. A key that emits ten times
in one task is posted once, with its last value. On the view side,
patches are queued and applied in the frame's first phase, so a burst
between two frames costs one pass.

## Asking how a command ended {#request}

`send` tells the application and goes on. A save button, or a page that
has to be loaded, needs to know what happened, and `request` is the
same command with a promise:

<<< @/src/examples/RequestExample.tsx#save

The promise resolves when the handler has finished, with whatever it
returned, and rejects with the `message`, `name` and `stack` of what it
failed with. By then `view` already holds what the command published.
The handler is an ordinary function, `async` when it has to wait:

<<< @/src/examples/RequestExample.spec.ts#serve

Declare a return type for a command that answers with data:

<<< @/src/examples/RequestExample.tsx#contract

A load on the screen is then a
[`resource`](/recipes/loading-and-saving) that asks the channel, with
its statuses, its retry, and an old answer never kept over a new one:

<<< @/src/examples/RequestExample.tsx#load

- **Any command can be requested,** also one that declares `void`.
- **The failure is yours to show.** It does not go to `onError` as well.
  One that nothing catches does, as `uncaught`. A failure of a command
  that was only sent is reported as `channel`.
- **Return an outcome the person can act on,** such as
  `{ conflict: theirs }`, as data. Reject when the command did not work.
- **What comes back is plain data or bytes,** cloned once and not
  diffed. Data that a screen follows belongs in the view.

## The wire is a port and five messages

| Direction   | Message           | Carries                          |
| ----------- | ----------------- | -------------------------------- |
| view → data | `channel:sync`    | nothing: "send me everything"    |
| view → data | `channel:command` | a command name and its arguments |
| data → view | `channel:patch`   | a batch of patches               |
| data → view | `channel:answer`  | how one request ended            |
| data → view | `channel:error`   | a message and a stack            |

The replica asks for a sync rather than waiting to be pushed to, so
neither end depends on which started first, and a client that
reattaches gets every key again in full. A command's arguments are
structured-cloned onto the owning thread. A request carries an id, and
its answer comes back under it, after every patch the command published.

A `ChannelPort` is `postMessage` and `onmessage`, so anything
port-shaped can sit in the middle. The example's tap relays both
directions and writes down what passed:

<<< @/src/examples/BarrierExample.tsx#tap

The [action log](/tooling/the-action-log) stands on the same seam. Its
rewind sends a patch batch shaped like a resync, so nothing downstream
can tell a replay from a reattach.

## Only plain data crosses

A view key holds primitives, arrays and plain objects. A `Date`, a
`Map`, a `Set`, a class instance or a function compares by reference,
so a key holding one would look changed on every emission and redraw
its subtree forever. The first emission of each key is checked once,
and a key that cannot cross is reported as a channel error that names
the channel, the key and the path. Turn rich objects into flat data in
the view-model layer.

Two exceptions:

- **A command may carry bytes.** Commands are not diffed, so an
  `ArrayBuffer` or a typed array clones as itself: a dropped file
  crosses as `open({ name, bytes })`, with no base64 step.
- **A view key may hold a `SharedArrayBuffer`.** Posting one shares the
  memory instead of copying it, so reference equality is the right
  test. Carry the handle once and publish a small version number when
  the contents change. It needs a [cross-origin
  isolated](https://developer.mozilla.org/en-US/docs/Web/API/Window/crossOriginIsolated)
  page and cannot cross to another process.

## What must not cross

Every hop is a message, and view state that round-trips to another
thread lags behind the person. A hover highlight, a caret, a scroll
offset or the open tab stays on the render thread. The test is who
writes the value and how long it lives, not how important it is:

| The value                                                 | Where it belongs |
| --------------------------------------------------------- | ---------------- |
| Written by an event handler, dies with the component      | `internalState`  |
| Shared between screens, never leaves the thread           | a service        |
| Authoritative, outlives a screen, or is on another thread | a channel        |

## Describing a channel

A token's types are erased at run time, so an AI agent, a devtools
panel or a test cannot learn what a channel accepts from the token
alone. `describeChannel(token, schema)` attaches a JSON Schema of the
view and each command, and `channelSchema(token)` reads it back. [The
Vite plugin](/tooling/vite-plugin#channels-described) writes it from the
contract's types and JSDoc, so write the JSDoc for a reader that is an
agent. A token can also declare `queries`, which only agents ask; see
[Agents and MCP](/structure/agents-and-mcp#queries-reading-without-moving-the-screen).

## Limits

- **A request has no time limit and cannot be cancelled.** It rejects
  when its channel closes, but an application worker that is stuck never
  answers. Race it with a timer of your own if the screen must move on.
- **The differ's cost at `DataTable` scale has not been measured.** It
  runs on the thread that owns the data, not the one that draws.
- **This example serves its channel from the render worker,** over a
  real `MessageChannel`. Moving the data to an application worker
  changes the registration line and nothing else.

## Next

[Channels from another process](/structure/channels-from-another-process):
the same channel, served by a desktop main process or a local server.
