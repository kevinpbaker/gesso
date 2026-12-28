---
description: 'Start a Gesso app when you know React: the same screen in both, what replaces each hook, a second screen, and the habits that fail quietly.'
---

# Gesso for React developers

Function components, JSX, props down and events up: you know those
already. Two things are different. A component function runs once, so a
value that changes is bound into the tree and nothing renders again. And
there is no DOM, so a screen is made of rows, columns and ready-made
controls, not of `<div>` and CSS.

This page builds a small app with two screens. Find a customer, open the
order, mark it as shipped and go back to the list:

<LiveExample id="fromreact" height="380" />

## One screen, twice

This is the order list as you would write it in React:

```tsx
export function OrdersScreen() {
  const { orders } = useContext(ShippingList);
  const [query, setQuery] = useState('');
  const shown = useMemo(
    () => orders.filter(order => customerOf(order).toLowerCase().includes(query.toLowerCase())),
    [orders, query]
  );

  return (
    <div className="orders">
      <label>
        Find a customer
        <input value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {shown.map(order => (
        <div className="order" key={order.number}>
          <Link to={`/orders/${order.number}`}>{customerOf(order)}</Link>
          <small>{order.status}</small>
        </div>
      ))}
      {shown.length === 0 && <p>No customer matches.</p>}
    </div>
  );
}
```

And this is the one running above:

<<< @/src/examples/FromReactExample.tsx#list

The shape is the same. These are the differences:

- **State is one object, not a pair.** `query.value` reads it, and
  assigning to `query.value` writes it. `bind(query)` passes the value
  and the change handler to a field together.
- **`computed` has no dependency array.** It follows the cells it reads.
- **`Each` and `Show` replace `map` and `&&`**, because the body is not
  there to run them a second time. `Each` calls its function again for a
  row whose value changed, so a row can read `order.status` directly.
- **Layout and colour are typed props**, such as `gap={12}` and
  `color="textMuted"`. [Layout basics](/guide/layout-basics) has the
  model, which is close to flexbox.

## What replaces what

| In React                                           | In Gesso                                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `useState`                                         | [`internalState`](/guide/cells-and-bindings)                                                       |
| `useMemo`, or an effect that sets state from state | [`computed`](/guide/cells-and-bindings)                                                            |
| `useCallback`, `memo`                              | Nothing. [The body runs once](/guide/components-run-once#what-this-replaces)                       |
| Props, and a callback prop                         | [`Inputs<...>`](/guide/inputs-and-outputs): each prop is a cell, and `emit` calls the callback     |
| `{open && <Panel />}`, or an early `return`        | [`Show`](/guide/lists-and-conditionals)                                                            |
| `rows.map(...)` with a `key`                       | [`Each`](/guide/lists-and-conditionals), or [`LazyColumn`](/layout/virtualization) for a long list |
| `useEffect` that acts on a value                   | [`ctx.effect(source, fn)`](/guide/component-context)                                               |
| `useEffect` with `[]`, and its cleanup             | [`ctx.onMount`, `ctx.onUnmount`](/guide/component-context)                                         |
| `useEffect` that fetches, or a query library       | [`resource` and `mutate`](/recipes/loading-and-saving)                                             |
| `useRef` to measure an element                     | [`ctx.bounds()`](/guide/component-context)                                                         |
| `useContext`, or a store                           | [A service](/guide/state-and-services), or a channel when the data lives in another worker         |
| A theme provider                                   | [The `theme` prop](/appearance/themes-and-the-environment), which everything below inherits        |
| A router library                                   | [`route` and `RouterOutlet`](/structure/routing)                                                   |
| `React.lazy` for a screen                          | [`load`](/structure/screens-on-demand) on its route                                                |
| `createPortal`                                     | [`Dialog`](/components/dialog), [`Popover`](/components/popover) and the other overlays            |
| `<div>` and CSS                                    | `<row>`, `<column>` and `<box>` with [layout props](/guide/layout-basics)                          |
| A component library                                | [`gesso-components`](/components/)                                                                 |
| Tests that query by role                           | [`gesso-testing`](/guide/testing), with the same query names and no browser                        |

## Share state between screens

Both screens need the orders, so they live in a service: a class that
the app makes once and hands to any component that asks.

<<< @/src/examples/FromReactExample.tsx#service

There is no provider to wrap around the tree. `ctx.inject(ShippingList)`
gives every component the same instance, and changing `orders` updates
only what is bound to it. As in React, replace the array and do not
change it in place.

## Add the second screen

A route has a path and the component that draws it:

<<< @/src/examples/FromReactExample.tsx#routes

The order screen reads its number from the url. `params` is a cell, so
`order` follows it, and the button follows the order:

<<< @/src/examples/FromReactExample.tsx#order

`to(OrderDetail, { number })` is type-checked against the path, so a
missing or misspelt param is a compile error.

## Run it and ship it

The [scaffold](/tooling/create-gesso-app) writes the project. Put the
code above in `src/shipping.tsx`, with your own orders in place of the
sample ones, and draw `<ShippingApp />` in `src/App.tsx`, inside the
`<column>` that sets the theme. The controls come from
`gesso-components`, `percent` and `UiChild` from `gesso-core`, and the
rest from `gesso-framework`. Then register the service and the routes
in the render worker, where the components are:

```ts
// src/worker.ts
import { renderRoot } from 'gesso-framework';
import { App } from './App';
import { OrderDetail, Orders, ShippingList } from './shipping';

renderRoot(App)
  .useService(ShippingList)
  .useRoutes({ routes: [Orders, OrderDetail], notFound: Orders });
```

`pnpm build` writes static files to `dist`, which any host can serve. The
urls are real paths, so the host must answer `/orders/4999` with
`index.html`, as it must for a React app with a router.

## Habits that fail

These compile. The first two fail without a message:

- **Reading `.value` in the body.** ``text={`${count.value} orders`}``
  draws the first count for ever. Bind a `computed`. A `.value` in a
  handler or inside a `computed` is right.
- **An `if`, a `?:` or an early `return` on a value that changes.** The
  body takes one branch, once. Use `Show`.
- **A fragment, `<>...</>`.** It throws: use a `<column>` or a `<row>`.
- **Text outside `<text>`.** `<column>Orders</column>` throws. Write
  `<text text="Orders" />`.
- **`window` and `document`.** Components run in a worker, which has
  neither. [Shell services](/structure/shell-services) has the
  clipboard, links, files and the page's title.

## Keep the React app you have

You do not have to move a whole app. `gesso-react` mounts a Gesso app in
one element of a React page: give it props through `useHostChannel`, and
its commands call your callbacks. The other direction is narrow: a React
component cannot be drawn on the canvas, only placed over it as a
[DOM island](/guide/dom-islands).

## Next

[Embedding in a page](/structure/embedding) puts a Gesso panel in a
React app. To start a whole app instead, read [Using
components](/guide/using-components), which shows the controls you build
screens from.
