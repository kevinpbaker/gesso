import { percent, type UiChild } from 'gesso-core';
import { computed, Each, Island, internalState, type Inputs, type IslandStandIn } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';
import { TrackingWidget } from './trackingWidget';

/** The newest orders, newest first, so the list has something to scroll. */
const ORDERS = juniper.orders.slice(-16).reverse();

// #region stand-in
/**
 * One carrier widget. The canvas draws its frame; the element draws the
 * text. With a `standIn` rule, the canvas also draws the text while the
 * element is hidden, and only then.
 */
function Tracking(inputs: Inputs<{ order: string; standIn: IslandStandIn }>): UiChild {
  const order = inputs.order.value;
  const standingIn = internalState(false);
  const status = 'out for delivery';
  return (
    <Island
      of={TrackingWidget}
      props={{ order, status }}
      standIn={inputs.standIn.value}
      onStandIn={showing => (standingIn.value = showing)}
      width={percent(100)}
      height={44}
      padding={12}
      y="center"
      backgroundColor="surface"
      borderWidth={1}
      borderColor="border"
      borderRadius={8}
      label={`Tracking for ${order}`}>
      <text
        text={`${order}, ${status}`}
        textStyle="body"
        color="text"
        textWrap="none"
        opacity={computed(() => (standingIn.value ? 1 : 0))}
      />
    </Island>
  );
}
// #endregion stand-in

function OrderRow(inputs: Inputs<{ order: Order }>): UiChild {
  const order = inputs.order.value;
  return (
    <row gap={12} height={40} y="center" width={percent(100)}>
      <text text={order.id} textStyle="label" width={64} />
      <text text={findCustomer(order.customerId)?.name ?? ''} textStyle="body" flexGrow={1} />
      <text text={formatMoney(order.totalCents)} textStyle="body" color="textMuted" />
    </row>
  );
}

/**
 * A scrolling list of orders with tracking widgets for the two newest.
 * The left one never stands in, so its text trails its frame while the list
 * moves. The right one stands in while it moves, so the canvas draws
 * its text and nothing trails.
 */
export function IslandMotion(): UiChild {
  const first = ORDERS.slice(0, 5);
  const rest = ORDERS.slice(5);
  return (
    <scrollview width={percent(100)} height={percent(100)} padding={16} backgroundColor="background">
      <Each of={first} by={each => each.id}>
        {each => <OrderRow order={each} />}
      </Each>
      <row gap={12} paddingY={14}>
        <column flexGrow={1} flexBasis={0}>
          <Tracking order={ORDERS[0].id} standIn="never" />
        </column>
        <column flexGrow={1} flexBasis={0}>
          <Tracking order={ORDERS[1].id} standIn="moving" />
        </column>
      </row>
      <Each of={rest} by={each => each.id}>
        {each => <OrderRow order={each} />}
      </Each>
    </scrollview>
  );
}
