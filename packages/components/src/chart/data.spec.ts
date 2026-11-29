import { describe, expect, it } from 'vitest';

import { chartData, inferScale, nearestPosition, thinLine, thinScatter, timeOf, type ChartRow } from './data';
import { describeChart } from './describe';

const MONTHS: readonly ChartRow[] = [
  { month: '2026-01-01', revenue: 120, cost: 80 },
  { month: '2026-02-01', revenue: 90, cost: 85 },
  { month: '2026-03-01', revenue: 150, cost: 70 }
];

describe('chartData', () => {
  it('infers the x scale from the kind and the first value', () => {
    expect(inferScale('line', MONTHS, 'month')).toBe('time');
    expect(inferScale('bar', MONTHS, 'month')).toBe('band');
    expect(inferScale('line', [{ x: 3 }], 'x')).toBe('linear');
    expect(inferScale('line', [{ x: 'Apples' }], 'x')).toBe('band');
    expect(inferScale('scatter', [{ x: new Date(0) }], 'x')).toBe('time');
  });

  it('reads ISO dates as UTC, with or without a clock', () => {
    expect(timeOf('2026-03-01')).toBe(Date.UTC(2026, 2, 1));
    expect(timeOf('2026-03-01T06:30')).toBe(Date.UTC(2026, 2, 1, 6, 30));
    expect(timeOf('2026-03-01T06:30:00+02:00')).toBe(Date.UTC(2026, 2, 1, 4, 30));
  });

  it('sorts rows by x and keeps where each row went', () => {
    const data = chartData(
      [
        { x: 3, y: 30 },
        { x: 1, y: 10 },
        { x: 2, y: 20 },
        { x: 'no', y: 99 }
      ],
      { x: { key: 'x' }, series: [{ key: 'y', name: 'Y' }] }
    );
    expect(Array.from(data.xs)).toEqual([1, 2, 3]);
    expect(Array.from(data.rowOf)).toEqual([1, 2, 0]);
    expect(Array.from(data.positionOf)).toEqual([2, 0, 1, -1]);
    expect(Array.from(data.series[0].ys)).toEqual([10, 20, 30]);
  });

  it('keeps 0 on the axis for bars and areas, and leaves it off for lines', () => {
    const rows = [
      { x: 1, y: 98 },
      { x: 2, y: 100 }
    ];
    const series = [{ key: 'y', name: 'Y' }];
    expect(chartData(rows, { kind: 'line', x: { key: 'x' }, series })).toMatchObject({ yLow: 98, yHigh: 100 });
    expect(chartData(rows, { kind: 'bar', x: { key: 'x' }, series })).toMatchObject({ yLow: 0, yHigh: 100 });
    expect(chartData(rows, { kind: 'line', x: { key: 'x' }, y: { zero: true }, series })).toMatchObject({ yLow: 0 });
  });

  it('piles positive values up and negative values down from 0', () => {
    const data = chartData(
      [
        { q: 'Q1', a: 3, b: 2 },
        { q: 'Q2', a: 4, b: -1 }
      ],
      {
        kind: 'bar',
        stacked: true,
        x: { key: 'q' },
        series: [
          { key: 'a', name: 'A' },
          { key: 'b', name: 'B' }
        ]
      }
    );
    expect(Array.from(data.series[1].from)).toEqual([3, 0]);
    expect(Array.from(data.series[1].to)).toEqual([5, -1]);
    expect([data.yLow, data.yHigh]).toEqual([-1, 5]);
  });

  it('keeps a series in its colour slot when it is given one', () => {
    const data = chartData(MONTHS, {
      x: { key: 'month' },
      series: [{ key: 'cost', name: 'Cost', slot: 1 }]
    });
    expect(data.series[0].slot).toBe(1);
  });

  it('treats a missing value as a gap, not a zero', () => {
    const data = chartData(
      [
        { x: 1, y: 1 },
        { x: 2, y: null },
        { x: 3, y: 3 }
      ],
      { x: { key: 'x' }, series: [{ key: 'y', name: 'Y' }] }
    );
    expect(Number.isNaN(data.series[0].ys[1])).toBe(true);
    expect(data.series[0].valid).toBe(2);
  });
});

describe('nearestPosition', () => {
  const xs = Float64Array.from([0, 10, 20, 20, 30]);

  it('finds the nearest x, and the first of equal ones', () => {
    expect(nearestPosition(xs, 5, 14)).toBe(1);
    expect(nearestPosition(xs, 5, 19)).toBe(2);
    expect(nearestPosition(xs, 5, 99)).toBe(4);
    expect(nearestPosition(xs, 5, -5)).toBe(0);
  });
});

describe('thinLine', () => {
  it('keeps every point when there are fewer than two a pixel', () => {
    const kept = thinLine(
      10,
      at => at,
      at => at,
      100
    );
    expect(kept.thinned).toBe(false);
    expect(kept.positions.length).toBe(10);
  });

  it('keeps each pixel column’s lowest and highest, so a spike survives', () => {
    const count = 100_000;
    const values = new Float64Array(count).fill(1);
    values[54_321] = 500;
    values[12_345] = -500;
    const kept = thinLine(
      count,
      at => (at / count) * 400,
      at => values[at],
      400
    );
    expect(kept.thinned).toBe(true);
    expect(kept.positions.length).toBeLessThanOrEqual(400 * 4);
    expect(Array.from(kept.positions)).toContain(54_321);
    expect(Array.from(kept.positions)).toContain(12_345);
  });

  it('keeps a gap as a gap', () => {
    const values = [1, 2, Number.NaN, 4];
    expect(
      Array.from(
        thinLine(
          4,
          at => at,
          at => values[at],
          100
        ).positions
      )
    ).toEqual([0, 1, -1, 3]);
  });
});

describe('thinScatter', () => {
  it('draws one mark for each pixel the points land on', () => {
    const kept = thinScatter(
      1000,
      at => at % 10,
      () => 5
    );
    expect(kept.positions.length).toBe(10);
    expect(kept.thinned).toBe(true);
  });
});

describe('describeChart', () => {
  it('says the kind, the series, the span of x and where each series peaks', () => {
    const text = describeChart(MONTHS, {
      kind: 'line',
      x: { key: 'month', label: 'Month' },
      y: { format: { style: 'currency', currency: 'CAD' } },
      series: [
        { key: 'revenue', name: 'Revenue' },
        { key: 'cost', name: 'Cost' }
      ]
    });
    expect(text).toBe(
      'Line chart, 2 series, 3 points. Month from Jan 1, 2026 to Mar 1, 2026. ' +
        'Revenue: lowest CA$90.00 at Feb 1, 2026, highest CA$150.00 at Mar 1, 2026. ' +
        'Cost: lowest CA$70.00 at Mar 1, 2026, highest CA$85.00 at Feb 1, 2026.'
    );
  });

  it('says so when there is nothing to show', () => {
    expect(describeChart([], { kind: 'bar', x: { key: 'x' }, series: [{ key: 'y', name: 'Y' }] })).toBe(
      'Bar chart. No data.'
    );
  });

  it('speaks the language it is given', () => {
    const text = describeChart(
      MONTHS,
      { x: { key: 'month' }, series: [{ key: 'revenue', name: 'Revenue' }] },
      { locale: 'fr' }
    );
    expect(text).toContain('1 janv. 2026');
  });
});
