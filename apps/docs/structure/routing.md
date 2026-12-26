---
description: Declare routes with full paths and typed params, nest screens through one outlet, navigate, guard, and keep a screen's place across Back.
---

# Routing

A router maps urls to screens. In Gesso the routes, params, guards and
screens all live in the render worker, and the only thing that crosses
to the thread with an address bar is a url string: outward when the app
navigates, inward when someone presses Back or types an address.

The example is the order screen of Juniper Ceramics' back office. Press
Orders, pick another order, turn a switch, then press Back:

<LiveExample id="routing" height="380" />

<<< @/src/examples/RoutingExample.tsx#routes

## Declaring routes

`route()` takes a full path, the component that renders it, and
optionally a `parent`. A nested route writes out its whole path and
points at the route it renders inside. The full path is what types the
params: `RouteParams<'/orders/:number'>` is `{ number: string }`, and
the guard, `router.go` and `router.params` all read that one type.

| In a pattern | Means                                    |
| ------------ | ---------------------------------------- |
| `orders`     | that literal segment                     |
| `:number`    | one segment, captured as `number`        |
| `/*`         | the rest of the path, captured as `rest` |

Nothing else is special: no regular expressions, no optional segments.
`route()` throws when a child's path does not begin with its parent's
segments, so `/refunds` cannot name `/orders` as its parent.

A route given `load` in place of `component` fetches its screen when it
is first opened; see [Screens on demand](/structure/screens-on-demand).

Routes are registered in the worker with `useRoutes`, because a route
holds a component and a component cannot cross `postMessage`.
`notFound` names the route to show for a url that nothing matches:

<<< @/src/examples/RoutingExampleWorker.ts#register

## One outlet, and nesting is a prop

An application has one `RouterOutlet`. It renders the whole matched
chain from the inside out: the leaf becomes the `outlet` prop of its
parent's screen, which places it where its children belong.

<<< @/src/examples/RoutingExample.tsx#layout

`outlet` is never missing. When no child route matches, it is an empty
list, so a layout places it without a check. `RouterOutlet` cannot be
the application's root, because a route change replaces part of the
tree and a root must be a box. Put it inside whatever the root renders.

## Navigating

```tsx
const router = ctx.inject(RouterService);

router.go(OrderDetail, { number: '4999' });
router.go(Today);
router.go(Orders, { query: { status: 'Paid,Packed' } });
router.navigate('/orders/4999', { replace: true });
```

`go` takes the params the path declares, and a route with none takes no
params argument, so `go(Today, { number: '1' })` does not compile.

| On `RouterService`     | What it gives                                             |
| ---------------------- | --------------------------------------------------------- |
| `go(route, params?)`   | Navigates, with `{ query }` and `{ replace }` as options  |
| `navigate(url)`        | Navigates to a url, as a link would                       |
| `back()`, `forward()`  | Walks the history the shell holds                         |
| `url`                  | The current url, path and query, as a cell                |
| `match`                | What that url resolved to, or null                        |
| `params(route)`        | The current match's params, typed, or null                |
| `observeParams(route)` | The same as a computed cell, to bind                      |
| `isActive(route)`      | True while the route is anywhere in the chain             |
| `title`                | The title of the deepest matched route that has one       |
| `remember(route, …)`   | A cell that outlives the route's screen                   |
| `forget(route)`        | Drops what a route remembered                             |
| `preload(route)`       | Fetches the screens of a route given `load`               |
| `answerFor(route, …)`  | A shared value, only while it answers this route's params |

A match's `query` is a record of strings. `formatUrl(path, query)`
writes one back and leaves commas readable: `?status=Paid,Packed`.

An address is whatever somebody typed or a mailer added to, so the
router never throws at one. A `%` that starts no escape stays as it was
written: `?utm=50%off` gives `utm` the value `50%off`.

## Links, and opening a screen somewhere new

A [Link](/components/link) with `to` navigates to one of the app's own
urls, as the rail in the example does, and a
[Breadcrumb](/components/breadcrumb) item takes the same `to`:

```tsx
<Link label="#4999" to={to(OrderDetail, { number: '4999' })} />
```

A plain click navigates in place. A Cmd-click, Ctrl-click, middle click
or Cmd-Enter leaves the screen alone and calls
`ShellService.openRoute(url)`, which asks the shell to open the app at
that url somewhere new. The shell tries, in order:

1. the host's `onOpenRoute`, when `createApp` or `GessoApp` was given one;
2. a new tab at the address the history gives (`ShellHistory.href`),
   opened with `noopener`;
3. in place, when the history has no address, as in `memory` mode.

An app inside another product passes `onOpenRoute`, so a new tab is one
of the product's:

```ts
createApp({ history, onOpenRoute: url => void router.open(`${appPageAddress}${url}`) }).mount('#app');
```

## What a route change does to the tree

The outlet compares chains of route objects, not urls:

- **A new chain replaces the screens below the first difference.** From
  `/` to `/orders/4999` builds the order screen and the order; going
  back to `/` releases both.
- **A layout above the change is kept.** Only its `outlet` gets a new
  value, which is why "Paid only" stays on while you move between
  orders, and why a sidebar keeps its scroll position.
- **A change of params rebuilds nothing.** `/orders/4999` to
  `/orders/4998` is the same chain, so the screen stays mounted and
  follows the params:

<<< @/src/examples/RoutingExample.tsx#leaf

That cuts both ways. State the screen holds survives the navigation,
which is right for a view preference such as "Prices" and wrong for
anything that belongs to the record. Read the record from the params.
That is also why params come from the service and not as a prop: a
prop would need a rebuild to deliver them.

## State that outlives a screen

A screen is destroyed when its route stops matching, so a list rebuilt
after Back starts at the top. The router keeps the few values whose job
is to survive that round trip:

```tsx
const scroll = router.remember(Orders, 'scroll', 0);

<scrollview scrollY={scroll} modifiers={[scrollPosition({ onChange: at => (scroll.value = at.y) })]}>
```

`scrollPosition` reports where the list got to, and `scrollY` puts it
back before the first paint. The initial value is used once; keys are
scoped to the route; a `null` route is the router's own scope.
`forget(route)` drops them, for a sign-out or a list whose rows have
changed. Anything that must survive a reload, or that another screen
acts on, belongs on [a channel](/structure/channels-and-the-barrier).

`answerFor` solves a related problem with a channel that holds "the
current page". During a navigation that channel still holds the
previous order for a frame or two. `answerFor(route, source, { asks,
answers })` returns the value only when `answers(value)` equals
`asks(params)` for the current params, and holds its last answer while
the screen leaves.

## Guards and unmatched urls

A guard runs before its route is shown. It returns `true` to allow the
navigation, `false` to cancel it, or `to(route, params)` to redirect:

```ts
const Refunds = route({
  path: '/refunds',
  component: RefundsScreen,
  guard: () => (session.role === 'Owner' ? true : to(Today))
});
```

Guards run outermost first, on navigations from the app and on urls the
shell reports, typed addresses included. They are synchronous: to wait
for something, navigate to a loading route and on from there. A
redirect of a navigation from the app pushes, so Back returns to the
screen the person left. A redirect of a url the shell reported
replaces, so Back does not land on a url that is refused again.

An unmatched url shows the `notFound` route, and the url stays, so a
reload lands in the same place. Without `notFound`, nothing renders.

## Page titles

`title` on a route, a string or a function of the params, names the
page. The deepest matched route with a title wins, so a layout's title
covers children with none, and the runtime writes it through
`ShellService.setTitle`:

```ts
route({
  path: '/orders/:number',
  component: OrderScreen,
  parent: Orders,
  title: ({ params }) => `Order #${params.number}`
});
```

## The url, and Back and Forward

The shell reports the url once at start-up and again on every Back,
Forward or typed address, and performs the pushes the router asks for.
The start-up url resolves before anything is built, so an app opened at
`/orders/4999` never mounts the start screen.

| `history.mode` | Where the url lives                                  |
| -------------- | ---------------------------------------------------- |
| `path`         | `pushState` against the document's path. The default |
| `hash`         | the fragment, after an optional `base`               |
| `memory`       | nowhere: for windows with no address bar, and tests  |

```ts
createApp({ history: { mode: 'hash', base: 'app' } }).mount('#app');
```

This site starts every live example in `memory` mode, so the example's
Back button walks its own history and not your browser's.

An app in a frame whose address bar belongs to a host product passes
the host's history instead of a mode, as a `ShellHistory`. The shell
reads, pushes and listens through it, and disposing the app stops the
listening but leaves the history to its owner. Give it `href(url)` when
a host address can be written down, so a Cmd-clicked link opens a tab:

```ts
const host = await view.createHistory();
let unlisten: (() => void) | undefined;
const history: ShellHistory = {
  get url() {
    return `${host.location.pathname}${host.location.search}`;
  },
  push: url => host.push(url),
  replace: url => host.replace(url),
  back: () => host.back(),
  forward: () => host.forward(),
  onChange: listener => {
    unlisten?.();
    // Forge documents `listen((location, action) => …)` but types it as history 5's
    // `listen(({ action, location }) => …)`; reading either keeps it working.
    unlisten = host.listen((update: unknown) => {
      const { location } = (update as { location?: Location }).location
        ? (update as { location: Location })
        : { location: update as Location };
      listener(`${location.pathname}${location.search}`);
    });
  },
  dispose: () => unlisten?.()
};
createApp({ history }).mount('#app');
```

## Screen transitions

An outlet with no `transition` swaps screens on the frame the url
changes. With one, the departing screen stays until its exit is done:

```tsx
<RouterOutlet transition={{ enter: { opacity: 0 }, exit: { opacity: 0 }, timing: { duration: 'fast' } }} />
```

`mode` is `together` (the default, the screens overlap) or `wait`. A
[shared element](/appearance/shared-elements) needs nothing from the
outlet. Use one or the other: a cross-fade dims a morphing element with
its screen.

## Limits

- **Nothing in this repository navigates in `path` mode in a browser.**
  The playground uses `hash` and this site `memory`, so `pushState` is
  covered only by a spec against a fake window.
- **Only Chrome has run the shell's history.** WKWebView and WebView2
  have not.

## Next

[Channels and the barrier](/structure/channels-and-the-barrier): where
a screen's data comes from once it is more than the screen's own.
