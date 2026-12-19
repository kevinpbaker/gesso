import { percent, type UiChild } from 'gesso-core';
import { LazyList, SegmentedControl } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

/** Every order, newest first, as the shop's admin opens them. */
export const ALL_ORDERS: readonly Order[] = [...juniper.orders].reverse();
/** Paid orders that nobody has packed yet. */
export const TO_PACK: readonly Order[] = ALL_ORDERS.filter(order => order.status === 'Paid');

const VIEWS = [
  { value: 'all', label: 'All orders' },
  { value: 'pack', label: 'To pack' }
];

/** The row height the list is told to expect, and the one it gets. */
const ROW = 28;

/** One order as a row: its number, the customer, the total and where it is. */
function OrderRow(order: Order): UiChild {
  return (
    <row height={ROW} paddingLeft={10} paddingRight={10} gap={10} y="center" width={percent(100)}>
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
      <text text={order.status} textStyle="bodySmall" color="textMuted" width={60} />
    </row>
  );
}

// #region list
/**
 * Juniper's orders, of which only the rows in view are mounted. The view
 * changes both how many rows there are and what an index means, so it
 * is the list's `count` and its `revision`.
 */
export function OrderList(): UiChild {
  const view = internalState('all');
  const orders = computed(() => (view.value === 'pack' ? TO_PACK : ALL_ORDERS));
  const chosen = internalState(-1);

  return (
    <column gap={10} padding={12} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Show"
        options={VIEWS}
        value={view}
        onChange={next => {
          view.value = next;
          chosen.value = -1;
        }}
      />
      <LazyList
        label="Orders"
        count={computed(() => orders.value.length)}
        item={index => OrderRow(orders.value[index])}
        revision={view}
        estimatedItemExtent={ROW}
        flexGrow={1}
        minHeight={0}
        selectedIndex={chosen}
        onSelect={index => (chosen.value = index)}
      />
    </column>
  );
}
// #endregion list
