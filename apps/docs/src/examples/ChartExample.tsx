import { percent, type UiChild } from 'gesso-core';
import { Chart, SegmentedControl, type ChartKind, type ChartRow } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { juniper } from './sample';

/** Juniper's last twelve months: the first day of each month as an ISO date, and sales in dollars. */
export const MONTHS: readonly ChartRow[] = juniper.monthlySales.map(month => ({
  month: new Date(month.month).toISOString().slice(0, 10),
  sales: month.salesCents / 100
}));

const KINDS = [
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bar' }
];

// #region chart
/**
 * A year of Juniper's sales as a line, an area or bars. The rows are
 * plain objects: `x` names the field that places a row, and each series
 * names a field to draw. ISO dates give the line a time axis.
 */
export function SalesChart(): UiChild {
  const kind = internalState<ChartKind>('line');

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Chart type"
        options={KINDS}
        value={kind}
        onChange={next => (kind.value = next as ChartKind)}
      />
      <Chart
        label="Monthly sales"
        kind={kind}
        rows={MONTHS}
        x={{ key: 'month', label: 'Month' }}
        y={{ format: { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } }}
        series={[{ key: 'sales', name: 'Sales' }]}
        width={percent(100)}
        flexGrow={1}
        height={0}
      />
    </column>
  );
}
// #endregion chart
