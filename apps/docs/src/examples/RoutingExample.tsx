import { percent, type UiChild } from 'gesso-core';
import { Button, Link, Switch } from 'gesso-components';
import {
  computed,
  Each,
  internalState,
  route,
  RouterOutlet,
  RouterService,
  Show,
  to,
  type ComponentContext,
  type Inputs,
  type OutletProps
} from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper, type Order } from './sample';

/** The five newest orders, newest first: what the shop's order screen lists. */
export const RECENT_ORDERS: readonly Order[] = juniper.orders.slice(-5).reverse();

/** An order by the number in its url, or undefined for a number the shop never issued. */
export function orderByNumber(number: string | undefined): Order | undefined {
  return RECENT_ORDERS.find(order => String(order.number) === number);
}

// #region routes
/** The shop's start screen. */
export const Today = route({ path: '/', component: TodayScreen });

/** The order screen: a list of orders, with the chosen one beside it. */
export const Orders = route({ path: '/orders', component: OrdersLayout });

/** One order, drawn inside the order screen because `parent` points there. */
export const OrderDetail = route({ path: '/orders/:number', component: OrderScreen, parent: Orders });

/** An address none of the three describe shows the start screen. */
export const SHOP_ROUTES = { routes: [Today, Orders, OrderDetail], notFound: Today };
// #endregion routes

/** The app: a bar to move between screens, the address it is at, and the one outlet. */
export function ShopRouting(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const router = ctx.inject(RouterService);
  const newest = String(RECENT_ORDERS[0].number);

  return (
    <column width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={4} y="center" padding={8} backgroundColor="surface">
        <Button label="Today" variant="plain" onClick={() => router.go(Today)} />
        <Button label="Orders" variant="plain" onClick={() => router.go(OrderDetail, { number: newest })} />
        <box flexGrow={1} />
        <Button label="Back" variant="outlined" size="small" onClick={() => router.back()} />
      </row>
      <row paddingStart={12} paddingEnd={12} paddingBottom={6} backgroundColor="surface">
        <text text={router.url} textStyle="bodySmall" color="textMuted" />
      </row>
      <box flexGrow={1} padding={12} x="stretch" y="stretch">
        <RouterOutlet />
      </box>
    </column>
  );
}

function TodayScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const router = ctx.inject(RouterService);
  const toPack = juniper.orders.filter(order => order.status === 'Paid').length;
  return (
    <column gap={8} maxWidth={360}>
      <text text="Good morning, Marisol" textStyle="title" />
      <text text={`${toPack} paid orders are waiting to be packed.`} color="textMuted" />
      <row>
        <Button
          label="See orders"
          variant="filled"
          tone="accent"
          onClick={() => router.go(OrderDetail, { number: String(RECENT_ORDERS[0].number) })}
        />
      </row>
    </column>
  );
}

// #region layout
/**
 * The order screen. It is built when the url first enters `/orders`
 * and stays mounted while the order beside it changes, so the "Paid
 * only" switch keeps its place when only the leaf is swapped.
 */
function OrdersLayout(inputs: Inputs<OutletProps>): UiChild {
  const paidOnly = internalState(false);
  const shown = computed(() => RECENT_ORDERS.filter(order => !paidOnly.value || order.status === 'Paid'));

  return (
    <row gap={12} x="stretch" y="stretch">
      <column gap={8} width={160} x="start">
        <Switch label="Paid only" checked={paidOnly} onChange={on => (paidOnly.value = on)} />
        <Each of={shown} by={order => order.id}>
          {order => (
            <Link
              label={`${order.id} ${findCustomer(order.customerId)?.name ?? ''}`}
              to={to(OrderDetail, { number: String(order.number) })}
            />
          )}
        </Each>
      </column>
      <box flexGrow={1} x="stretch">
        {inputs.outlet}
      </box>
    </row>
  );
}
// #endregion layout

// #region leaf
/**
 * One order. Moving from one order to the next does not rebuild this
 * screen: the chain of routes is the same objects either side, so the
 * instance stays and reads the new number through `observeParams`.
 * The "Prices" switch is a view preference, so keeping it is right; the
 * order itself comes from the params, never from state set at mount.
 */
function OrderScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const router = ctx.inject(RouterService);
  const showPrices = internalState(true);
  const params = router.observeParams(OrderDetail);
  const order = computed(() => orderByNumber(params.value?.number));

  return (
    <column gap={8} padding={12} borderRadius={8} borderWidth={1} borderColor="border" backgroundColor="surface">
      <Show when={order} otherwise={() => <text text="No such order" color="textMuted" />}>
        {() => (
          <column gap={6}>
            <text text={computed(() => `Order ${order.value!.id}`)} textStyle="title" />
            <text
              text={computed(() => `${findCustomer(order.value!.customerId)?.name}, ${order.value!.status}`)}
              color="textMuted"
            />
            <Each of={computed(() => order.value!.lines)} by={line => line.productId}>
              {line => (
                <row gap={8}>
                  <text text={`${line.quantity} × ${findProduct(line.productId)?.name ?? ''}`} flexGrow={1} />
                  <Show when={showPrices}>
                    {() => <text text={formatMoney(line.quantity * line.unitPriceCents)} color="textMuted" />}
                  </Show>
                </row>
              )}
            </Each>
          </column>
        )}
      </Show>
      <Switch label="Prices" checked={showPrices} onChange={on => (showPrices.value = on)} />
    </column>
  );
}
// #endregion leaf
