import { percent, type UiChild, type UiNode } from 'gesso-core';
import { Button } from 'gesso-components';
import {
  computed,
  Each,
  internalState,
  ScrollService,
  Show,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** How many earlier orders one press of the button brings in. */
export const PAGE = 8;

// #region feed
/**
 * The order feed, oldest at the top. "Show earlier orders" puts eight
 * more above the ones on screen. Without the hold, the order the reader
 * was looking at would slide down by eight rows; `keepInPlace`, called
 * just before the change, scrolls the feed by as much as the layout
 * moved that order, so it stays where it was.
 */
export function OrderFeed(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const scroll = ctx.inject(ScrollService);
  const shown = internalState(PAGE);
  const orders = computed(() => juniper.orders.slice(-shown.value));
  const rows = new Map<string, UiNode>();

  const showEarlier = (): void => {
    const first = rows.get(orders.value[0].id);
    if (first !== undefined) {
      scroll.keepInPlace(first);
    }
    shown.value += PAGE;
  };

  return (
    <scrollview
      role="list"
      label="Orders"
      width={percent(100)}
      height={percent(100)}
      padding={12}
      gap={4}
      backgroundColor="surface">
      <Show when={computed(() => shown.value < juniper.orders.length)}>
        {() => (
          <row x="center" paddingBottom={4}>
            <Button label="Show earlier orders" variant="outlined" size="small" onClick={showEarlier} />
          </row>
        )}
      </Show>
      <Each of={orders} by={order => order.id}>
        {order => (
          <row
            ref={node => (node === null ? rows.delete(order.id) : rows.set(order.id, node))}
            role="listitem"
            label={order.id}
            height={32}
            flexShrink={0}
            paddingX={8}
            gap={8}
            x="space-between"
            y="center"
            borderRadius={6}
            backgroundColor="background">
            <text text={`${order.id} ${findCustomer(order.customerId)?.name}`} textStyle="bodySmall" />
            <text text={`${order.status} · ${formatMoney(order.totalCents)}`} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </scrollview>
  );
}
// #endregion feed
