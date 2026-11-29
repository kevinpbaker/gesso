import { describe, expect, it } from 'vitest';

import {
  bandTimeLabels,
  decimalsIn,
  innerTicks,
  niceTicks,
  numberLabels,
  roomyTicks,
  timeLabels,
  timeTicks
} from './scales';

describe('niceTicks', () => {
  it('steps by 1, 2 or 5 times a power of ten and widens the span to whole steps', () => {
    expect(niceTicks(0, 97, 5)).toEqual({ low: 0, high: 100, step: 20, values: [0, 20, 40, 60, 80, 100] });
    expect(niceTicks(0.3, 2.2, 5).step).toBe(0.5);
    expect(niceTicks(-12, 47, 6).values).toEqual([-20, -10, 0, 10, 20, 30, 40, 50]);
  });

  it('counts its ticks, so float error never reaches a label', () => {
    expect(niceTicks(0, 0.7, 7).values).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
  });

  it('gives a span to a flat or broken range instead of dividing by zero', () => {
    expect(niceTicks(5, 5, 5).values).toEqual([5, 6]);
    expect(niceTicks(Number.NaN, 1, 5).values).toEqual([0, 1]);
  });
});

describe('roomyTicks', () => {
  it('moves an end out one step when the data reaches it, so a crest is not on the frame', () => {
    expect(roomyTicks(3, 100, 5).values).toEqual([0, 20, 40, 60, 80, 100, 120]);
  });

  it('keeps 0 as the floor of a chart that rises from it', () => {
    expect(roomyTicks(0, 97, 5).low).toBe(0);
  });
});

describe('innerTicks', () => {
  it('ends where the data ends, with nice values inside', () => {
    expect(innerTicks(3, 97, 5)).toMatchObject({ low: 3, high: 97, values: [20, 40, 60, 80] });
  });
});

describe('decimalsIn', () => {
  it('reads the decimals from the step, which log10 gets wrong for 0.25', () => {
    expect(decimalsIn(0.25)).toBe(2);
    expect(decimalsIn(2000)).toBe(0);
    expect(decimalsIn(0.1 + 0.2)).toBe(1);
  });
});

describe('numberLabels', () => {
  it('writes decimals by the step, so one axis never mixes 1 and 1.50', () => {
    expect(numberLabels(niceTicks(0, 2, 4), 'en')).toEqual(['0.0', '0.5', '1.0', '1.5', '2.0']);
  });

  it('writes an axis under 10,000 in full and one that reaches it compact', () => {
    expect(numberLabels(niceTicks(0, 8000, 4), 'en')).toEqual(['0', '2,000', '4,000', '6,000', '8,000']);
    expect(numberLabels(niceTicks(0, 60_000, 6), 'en')).toEqual(['0', '10K', '20K', '30K', '40K', '50K', '60K']);
  });

  it('writes an axis in full rather than mix two compact suffixes', () => {
    const labels = numberLabels(
      { low: 0, high: 1_500_000, step: 500_000, values: [0, 500_000, 1_000_000, 1_500_000] },
      'en'
    );
    expect(labels).toEqual(['0', '500,000', '1,000,000', '1,500,000']);
  });

  it('uses the locale’s digits, separators and currency', () => {
    expect(numberLabels(niceTicks(0, 2, 4), 'fr')).toEqual(['0,0', '0,5', '1,0', '1,5', '2,0']);
    expect(numberLabels(niceTicks(0, 8000, 4), 'en', { style: 'currency', currency: 'CAD' })).toEqual([
      'CA$0',
      'CA$2,000',
      'CA$4,000',
      'CA$6,000',
      'CA$8,000'
    ]);
  });

  it('writes a percent axis at the precision of its step', () => {
    expect(numberLabels(niceTicks(0, 0.5, 5), 'en', { style: 'percent' })).toEqual([
      '0%',
      '10%',
      '20%',
      '30%',
      '40%',
      '50%'
    ]);
  });

  it('falls back to plain numbers for a currency code that does not exist', () => {
    expect(numberLabels(niceTicks(0, 2, 2), 'en', { style: 'currency', currency: 'NOPE!' })).toEqual(['0', '1', '2']);
  });
});

describe('timeTicks', () => {
  const day = (iso: string): number => Date.parse(iso);

  it('steps by a calendar month across a year, and names the year on the first tick and on January', () => {
    const ticks = timeTicks(day('2025-11-01'), day('2026-04-01'), 6);
    expect(ticks.unit).toBe('month');
    expect(ticks.every).toBe(1);
    expect(timeLabels(ticks, 'en')).toEqual(['Nov 2025', 'Dec', 'Jan 2026', 'Feb', 'Mar', 'Apr']);
  });

  it('only puts ticks inside the data', () => {
    const ticks = timeTicks(day('2026-01-15'), day('2026-03-20'), 6);
    expect(ticks.values.every(value => value >= day('2026-01-15') && value <= day('2026-03-20'))).toBe(true);
  });

  it('starts weeks on Monday', () => {
    const ticks = timeTicks(day('2026-01-01'), day('2026-02-20'), 8);
    expect(ticks.unit).toBe('week');
    expect(new Date(ticks.values[0]).getUTCDay()).toBe(1);
  });

  it('steps by hours within a day, written as a clock', () => {
    const ticks = timeTicks(day('2026-03-01T00:00:00Z'), day('2026-03-01T12:00:00Z'), 5);
    expect(ticks.unit).toBe('hour');
    expect(timeLabels(ticks, 'en-GB')[0]).toBe('00:00');
  });

  it('steps by whole years over decades', () => {
    const ticks = timeTicks(day('1990-01-01'), day('2026-01-01'), 5);
    expect(ticks.unit).toBe('year');
    expect(ticks.every).toBe(10);
    expect(timeLabels(ticks, 'en')).toEqual(['1990', '2000', '2010', '2020']);
  });

  it('writes month names in the locale', () => {
    const ticks = timeTicks(day('2026-01-01'), day('2026-03-01'), 3);
    expect(timeLabels(ticks, 'fr')).toEqual(['janv. 2026', 'févr.', 'mars']);
  });
});

describe('bandTimeLabels', () => {
  it('writes a bar for each month as a month, with the year on the first and on January', () => {
    const times = Float64Array.from(['2025-12-01', '2026-01-01', '2026-02-01'].map(day => Date.parse(day)));
    expect(bandTimeLabels(times, 'en')).toEqual(['Dec 2025', 'Jan 2026', 'Feb']);
  });

  it('writes other days as days', () => {
    const times = Float64Array.from(['2026-03-02', '2026-03-09'].map(day => Date.parse(day)));
    expect(bandTimeLabels(times, 'en')).toEqual(['Mar 2', 'Mar 9']);
  });
});
