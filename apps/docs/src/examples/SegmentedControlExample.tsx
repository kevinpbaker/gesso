import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl, type SegmentedOption } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

type Range = 'week' | 'month' | 'year';

/** The first instant of each range: the last 7 days, the last 30, and the last twelve months. */
const STARTS: Readonly<Record<Range, number>> = {
  week: juniper.ordersPerDay[juniper.ordersPerDay.length - 7].day,
  month: juniper.ordersPerDay[0].day,
  year: juniper.monthlySales[0].month
};

/** Orders and sales in each range, counted from the shop's own records. */
export const TOTALS: Readonly<Record<Range, { orders: number; salesCents: number }>> = {
  week: totalSince(STARTS.week),
  month: totalSince(STARTS.month),
  year: {
    orders: juniper.monthlySales.reduce((sum, month) => sum + month.orders, 0),
    salesCents: juniper.monthlySales.reduce((sum, month) => sum + month.salesCents, 0)
  }
};

function totalSince(start: number): { orders: number; salesCents: number } {
  const orders = juniper.orders.filter(order => order.placedAt >= start);
  return { orders: orders.length, salesCents: orders.reduce((sum, order) => sum + order.totalCents, 0) };
}

// #region segmented-control
const RANGES: readonly SegmentedOption[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All', disabled: true }
];

const MEASURES: readonly SegmentedOption[] = [
  { value: 'orders', label: 'Orders' },
  { value: 'sales', label: 'Sales' }
];

/**
 * The shop's sales tile. Both tracks are controlled and the figure
 * reads the same cells, so the controls and the number cannot
 * disagree. "All" is drawn but disabled: the history before the
 * shop's first year is not imported.
 */
export function SalesTile(): UiChild {
  const range = internalState<string>('month');
  const measure = internalState<string>('orders');
  const figure = computed(() => {
    const total = TOTALS[range.value as Range];
    return measure.value === 'orders' ? `${total.orders} orders` : formatMoney(total.salesCents);
  });

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <SegmentedControl
        label="Range"
        options={RANGES}
        value={range}
        onChange={next => (range.value = next)}
        selfX="start"
      />
      <SegmentedControl
        label="Measure"
        options={MEASURES}
        value={measure}
        onChange={next => (measure.value = next)}
        size="small"
        selfX="start"
      />
      <text text={figure} textStyle="headline" />
    </column>
  );
}
// #endregion segmented-control
