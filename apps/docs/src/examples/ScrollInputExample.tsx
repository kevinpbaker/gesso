import { percent, type UiChild } from 'gesso-core';
import { Each } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** The twenty most recent orders, newest first: more than the panel shows. */
export const LATEST = juniper.orders.slice(-20).reverse();
/** Products at or below the point where the studio makes more. */
export const LOW_STOCK = juniper.stockLevels.filter(level => level.state !== 'In stock');

// #region panel
/**
 * The studio's morning page: a panel of the latest orders that scrolls
 * on its own, inside a page that scrolls too. `overscrollBehavior` on
 * the panel keeps a wheel that reaches its end inside it, so reading to
 * the last order does not carry the page down past it.
 */
export function MorningPage(): UiChild {
  return (
    <scrollview
      role="region"
      label="Morning"
      width={percent(100)}
      height={percent(100)}
      padding={16}
      gap={12}
      overscrollBehavior="contain">
      <text text="Latest orders" textStyle="title" />
      <scrollview
        role="list"
        label="Latest orders"
        height={150}
        flexShrink={0}
        padding={4}
        overscrollBehavior="contain"
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface">
        <Each of={LATEST} by={order => order.id}>
          {order => (
            <row role="listitem" height={30} paddingX={8} gap={8} x="space-between" y="center">
              <text text={`${order.id} ${findCustomer(order.customerId)?.name}`} textStyle="bodySmall" />
              <text text={formatMoney(order.totalCents)} textStyle="bodySmall" color="textMuted" />
            </row>
          )}
        </Each>
      </scrollview>
      <text text="Running low" textStyle="title" />
      <Each of={LOW_STOCK} by={level => level.productId}>
        {level => (
          <row height={30} flexShrink={0} paddingX={8} gap={8} x="space-between" y="center">
            <text text={level.name} textStyle="bodySmall" />
            <text text={`${level.onHand} left`} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </scrollview>
  );
}
// #endregion panel
