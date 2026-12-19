import { percent, type UiChild, type UiNode } from 'gesso-core';
import { Button, useOverlay } from 'gesso-components';
import { Each, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper, type Order } from './sample';

/** The ten most recent orders, newest first. */
export const ORDERS = juniper.orders.slice(-10).reverse();

function OrderPanel(inputs: Inputs<{ order: Order }>): UiChild {
  const order = inputs.order.value;
  return (
    <column
      role="group"
      label={`Order ${order.id}`}
      width={220}
      gap={6}
      padding={12}
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text={findCustomer(order.customerId)?.name ?? ''} textStyle="label" />
      <Each of={order.lines} by={line => line.productId}>
        {line => <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="bodySmall" />}
      </Each>
      <text text={`${order.status} · ${formatMoney(order.totalCents)}`} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}

// #region anchored
/**
 * Each order's "Details" opens a panel beside its button. The panel is
 * an overlay entry, drawn in the layer above the whole app, and placed
 * by naming the button's box as its `anchor`. `bottom-end` is a request:
 * near the bottom of the list there is no room below, so the engine
 * flips the panel above the button. Scroll the list and the panel
 * follows its anchor on the same frame.
 */
export function RecentOrders(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const panel = useOverlay(ctx, 'order-details');
  const anchors = new Map<string, UiNode>();

  const showDetails = (order: Order): void => {
    // Read the anchor when the panel opens: a ref fires after the body has run.
    const anchor = anchors.get(order.id) ?? null;
    panel.show(<OrderPanel order={order} />, { anchor, placement: 'bottom-end', offset: 6, environment: anchor });
  };

  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <scrollview
        role="list"
        label="Recent orders"
        flexGrow={1}
        width={percent(100)}
        padding={4}
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        backgroundColor="background">
        <Each of={ORDERS} by={order => order.id}>
          {order => (
            <row role="listitem" label={order.id} height={40} paddingX={8} gap={8} x="space-between" y="center">
              <text text={`${order.id} ${findCustomer(order.customerId)?.name}`} textStyle="bodySmall" />
              <box ref={node => (node === null ? anchors.delete(order.id) : anchors.set(order.id, node))}>
                <Button label="Details" variant="plain" size="small" onClick={() => showDetails(order)} />
              </box>
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}
// #endregion anchored
