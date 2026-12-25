---
'gesso-framework': minor
'gesso-devtools': patch
---

A component can learn whether a command worked. `ctx.channel(Notes).request.save(note)` sends the command that `send.save(note)` sends and returns a promise: it resolves with what the handler returned once the handler has finished, and rejects with the message, name and stack of what it failed with. A save button no longer needs a status key of its own, and a load can return its data: `resource(id, key => shop.request.product(key))`.

```ts
commands: {} as { save(note: Note): Promise<void>; load(id: string): Promise<Note | null> }

try {
  await notes.request.save(draft);
} catch (error) {
  problem.value = (error as Error).message;
}
```

The view already holds what the command published when the promise settles. Any command can be requested, also one that declares `void`. A request is rejected when its provider stops, when a remote bridge or host is disposed, or when nothing serves the channel. It has no time limit.

Also:

- An `async` command that rejects after it was only sent now reaches `onError` as a `channel` error. It was an unhandled rejection in the application worker, which nothing outside that worker heard. An AI agent that sent one is told it failed.
- `send` is typed as returning nothing for every command. One declared to return a promise used to say so on `send` too, where awaiting it waited for nothing: use `request`.
- `ChannelHostMessage` has a new member, `channel:answer`. Code that sits on a channel's port and reads its messages needs a case for it.
