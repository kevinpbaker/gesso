import { fr, minmax, percent, type UiChild } from 'gesso-core';
import { DataTable, type DataColumn } from 'gesso-components';
import { type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

const COLUMNS: readonly DataColumn<Order>[] = [
  {
    key: 'order',
    header: 'Order',
    width: 64,
    compare: (a, b) => a.number - b.number,
    cell: (order, _index, color) => <text text={order.id} textStyle="bodySmall" color={color} />
  },
  {
    key: 'customer',
    header: 'Customer',
    width: minmax(0, fr(1)),
    compare: (a, b) => (findCustomer(a.customerId)?.name ?? '').localeCompare(findCustomer(b.customerId)?.name ?? ''),
    cell: (order, _index, color) => (
      <text
        text={findCustomer(order.customerId)?.name ?? ''}
        textStyle="bodySmall"
        color={color}
        maxLines={1}
        textOverflow="ellipsis"
        width={percent(100)}
      />
    )
  },
  {
    key: 'total',
    header: 'Total',
    width: 62,
    align: 'end',
    compare: (a, b) => a.totalCents - b.totalCents,
    cell: (order, _index, color) => <text text={formatMoney(order.totalCents)} textStyle="bodySmall" color={color} />
  },
  {
    key: 'status',
    header: 'Status',
    width: 72,
    compare: (a, b) => a.status.localeCompare(b.status),
    cell: (order, _index, color) => <text text={order.status} textStyle="bodySmall" color={color} />
  }
];

const OrderTable = DataTable<Order>;

/**
 * The shop's order list: two hundred orders, sortable by any column,
 * with a row to choose. One component from `gesso-components`, drawn
 * into one canvas by the page's render worker.
 */
export function RecentOrders(_inputs: Inputs<{}>): UiChild {
  return (
    <column padding={8} width={percent(100)} height={percent(100)} backgroundColor="background">
      <OrderTable
        label="Orders"
        columns={COLUMNS}
        rows={juniper.orders}
        defaultSort={{ column: 'order', direction: 'descending' }}
        rowHeight={28}
        columnGap={6}
        flexGrow={1}
      />
    </column>
  );
}
