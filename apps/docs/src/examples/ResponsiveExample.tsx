import { percent, Responsive, type UiChild } from 'gesso-core';
import { SplitPane } from 'gesso-components';
import { Each, internalState } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper, type Order } from './sample';

/** The six most recent orders, newest first, as the list beside the detail shows them. */
export const RECENT = juniper.orders.slice(-6).reverse();
/** The order the detail pane has open: the newest one with three lines on it. */
export const OPEN: Order = juniper.orders.filter(order => order.lines.length >= 3).at(-1)!;

/** The content width at which the detail puts the customer beside the items. */
export const WIDE = 360;

function Customer(): UiChild {
  const customer = findCustomer(OPEN.customerId);
  return (
    <column role="group" label="Customer" gap={2} flex={1} minWidth={0}>
      <text text={`Order ${OPEN.id}`} textStyle="title" />
      <text text={customer?.name ?? ''} textStyle="body" />
      <text text={`${customer?.city}, ${customer?.country}`} textStyle="bodySmall" color="textMuted" />
      <text text={OPEN.status} textStyle="label" color="textMuted" />
    </column>
  );
}

function Items(): UiChild {
  return (
    <column role="group" label="Items" gap={6} flex={1} minWidth={0}>
      <Each of={OPEN.lines} by={line => line.productId}>
        {line => (
          <row gap={8} x="space-between">
            <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="bodySmall" />
            <text text={formatMoney(line.unitPriceCents * line.quantity)} textStyle="bodySmall" />
          </row>
        )}
      </Each>
      <box height={1} backgroundColor="border" />
      <row x="space-between">
        <text text="Total" textStyle="label" />
        <text text={formatMoney(OPEN.totalCents)} textStyle="label" />
      </row>
    </column>
  );
}

// #region detail
/**
 * The open order, built from the room its pane has rather than from the
 * window: the customer beside the items when the pane is wide, above
 * them when it is not. Drag the divider and the pane crosses `WIDE`
 * with the window unchanged.
 */
function OrderDetail(): UiChild {
  return Responsive({ at: [WIDE], width: percent(100), height: percent(100), padding: 16 }, size =>
    size.width >= WIDE ? (
      <row gap={20}>
        <Customer />
        <Items />
      </row>
    ) : (
      <column gap={14}>
        <Customer />
        <Items />
      </column>
    )
  );
}
// #endregion detail

/** The shop's order screen: recent orders beside the one that is open. */
export function OrderScreen(): UiChild {
  const split = internalState(0.36);
  return (
    <column padding={12} width={percent(100)} height={percent(100)}>
      <box flexGrow={1} borderRadius={8} borderWidth={1} borderColor="border" overflow="hidden">
        <SplitPane
          label="Resize the order list"
          split={split}
          onSplitChange={next => (split.value = next)}
          min={0.2}
          max={0.8}
          first={
            <column gap={8} padding={12} backgroundColor="surface">
              <text text="Recent orders" textStyle="label" color="textMuted" />
              <Each of={RECENT} by={order => order.id}>
                {order => (
                  <text
                    text={`${order.id} ${findCustomer(order.customerId)?.name}`}
                    textStyle="bodySmall"
                    maxLines={1}
                    textOverflow="ellipsis"
                  />
                )}
              </Each>
            </column>
          }
          second={<OrderDetail />}
        />
      </box>
    </column>
  );
}
