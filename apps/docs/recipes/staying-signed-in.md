---
description: 'Keep a person signed in after the OAuth sign-in: trade the code for tokens, refresh them early and once, call your API with them, and choose where the refresh token lives.'
---

# Staying signed in

[Signing in](/recipes/signing-in) ends with a code from the identity provider. This recipe takes it from there: the `OAuthClient` on the application worker trades the code for tokens, refreshes them before they run out, and adds them to every request to your API, so the screen never holds a token. Here is the shipping screen of Juniper Ceramics' studio admin.

<LiveExample id="recipesignintokens" height="300" />

The person was remembered on the last visit, so the screen opens signed in, without a sign-in button: the client found the refresh token in storage and traded it for an access token at start. The provider's access tokens last two minutes. Press **Refresh** after that and the queue still loads, because the client refreshes the token before it sends the request.

## The API call goes through the worker

<<< @/src/examples/RecipeSignInTokensExample.tsx#api

The screen sends `reload`, and the source on the application worker calls `authorizedFetch`, which adds the access token. The token never enters a view, for the reason [signing in](/recipes/signing-in#the-contract) gives: agents and the action log read views.

## The exchange, the tokens and the refresh

<<< @/src/examples/RecipeSignInAuth.ts#client

- **The state is checked before anything is sent.** An answer the app did not start (a stale tab, a forged link) is refused. A pending sign-in is used once, so the same answer twice is refused too.
- **A refresh is shared.** Every caller that needs a token while a refresh runs waits for that refresh, so a provider that rotates refresh tokens sees each one used once.
- **It refreshes early,** a minute before the token expires.
- **A 401 gets one retry** after a refresh, because the server decides when a token has expired, and the device's clock can be wrong.
- **A refresh that fails signs the person out** and prepares a new sign-in, so the screen always has a way forward.

The client is served like any other source:

<<< @/src/examples/RecipeSignInAuth.ts#serve

```ts
// app.worker.ts
const auth = new OAuthClient({ /* … */ storage: new IndexedDbStorage(), remember: true });
listenForPopup(auth);
const started = auth.start();
serveChannels([
  { token: Session, source: sessionSource(auth) },
  { token: PackingQueue, source: packingSource(auth, started) }
]);
```

## Where the tokens live

| `remember` | Access token  | Refresh token        | After a reload  |
| ---------- | ------------- | -------------------- | --------------- |
| `false`    | worker memory | worker memory        | signs in again  |
| `true`     | worker memory | the `StorageAdapter` | stays signed in |

The access token is never stored. Remembering the refresh token keeps the person signed in across reloads, as the example does, at a cost: any script on the page can read IndexedDB. If that risk is too high, set `remember: false`, ask the provider for short-lived rotating refresh tokens, or use a server cookie, as [signing in](/recipes/signing-in#choose-this-recipe-or-a-server) describes.

## What this was checked against

The specs beside the code run it in node against a fake provider and API with a clock they move: a remembered sign-in at start, one refresh for a burst of requests after the token expired, the retry after a 401 from a server whose clock is ahead, and the sign-out when a refresh is refused. Nothing here has run against a real provider.

## Next

[A table over 100,000 rows](/recipes/large-table): the next recipe, a screen whose cost stays with what is on screen.
