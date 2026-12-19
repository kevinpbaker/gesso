import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';
import { OrderSearch } from './OrderSearchContract';

/** The newest orders first: what the list searches. */
const NEWEST: readonly Order[] = [...juniper.orders].reverse();

/** The orders whose number or customer matches what was typed, newest first. */
export function matchingOrders(query: string): readonly Order[] {
  const needle = query.trim().toLowerCase().replace(/^#/, '');
  return needle === ''
    ? NEWEST
    : NEWEST.filter(
        order =>
          String(order.number).includes(needle) ||
          (findCustomer(order.customerId)?.name.toLowerCase().includes(needle) ?? false)
      );
}

// #region list
/**
 * The embedded half: Juniper's order list. The query comes from the
 * page's own search field through a channel, and Open goes back to the
 * page as a command. The list never learns it is inside another page.
 */
export function OrderResults(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const search = ctx.channel(OrderSearch);
  const matches = computed(() => matchingOrders(search.view.query.value));

  return (
    <column gap={6} padding={12} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text
        text={computed(() => `${matches.value.length} ${matches.value.length === 1 ? 'order' : 'orders'}`)}
        textStyle="label"
        color="textMuted"
      />
      <Each of={computed(() => matches.value.slice(0, 6))} by="id">
        {order => (
          <row
            gap={10}
            y="center"
            paddingStart={10}
            paddingEnd={4}
            height={36}
            borderRadius={8}
            backgroundColor="surface">
            <text text={order.id} textStyle="label" width={48} />
            <text text={findCustomer(order.customerId)?.name ?? ''} flexGrow={1} maxLines={1} />
            <text text={formatMoney(order.totalCents)} textStyle="bodySmall" color="textMuted" />
            <Button
              label="Open"
              description={`Open order ${order.id}`}
              variant="plain"
              size="small"
              onClick={() => search.send.open(order.id)}
            />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion list
