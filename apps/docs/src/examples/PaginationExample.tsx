import { percent, type UiChild } from 'gesso-core';
import { Pagination } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

/** Every order, newest first. */
export const ORDERS: readonly Order[] = [...juniper.orders].reverse();
export const PER_PAGE = 8;
export const PAGE_COUNT = Math.ceil(ORDERS.length / PER_PAGE);

// #region pagination
/**
 * Juniper's orders, eight to a page. The application owns the page: the
 * strip is handed it, and the rows above are a slice of the same cell,
 * so there is no second copy of the number to keep in step.
 */
export function OrderPages(): UiChild {
  const page = internalState(1);
  const rows = computed(() => ORDERS.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE));
  const summary = computed(() => {
    const first = (page.value - 1) * PER_PAGE + 1;
    return `Showing ${first} to ${Math.min(first + PER_PAGE - 1, ORDERS.length)} of ${ORDERS.length} orders`;
  });

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <text text={summary} textStyle="bodySmall" color="textMuted" />
      <column gap={2} flexGrow={1} x="stretch">
        <Each of={rows} by="id">
          {order => (
            <row gap={10} y="center" paddingX={8} paddingY={4} borderRadius={6} backgroundColor="surface">
              <text text={order.id} textStyle="bodySmall" width={44} />
              <text
                text={findCustomer(order.customerId)?.name ?? ''}
                textStyle="bodySmall"
                flexGrow={1}
                minWidth={0}
                maxLines={1}
                textOverflow="ellipsis"
              />
              <text text={formatMoney(order.totalCents)} textStyle="bodySmall" />
            </row>
          )}
        </Each>
      </column>
      <Pagination label="Order pages" pageCount={PAGE_COUNT} page={page} onChange={next => (page.value = next)} />
    </column>
  );
}
// #endregion pagination
