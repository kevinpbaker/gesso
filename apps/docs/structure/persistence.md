---
description: 'Keep state across a reload with persisted and a StorageAdapter: which store to pick, what a screen shows while the value is read back, and what happens when a store is denied or full.'
---

# Remembering state

An application that reopens where it was closed needs somewhere to keep
state, and a rule for what a screen shows while that state is read
back. `StorageAdapter` is the somewhere, and `persisted` is the rule: a
cell that starts at a default, reads the stored value at start-up, and
writes each change once the changes stop.

The example is the shipping desk's packing-slip settings. Change the
message or the switch, then reload this page: the settings come back.

<LiveExample id="persistence" height="280" />

<<< @/src/examples/PersistenceExample.tsx#slip

Neither piece is required. A channel is served from plain Observables
whether or not they are persisted, and an app that would rather read
and write a store itself implements the four methods below and writes
the rest.

## The adapter

```ts
interface StorageAdapter {
  read(key: string): Promise<StorageRead>;
  write(key: string, value: string): Promise<StorageOutcome>;
  remove(key: string): Promise<StorageOutcome>;
  keys(): Promise<readonly string[]>;
}
```

Records are text keyed by a string, because that is what every store
can keep. There are no bytes: `localStorage` cannot hold them, and an
app caching pictures wants a store with its own eviction policy.

Nothing rejects. Every method answers with an outcome:

| Outcome  | Means                                                                |
| -------- | -------------------------------------------------------------------- |
| `ok`     | the store answered; for a read, that includes "no such record"       |
| `denied` | this origin may not store anything, and will not this session        |
| `full`   | the quota is spent; worth trying again after something is given back |
| `failed` | anything else                                                        |

Three of those are ordinary results that an app routes around, so they
are values, not exceptions to catch.

## Which store

| Store              | Reachable from     | Use it for                                                       |
| ------------------ | ------------------ | ---------------------------------------------------------------- |
| `OpfsStorage`      | workers and window | the app's own state, written by the thread that owns it          |
| `IndexedDbStorage` | every thread       | the same, where OPFS is disabled; it lasts longer under eviction |
| `ShellStorage`     | any, via the shell | a small preference that something outside the app also reads     |
| `MemoryStorage`    | any                | specs, and a platform with no store at all                       |

**`OpfsStorage`** is the default for an app's own state. It works in a
worker, so the thread that owns the state writes it and nothing crosses
the barrier to be remembered. It keeps one file per key in a folder
(`directory`, default `'gesso'`).

```ts
import { OpfsStorage, persisted } from 'gesso-framework/worker';

const queue = persisted(new OpfsStorage({ directory: 'juniper' }), 'packing-queue', { initial: [] });
```

**`IndexedDbStorage`** (`database` and `store`, defaults `'gesso'` and
`'records'`) sits beside it. The example uses it because it runs in the
render worker on any browser this site supports.

**`ShellStorage`** is `localStorage`, reached through the shell. It
holds a few megabytes at most and writing to it blocks the main thread,
so keep it for a value such as the theme that the page's own script
reads before the app starts:

```ts
const theme = persisted(new ShellStorage(ctx.inject(ShellService)), 'theme', { initial: 'light' });
```

**`MemoryStorage`** is never installed for you. An app that would rather
run with unremembered settings than fail passes one when a store
answers `denied`.

## Reading back

Constructing a `persisted` starts the read; there is no `load()` to
remember. Reading from a store is a keyed request that can be slow, can
find nothing and can fail, like a request over the network, so `status`
is the same `ResourceStatus` that [`resource`](/recipes/loading-and-saving)
uses.

| `status`  | The value is                                     |
| --------- | ------------------------------------------------ |
| `loading` | the default, while the read is in flight         |
| `ready`   | the stored value                                 |
| `missing` | the default, because nothing was stored          |
| `failed`  | the default, because the store could not be read |

So a screen never sees null and never has a shape it has only for the
first few milliseconds. When the read lands, the value changes like any
other cell, and a screen that wants to say "Restoring your settings"
reads `status`, as the example does. `hydrated` is a promise that
settles when the first read has.

If the person changes the value before the read lands, **what they did
wins**: the stored answer is applied only if nothing has been `set`
since. Applying it would undo what they just did.

`revive` checks a record before it is used. Return `null` and the
record counts as missing, so a record written by an older build costs
one default instead of state holding `undefined` where a field belongs.
A record that does not parse is treated the same way. `serialize`
writes a smaller form that `revive` reads back.

## Writing

```ts
slip.set({ ...slip.current, careCard: false });
```

`set` changes the value now and writes it once the changes stop, after
`settle` milliseconds (default 250), so a value moved by a drag or by
typing costs one write, not sixty. `save()` writes at once, for the
moment the app knows it is about to lose the thread: a
`visibilitychange`, a route away from an editor, a sign-out, or an
unmount as in the example. `forget()` removes the record and goes back
to the default. `saving` counts the writes in flight, and `saveError`
holds the last failure as a sentence.

## When storing fails

- **`denied`.** Nothing is written this session and nothing is tried
  again, because the answer will not change. The app runs on its
  defaults, `status` is `failed`, and `saveError` says so once.
- **`full` or `failed`.** The write failed and the value in memory is
  kept: the change is real, only the remembering failed. The next change
  is tried again, because a quota can be given back.

## Store the value, not a reference to it

A queue restored as product ids alone comes back empty if the catalogue
behind those ids has not loaded yet. Remembering the rows themselves
costs a few kilobytes and opens the app on what it was doing. Use
`serialize` and `revive` only when the stored form must be smaller.

## Limits

- **Records are text.** Bytes need a store of their own, such as OPFS
  files written directly.
- **`ShellStorage` needs a shell.** In a headless runtime or a spec it
  answers `denied` at once.

## Next

[Editing together](/structure/collaboration): state that more than one
person changes at once.
