import { percent, type UiChild } from 'gesso-core';
import { Each } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** Every order the studio has taken, newest first: more than the list has room for. */
const ORDERS = [...juniper.orders].reverse();

// #region pagescroll
/**
 * The order history, scrolled by the page, as every scroll view is. A trackpad moves it on every
 * frame the display draws, even while the render worker is busy, and
 * its offset, hit tests and scrollbar follow as they do in any list.
 */
export function OrderHistory(): UiChild {
  return (
    <scrollview
      width={percent(100)}
      height={320}
      gap={2}
      padding={8}
      backgroundColor="surface"
      role="list"
      label="Order history">
      <Each of={ORDERS} by={order => order.id}>
        {order => (
          <row height={40} paddingX={12} gap={12} y="center" role="listitem">
            <text text={order.id} textStyle="label" width={56} />
            <text text={findCustomer(order.customerId)?.name ?? ''} textStyle="body" flex={1} maxLines={1} />
            <text text={order.status} textStyle="bodySmall" color="textMuted" width={72} />
            <text text={formatMoney(order.totalCents)} textStyle="body" width={80} textAlign="right" />
          </row>
        )}
      </Each>
    </scrollview>
  );
}
// #endregion pagescroll

export function PageScrollExample(): UiChild {
  return (
    <column padding={20} width={percent(100)} height={percent(100)} y="center">
      <OrderHistory />
    </column>
  );
}
