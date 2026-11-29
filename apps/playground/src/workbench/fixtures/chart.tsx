import { Chart, type ChartRow } from 'gesso-components';
import type { WorkbenchFixture } from '../fixture';

const MONTHS: readonly ChartRow[] = [
  { month: '2026-01-01', sales: 18_400, costs: 12_100, returns: 900 },
  { month: '2026-02-01', sales: 16_900, costs: 11_800, returns: 1_100 },
  { month: '2026-03-01', sales: 21_300, costs: 12_900, returns: 800 },
  { month: '2026-04-01', sales: 23_800, costs: 13_400, returns: 1_400 },
  { month: '2026-05-01', sales: 26_100, costs: 14_200, returns: 1_000 },
  { month: '2026-06-01', sales: 24_700, costs: 14_900, returns: 1_300 }
];

const SERIES = [
  { key: 'sales', name: 'Sales' },
  { key: 'costs', name: 'Costs' }
];

const CAD = { format: { style: 'currency', currency: 'CAD' } as Intl.NumberFormatOptions };

/** Two noisy series of 100,000 samples, with one spike each that thinning must keep. */
const SAMPLES: readonly ChartRow[] = Array.from({ length: 100_000 }, (_, at) => ({
  t: at,
  load: Math.sin(at / 500) * 40 + ((at * 7919) % 13) + (at === 61_803 ? 400 : 0),
  latency: Math.cos(at / 900) * 25 + ((at * 104_729) % 7) - (at === 31_415 ? 300 : 0)
}));

const HEIGHTS: readonly ChartRow[] = Array.from({ length: 120 }, (_, at) => ({
  height: 150 + ((at * 37) % 45),
  weight: 45 + ((at * 37) % 45) * 0.8 + ((at * 13) % 17),
  reach: 140 + ((at * 37) % 45) * 1.1 + ((at * 7) % 11)
}));

export const chartFixture: WorkbenchFixture = {
  id: 'chart',
  name: 'Chart',
  source: 'packages/components/src/Chart.ts',
  states: [
    {
      name: 'Line, two series',
      try: 'Hover: a thin line snaps to the nearest month, a dot marks each line, and one tooltip lists both values (value first). Tab in, then Right, Down, End and Escape. The names sit at the right-hand ends of the lines. Light and Dark use different blues.',
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Sales and costs"
          rows={MONTHS}
          x={{ key: 'month', label: 'Month' }}
          y={CAD}
          series={SERIES}
          width={620}
          height={300}
        />
      )
    },
    {
      name: 'Bars, grouped',
      try: 'Each month has two bars, at most 24 px thick, rounded at the top and square at the base, with 2 px between them. The month names are written as months, not as ISO dates. Hover finds the bar in its lane.',
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Sales and costs by month"
          kind="bar"
          rows={MONTHS}
          x={{ key: 'month' }}
          y={CAD}
          series={SERIES}
          width={620}
          height={300}
        />
      )
    },
    {
      name: 'Bars, stacked and horizontal',
      try: 'Three parts in each bar with a 2 px gap between parts. Only the outer end of each bar is rounded. Months run down the side.',
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Where the money went"
          kind="bar"
          stacked
          horizontal
          rows={MONTHS}
          x={{ key: 'month' }}
          y={CAD}
          series={[...SERIES, { key: 'returns', name: 'Returns' }]}
          width={620}
          height={300}
        />
      )
    },
    {
      name: 'Area, stacked',
      try: 'Each area is a light wash of its colour with a 2 px line on top. The value axis starts at 0.',
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Costs and returns"
          kind="area"
          stacked
          rows={MONTHS}
          x={{ key: 'month' }}
          y={CAD}
          series={[
            { key: 'costs', name: 'Costs' },
            { key: 'returns', name: 'Returns' }
          ]}
          width={620}
          height={300}
        />
      )
    },
    {
      name: 'Scatter',
      try: "Dots 8 px across with a ring in the background colour. The pointer finds a dot within 24 px, and the tooltip names only that dot's series.",
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Height against weight and reach"
          kind="scatter"
          rows={HEIGHTS}
          x={{ key: 'height', label: 'Height (cm)' }}
          y={{ label: 'kg or cm' }}
          series={[
            { key: 'weight', name: 'Weight' },
            { key: 'reach', name: 'Reach' }
          ]}
          width={620}
          height={300}
        />
      )
    },
    {
      name: '100,000 points',
      try: 'Both spikes (up near the right, down near the left) are drawn. "100,000 points" is in the lower left corner. Hover stays smooth, and the frame profiler reads ticks 0.00 when the pointer is still.',
      width: 640,
      height: 320,
      stretch: true,
      render: () => (
        <Chart
          label="Load and latency"
          rows={SAMPLES}
          x={{ key: 't', label: 'Sample' }}
          series={[
            { key: 'load', name: 'Load' },
            { key: 'latency', name: 'Latency' }
          ]}
          width={620}
          height={300}
        />
      )
    },
    {
      name: 'Gaps and no data',
      try: 'The top line breaks where March has no value; Right steps over it. The bottom chart says "No data".',
      width: 640,
      height: 420,
      stretch: true,
      render: () => (
        <column gap={12}>
          <Chart
            label="With a gap"
            rows={MONTHS.map((row, at) => (at === 2 ? { ...row, sales: null } : row))}
            x={{ key: 'month' }}
            y={CAD}
            series={[{ key: 'sales', name: 'Sales' }]}
            width={620}
            height={200}
          />
          <Chart label="Empty" rows={[]} x={{ key: 'month' }} series={SERIES} width={620} height={180} />
        </column>
      )
    }
  ]
};
