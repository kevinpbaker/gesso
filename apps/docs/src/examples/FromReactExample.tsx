import { percent, type UiChild } from 'gesso-core';
import { Button, Link, TextInput } from 'gesso-components';
import {
  bind,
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

import { findCustomer, findProduct, juniper, type Order } from './sample';

/** Who an order is for, as both screens show it. */
export function customerOf(order: Order | undefined): string {
  return order === undefined ? '' : (findCustomer(order.customerId)?.name ?? '');
}

/** The shop's orders that have not left yet: five, each for a different customer. */
export const TO_SHIP: readonly Order[] = juniper.orders.filter(
  order => order.status === 'Paid' || order.status === 'Packed'
);

// #region service
/** The orders both screens share. In React this is a context, or a store. */
export class ShippingList {
  readonly orders = internalState(TO_SHIP);

  ship(number: number): void {
    this.orders.value = this.orders.value.map(order =>
      order.number === number ? { ...order, status: 'Shipped' } : order
    );
  }
}
// #endregion service

// #region list
export function OrdersScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const list = ctx.inject(ShippingList);
  const query = internalState('');
  const shown = computed(() =>
    list.orders.value.filter(order => customerOf(order).toLowerCase().includes(query.value.toLowerCase()))
  );
  const none = computed(() => shown.value.length === 0);

  return (
    <column gap={12}>
      <TextInput label="Find a customer" {...bind(query)} />
      <Each of={shown} by="number">
        {order => (
          <row gap={8} y="center">
            <Link label={customerOf(order)} to={to(OrderDetail, { number: String(order.number) })} />
            <text text={order.status} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
      <Show when={none}>{() => <text text="No customer matches." color="textMuted" />}</Show>
    </column>
  );
}
// #endregion list

// #region order
export function OrderScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const list = ctx.inject(ShippingList);
  const router = ctx.inject(RouterService);
  const params = router.observeParams(OrderDetail);
  const order = computed(() => list.orders.value.find(each => String(each.number) === params.value?.number));
  const shipped = computed(() => order.value?.status === 'Shipped');

  return (
    <column gap={12} x="start">
      <Link label="All orders" to={to(Orders)} />
      <text text={computed(() => customerOf(order.value))} textStyle="title" />
      <Each of={computed(() => order.value?.lines ?? [])} by="productId">
        {line => <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} />}
      </Each>
      <Button
        label={computed(() => (shipped.value ? 'Shipped' : 'Mark as shipped'))}
        disabled={shipped}
        onClick={() => list.ship(Number(params.value?.number))}
      />
    </column>
  );
}
// #endregion order

// #region routes
export const Orders = route({ path: '/', component: OrdersScreen });
export const OrderDetail = route({ path: '/orders/:number', component: OrderScreen });

/** The root: whatever stays on every screen, around the one outlet. */
export function ShippingApp(): UiChild {
  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <RouterOutlet />
    </column>
  );
}
// #endregion routes
