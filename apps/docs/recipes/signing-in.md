---
description: 'Sign a person in with OAuth and PKCE in an app with no server of its own: a popup or a redirect, tokens kept and refreshed on the application worker, and a screen that sees only who is signed in.'
---

# Signing in

This recipe signs a person in with OAuth 2.0 and PKCE, for an app that has no server of its own. The secret and the tokens stay on the application worker, and the screen only learns who is signed in. Here is the account panel of Juniper Ceramics' studio admin.

<LiveExample id="recipesignin" height="280" />

Press **Sign in**, then **Continue**. The example runs this recipe's `OAuthClient` against an identity provider in memory, because a documentation page has no real one to send you to. The dialog stands in for the provider's popup window. **Continue** posts a code and the state on a `BroadcastChannel`, as the popup page below does. The client checks the state, trades the code and the PKCE verifier for tokens, and the panel shows who signed in.

## Choose this recipe, or a server

If you have a server of your own, let it do OAuth and set an `httpOnly` session cookie. The app calls `shell.redirect('/api/auth/login')` and holds no token, and no script on the page can read the cookie. Use that when you can. If your own API checks an email and a password, put the two fields on the canvas as [native fields](/guide/dom-islands#a-native-field), so a password manager fills them, and let the API set the cookie.

The rest of this page is for a static app and an identity provider.

## Each thread holds its part

| Thread             | Holds                                                                      |
| ------------------ | -------------------------------------------------------------------------- |
| Shell (main)       | the address bar, the popup and the redirect, which `ShellService` asks for |
| Application worker | the PKCE secret, the tokens, the token requests, and what is remembered    |
| Render worker      | the sign-in button, the account panel, and the route a redirect returns to |

All of the code is in [`RecipeSignInAuth.ts`](https://github.com/kevinpbaker/gesso/blob/main/apps/docs/src/examples/RecipeSignInAuth.ts) and `RecipeSignInExample.tsx`.

## The contract

<<< @/src/examples/RecipeSignInAuth.ts#contract

The view holds who is signed in, and never a token. A view key is read by more than the screen: an AI agent connected to the app reads views ([agents and MCP](/structure/agents-and-mcp)), and the [action log](/tooling/the-action-log) records every patch. A token in a view would reach both. `@hidden` keeps the sign-in urls and both commands away from agents too, so an agent cannot sign the person in or out.

## The screen reads the session

<<< @/src/examples/RecipeSignInExample.tsx#panel

It shows one thing per status: the button and any error while signed out, a line during the exchange, and the person once signed in.

## PKCE, in the worker

<<< @/src/examples/RecipeSignInAuth.ts#pkce

`crypto.getRandomValues` and `crypto.subtle` exist in a dedicated worker, so the verifier is made, kept and sent on the thread that owns the tokens. Only the challenge, which is a hash, reaches the screen, inside the sign-in url.

## Ready before the click

A browser opens a popup only while the click that asked for it is fresh. Hashing a verifier is a promise, so an app that starts to build the url on the click has already waited too long. `OAuthClient.prepare` makes both urls at start-up and after every sign-out or failure, and publishes them. The click only reads them:

<<< @/src/examples/RecipeSignInExample.tsx#button

`openPopup` answers whether the window opened. When a blocker said no, the page itself goes to the provider with `redirect`. Both urls carry the same `state` and challenge, and differ only in where the provider sends the person back, so register both redirect urls with the provider.

## Coming back through the popup

The popup lands on a small static page, which hands the answer to the app and closes:

```html
<!-- public/auth/popup.html -->
<!doctype html>
<meta charset="utf-8" />
<script>
  const query = new URLSearchParams(location.search);
  const channel = new BroadcastChannel('auth');
  channel.postMessage({ code: query.get('code'), state: query.get('state') });
  channel.close();
  window.close();
</script>
```

A `BroadcastChannel` reaches every same-origin context, a worker included, so the application worker listens for the code itself, and the code never passes through the main thread:

<<< @/src/examples/RecipeSignInAuth.ts#popup

## Coming back to the page

A full-page redirect unloads the app, so the pending sign-in must survive a reload. `prepare` writes the state and the verifier to the `StorageAdapter` it was given, and `complete` reads them, uses them once and removes them. The provider sends the person back to a route of the app:

```ts
export const Callback = route({ path: '/auth/callback', component: AuthCallback });
```

<<< @/src/examples/RecipeSignInExample.tsx#callback

The route replaces the history entry at once, so the code is not left in the address bar, the history or a bookmark.

## The exchange, the tokens and the refresh

<<< @/src/examples/RecipeSignInAuth.ts#client

- **The state is checked before anything is sent.** An answer the app did not start (a stale tab, a forged link) is refused. A pending sign-in is used once, so the same answer twice is refused too.
- **A refresh is shared.** Every caller that needs a token while a refresh runs waits for that refresh, so a provider that rotates refresh tokens sees each one used once.
- **It refreshes early,** a minute before the token expires.
- **A 401 gets one retry** after a refresh, because the server decides when a token has expired, and the device's clock can be wrong.
- **A refresh that fails signs the person out** and prepares a new sign-in, so the screen always has a way forward.

Everything that talks to your API goes through `authorizedFetch`, on the application worker. The client is served like any other source:

<<< @/src/examples/RecipeSignInAuth.ts#serve

```ts
// app.worker.ts
const auth = new OAuthClient({ /* … */ storage: new IndexedDbStorage(), remember: true });
listenForPopup(auth);
void auth.start();
serveChannels([{ token: Session, source: sessionSource(auth) }]);
```

## Where the tokens live

| `remember` | Access token  | Refresh token        | After a reload  |
| ---------- | ------------- | -------------------- | --------------- |
| `false`    | worker memory | worker memory        | signs in again  |
| `true`     | worker memory | the `StorageAdapter` | stays signed in |

The access token is never stored. Remembering the refresh token keeps the person signed in across reloads, at a cost: any script on the page can read IndexedDB. If that risk is too high, set `remember: false`, ask the provider for short-lived rotating refresh tokens, or use a server cookie.

## Signing out

`signOut` forgets the tokens and the stored refresh token, and prepares a new sign-in. What else the person leaves behind is the app's to clear: the [undo stack](/structure/undo#what-does-not-belong-on-the-stack), anything [persisted](/structure/persistence) under a key that is not per person, and the provider's own session, with `shell.redirect` to its end-session url, if the person expects that too.

## What this was checked against

The specs beside the code run it in node against a fake identity provider: the PKCE challenge against RFC 7636's worked example, the state check, single use, a shared refresh, the retry after a 401, remembering, the popup, the redirect fallback and the callback route. Nothing here has run against a real provider or a real popup.

## Next

[A table over 100,000 rows](/recipes/large-table): the next recipe, a screen whose cost stays with what is on screen.
