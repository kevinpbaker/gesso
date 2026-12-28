---
description: 'Build a product page that shows a skeleton while it loads, a retry when it fails, a line when the product is gone, and a save that shows on the press, with resource and mutate.'
---

# Loading, failing, and saving

A screen that loads one record can be in five states, and most applications write them out by hand on every screen. `resource` covers the request (a status, a value, an error and a retry), and `mutate` covers the save (the change shows on the press and is put back if the server refuses). This recipe builds Juniper Ceramics' product page with both.

<LiveExample id="recipeloading" height="240" />

Choose a product to load it. The Moss planter's first request fails, so you can see the failure and the retry. The retired bowl is no longer sold, so the shop answers that there is no such product. Put a product in the shop window to save a change.

## The data class

The page's data is one class. It imports only `gesso-framework/worker`, the entry an application worker imports, so in a real app it runs on the [application worker](/structure/channels-and-the-barrier) and a test can run it in node:

<<< @/src/examples/RecipeLoadingStore.ts#request

The key, `selected`, says what to fetch, and writing it is what asks. Every value the key takes is a request, and an answer is kept only if its request is still the current one. If you open the mug, then the bowl before the mug answers, the page ends on the bowl.

A `null` key means nothing is asked for: the status is `idle`, with no value and no fetch. `settled` is the request in the air as a promise, so `open` reads like an ordinary async method.

## The five statuses {#one-vocabulary-for-a-request}

A request is always in one of five statuses, named once so that screens do not invent their own:

| Status    | Means                                                                    |
| --------- | ------------------------------------------------------------------------ |
| `idle`    | nothing is asked for                                                     |
| `loading` | a request is out and there is nothing to show                            |
| `ready`   | there is a value, whether or not a refresh is still out                  |
| `missing` | the fetch resolved `null`: there is no such thing                        |
| `failed`  | the request could not be answered, and there is no value to fall back on |

A refresh behind a value that is already on screen is `ready`, not `loading`, because what the person sees is real. For the same reason, a refresh that fails over a value keeps the value and stays `ready`, with the message still on `error`. There is no `empty` status: a list that loaded with no rows is `ready` with an empty array.

## A key that waits for typing

A search field is a key too, but a request per keystroke is wasted work. Make the key a `debounced` cell, and the request goes out once the person stops typing:

```ts
readonly query = internalState('');
readonly results = resource(debounced(this.query, 200), query => this.api.search(query));
```

`debounced` and `throttled` are cells, not pipes, so a `computed` or a `resource` follows one as it follows any other cell. `debounced` waits until the value stops changing, for something a person has finished saying. `throttled` lets the first value through at once and the last one at the end of each window, for something that is always changing, such as a scroll position.

## One `Show` per status

The screen reads `status`, `value` and `error` from the resource, and shows one thing for each status it can reach:

<<< @/src/examples/RecipeLoadingExample.tsx#states

The skeleton is a [`SkeletonText`](/components/skeleton) with three lines. `missing` gets a line of its own, because "this product is gone" is an answer, and a retry would only get the same answer again. `error` is a string, not an `Error`, because a message is what a screen shows and what crosses the barrier between threads.

`retry()` asks again for the same key. Unlike a new key, it does not clear what is on screen first: a person who presses retry wants the thing they see brought up to date, and a blank page would be a worse answer than a stale one.

To skip the skeleton for a product the app has already seen, give the resource a `peek`. It shows what the store holds at once, marked `ready`, while the request runs behind it:

```ts
readonly product = resource(this.selected, id => this.api.product(id), {
  peek: id => this.store.get(id)
});
```

A page opened twice is then instant the second time and correct a moment later, and Back never shows a skeleton.

## A save that shows on the press {#an-optimistic-like}

The shop window switch is a `mutate` over a cell of product ids:

<<< @/src/examples/RecipeLoadingStore.ts#save

`feature.run(id)` is the press. It runs `toggled` and writes the cell first, so the switch changes on the press and not one round trip later. Then the commit goes to the shop. If the commit rejects, or resolves `false`, the cell goes back to what it held before.

**The rollback is guarded.** It happens only while the cell still holds what the press wrote, compared field by field. Without the guard, a slow refusal of the first press would undo a second press made since, and the switch would end up saying the opposite of the last thing the person did. That is why `mutate` takes the cell as its first argument: with only the two functions, it could undo its change but could not tell whether undoing it is still right.

`pending` counts the saves in flight, and the screen shows "Saving…" while it is above zero:

<<< @/src/examples/RecipeLoadingExample.tsx#toggle

It is a count, not a flag, because two presses are two saves, and a flag cleared by the first would say the second had finished.

## What you would write instead

None of this is required. `serveChannels` takes plain Observables from anywhere, and a resource is one way to make one. Without `resource`, a screen keeps a request counter, a status field and a pair of guards. Without `mutate`, it writes an optimistic change, a rollback and a comparison. These two helpers are those, named. Use them when a screen has that shape.

When the screen itself asks and waits, for a save that has nothing to show until it lands, `request` a command and await it: [asking how a command ended](/structure/channels-and-the-barrier#request).

To send a form field's edits to the application worker as they happen, see [a field the application owns](/guide/forms#a-field-the-application-owns).

## Next

[Signing in](/recipes/signing-in): a screen whose request and tokens stay on the application worker, and only who is signed in reaches the screen.
