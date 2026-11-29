import { map } from 'rxjs/operators';

import { percent } from 'gesso-core';
import { Chart, SegmentedControl, type ChartKind, type ChartPoint, type ChartRow } from 'gesso-components';
import { internalState, type ComponentContext, type Inputs } from 'gesso-framework';

// #region chart
/** A year of a small shop's sales and costs, in Canadian dollars. One row for each month. */
const MONTHS: readonly ChartRow[] = [
  { month: '2026-01-01', sales: 18_400, costs: 12_100 },
  { month: '2026-02-01', sales: 16_900, costs: 11_800 },
  { month: '2026-03-01', sales: 21_300, costs: 12_900 },
  { month: '2026-04-01', sales: 23_800, costs: 13_400 },
  { month: '2026-05-01', sales: 26_100, costs: 14_200 },
  { month: '2026-06-01', sales: 24_700, costs: 14_900 },
  { month: '2026-07-01', sales: 27_900, costs: 15_300 },
  { month: '2026-08-01', sales: 29_400, costs: 15_100 },
  { month: '2026-09-01', sales: 25_200, costs: 14_600 },
  { month: '2026-10-01', sales: 28_800, costs: 15_800 },
  { month: '2026-11-01', sales: 33_600, costs: 17_200 },
  { month: '2026-12-01', sales: 38_900, costs: 18_800 }
];

const KINDS = [
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bar' }
];

/**
 * Sales and costs for a year, as a line, an area or a bar chart.
 *
 * The rows are plain objects. `x` names the field that places a row
 * along the axis, and each series names a field to draw. The months
 * are ISO dates, so the line and the area use a time axis. A bar
 * chart puts each row in a band of its own.
 *
 * The app owns the active point. `onActivePointChange` tells it which
 * row the pointer or the keyboard is on, and the line under the chart
 * shows that row. The chart itself announces the same point to a
 * screen reader.
 */
export function SalesChart(_inputs: Inputs<{}>, _ctx: ComponentContext) {
  const kind = internalState<ChartKind>('line');
  const active = internalState<ChartPoint | null>(null);

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Chart type"
        options={KINDS}
        value={kind}
        onChange={next => (kind.value = next as ChartKind)}
      />
      <Chart
        label="Sales and costs, 2026"
        kind={kind}
        rows={MONTHS}
        x={{ key: 'month', label: 'Month' }}
        y={{ label: 'CAD', format: { style: 'currency', currency: 'CAD' } }}
        series={[
          { key: 'sales', name: 'Sales' },
          { key: 'costs', name: 'Costs' }
        ]}
        activePoint={active}
        onActivePointChange={point => (active.value = point)}
        width={percent(100)}
        flexGrow={1}
        height={0}
      />
      <text textStyle="bodySmall" color="textMuted">
        {active.pipe(map(point => (point === null ? 'No month chosen' : `Row ${point.row + 1}: ${point.series}`)))}
      </text>
    </column>
  );
}
// #endregion chart
