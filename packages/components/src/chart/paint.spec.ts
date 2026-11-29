import { describe, expect, it } from 'vitest';

import { chartTokens } from '../tokens';
import { chartData, type ChartRow, type ChartSpec } from './data';
import { chartReaders, englishSay } from './describe';
import { activeMarks, layoutChart, markAt, tooltipFor, type ChartInk } from './paint';

const LIGHT: ChartInk = { tokens: chartTokens.defaults, dark: false };
const DARK: ChartInk = { tokens: chartTokens.defaults, dark: true };

function laid(rows: readonly ChartRow[], spec: ChartSpec, ink: ChartInk = LIGHT) {
  const data = chartData(rows, spec);
  const layout = layoutChart(data, spec, { width: 600, height: 300, ink, locale: 'en', say: englishSay('en') });
  return { data, layout };
}

const QUARTERS: readonly ChartRow[] = [
  { q: 'Q1', a: 30, b: 20 },
  { q: 'Q2', a: 40, b: -10 },
  { q: 'Q3', a: 25, b: 35 }
];
const TWO = [
  { key: 'a', name: 'A' },
  { key: 'b', name: 'B' }
];

describe('layoutChart', () => {
  it('caps a bar at 24 px and leaves 2 px between bars side by side', () => {
    const { layout } = laid(QUARTERS, { kind: 'bar', x: { key: 'q' }, series: TWO });
    expect(layout.barWidth).toBe(24);
    expect(layout.barOffsets[1] - layout.barOffsets[0]).toBe(24 + 2);
  });

  it('takes the series colours from the light list or the dark one', () => {
    expect(laid(QUARTERS, { x: { key: 'q' }, series: TWO }).layout.colors).toEqual(
      chartTokens.defaults.series.slice(0, 2)
    );
    expect(laid(QUARTERS, { x: { key: 'q' }, series: TWO }, DARK).layout.colors).toEqual(
      chartTokens.defaults.seriesDark.slice(0, 2)
    );
  });

  it('draws a legend for two series and none for one', () => {
    expect(laid(QUARTERS, { x: { key: 'q' }, series: TWO }).layout.legend.map(item => item.name)).toEqual(['A', 'B']);
    expect(laid(QUARTERS, { x: { key: 'q' }, series: TWO.slice(0, 1) }).layout.legend).toEqual([]);
  });

  it('names two to four lines at their ends, and none when two names would touch', () => {
    const apart = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    expect(apart.layout.direct.map(label => label.name).sort()).toEqual(['A', 'B']);
    const close = laid(
      [
        { x: 1, a: 10, b: 10.1 },
        { x: 2, a: 10, b: 10.1 }
      ],
      { x: { key: 'x' }, y: { domain: [0, 100] }, series: TWO }
    );
    expect(close.layout.direct).toEqual([]);
  });

  it('puts the baseline at 0 when 0 is on the axis', () => {
    const { layout } = laid(QUARTERS, { kind: 'bar', x: { key: 'q' }, series: TWO });
    expect(layout.baseline).toBe(layout.across(0));
  });
});

describe('markAt', () => {
  it('finds a bar by its lane when bars stand side by side', () => {
    const { data, layout } = laid(QUARTERS, { kind: 'bar', x: { key: 'q' }, series: TWO });
    const middle = layout.along(1);
    const y = layout.plot.y + layout.plot.height / 2;
    expect(markAt(layout, data, LIGHT, middle + layout.barOffsets[0] + 4, y)).toEqual({ at: 1, series: 0 });
    expect(markAt(layout, data, LIGHT, middle + layout.barOffsets[1] + 4, y)).toEqual({ at: 1, series: 1 });
  });

  it('finds the part of a pile under the pointer', () => {
    const { data, layout } = laid(QUARTERS, { kind: 'bar', stacked: true, x: { key: 'q' }, series: TWO });
    const middle = layout.along(2);
    expect(markAt(layout, data, LIGHT, middle, layout.across(10))).toEqual({ at: 2, series: 0 });
    expect(markAt(layout, data, LIGHT, middle, layout.across(50))).toEqual({ at: 2, series: 1 });
  });

  it('finds a scatter point within 24 px, and nothing farther away', () => {
    const rows = [
      { x: 0, a: 0, b: 10 },
      { x: 10, a: 10, b: 0 }
    ];
    const spec: ChartSpec = { kind: 'scatter', x: { key: 'x' }, series: TWO };
    const { data, layout } = laid(rows, spec);
    const x = layout.along(1);
    const y = layout.across(10);
    expect(markAt(layout, data, LIGHT, x - 10, y + 10)).toEqual({ at: 1, series: 0 });
    expect(markAt(layout, data, LIGHT, x - 30, y + 30)).toBeNull();
  });

  it('snaps a line to the nearest x, and picks the series nearest the pointer there', () => {
    const { data, layout } = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    expect(markAt(layout, data, LIGHT, layout.along(2) - 5, layout.across(34))).toEqual({ at: 2, series: 1 });
  });

  it('finds nothing off the plot', () => {
    const { data, layout } = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    expect(markAt(layout, data, LIGHT, 1, 1)).toBeNull();
  });
});

describe('tooltipFor', () => {
  it('lists every series at the x on a line, and only the point’s own series on a scatter', () => {
    const line = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    const read = chartReaders(line.data, { x: { key: 'q' }, series: TWO }, 'en');
    expect(tooltipFor(line.layout, line.data, read, { at: 0, series: 1 })).toMatchObject({
      title: 'Q1',
      rows: [
        { name: 'A', value: '30', active: false },
        { name: 'B', value: '20', active: true }
      ]
    });
    const spec: ChartSpec = { kind: 'scatter', x: { key: 'q' }, series: TWO };
    const scatter = laid(QUARTERS, spec);
    expect(
      tooltipFor(scatter.layout, scatter.data, chartReaders(scatter.data, spec, 'en'), { at: 0, series: 1 })?.rows
    ).toEqual([expect.objectContaining({ name: 'B' })]);
  });
});

describe('activeMarks', () => {
  it('puts a hairline and a dot on each series for a line', () => {
    const { data, layout } = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    const marks = activeMarks(layout, data, LIGHT, { at: 1, series: 0 });
    expect(marks.crosshair).toMatchObject({ x: layout.along(1), width: 1, height: layout.plot.height });
    expect(marks.dots.map(dot => dot.y)).toEqual([layout.across(40), layout.across(-10)]);
    expect(marks.dots[0].radius).toBe(chartTokens.defaults.markerRadius + 1);
  });

  it('shades the band for bars, with no hairline and no dots', () => {
    const { data, layout } = laid(QUARTERS, { kind: 'bar', x: { key: 'q' }, series: TWO });
    expect(activeMarks(layout, data, LIGHT, { at: 0, series: 0 })).toMatchObject({
      crosshair: null,
      band: { width: layout.slot, height: layout.plot.height },
      dots: []
    });
  });

  it('marks nothing with no active point', () => {
    const { data, layout } = laid(QUARTERS, { x: { key: 'q' }, series: TWO });
    expect(activeMarks(layout, data, LIGHT, null)).toEqual({ crosshair: null, band: null, dots: [] });
  });
});
