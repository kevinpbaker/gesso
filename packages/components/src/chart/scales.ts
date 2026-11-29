/**
 * The arithmetic of a chart's axes: which values get a tick, and how a
 * tick is written.
 *
 * Nothing here draws. Every decision is a number or a string a spec can
 * assert, which is the rule Gesso Sheets' `Chart.ts` set for the same
 * code: the interesting decisions must not hide inside a paint
 * callback nobody can test. `niceTicks`, `decimalsIn` and the zero rule
 * come from there; the room past a crest comes from Calcwright's
 * `roomyAxis`.
 */

/** An axis's span, widened to whole steps, and the ticks along it. */
export interface Ticks {
  readonly low: number;
  readonly high: number;
  readonly step: number;
  readonly values: readonly number[];
}

/**
 * Round numbers to label an axis with.
 *
 * The step is the smallest of 1, 2, 5 or 10 times a power of ten that
 * gives no more than `want` gaps. The span is then widened out to whole
 * steps, so `want` is a wish: an axis asked for five gaps can get six.
 * Ticks are counted, not added up, so float error does not put
 * 0.30000000000000004 on an axis.
 */
export function niceTicks(low: number, high: number, want: number): Ticks {
  if (!Number.isFinite(low) || !Number.isFinite(high) || want < 1) {
    return { low: 0, high: 1, step: 1, values: [0, 1] };
  }
  if (high <= low) {
    return { low, high: low + 1, step: 1, values: [low, low + 1] };
  }
  const rough = (high - low) / want;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map(one => one * magnitude).find(one => one >= rough * (1 - 1e-9)) ?? 10 * magnitude;
  const first = Math.floor(low / step + 1e-9) * step;
  const last = Math.ceil(high / step - 1e-9) * step;
  const count = Math.round((last - first) / step);
  const values: number[] = [];
  for (let at = 0; at <= count; at++) {
    values.push(roundTo(first + at * step, step));
  }
  return { low: values[0], high: values[values.length - 1], step, values };
}

/**
 * Nice ticks with room past the values, for a value axis.
 *
 * An end that the data reaches, or comes within 2% of the span of,
 * moves out one more step, so a crest is not drawn on the frame. An end
 * at 0 stays, because a chart that rises from 0 shows it as its floor.
 * (Calcwright's `roomyAxis`.)
 */
export function roomyTicks(low: number, high: number, want: number): Ticks {
  const nice = niceTicks(low, high, want);
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) {
    return nice;
  }
  const near = 0.02 * (nice.high - nice.low);
  const below = low !== 0 && low - nice.low < near ? 1 : 0;
  const above = high !== 0 && nice.high - high < near ? 1 : 0;
  if (below === 0 && above === 0) {
    return nice;
  }
  const first = Math.round(nice.low / nice.step) - below;
  const last = Math.round(nice.high / nice.step) + above;
  const values: number[] = [];
  for (let at = first; at <= last; at++) {
    values.push(roundTo(at * nice.step, nice.step));
  }
  return { low: values[0], high: values[values.length - 1], step: nice.step, values };
}

/**
 * Ticks for an axis that ends where the data ends: the nice values
 * inside `low`..`high`, with the span left as it is. An x axis is read
 * by position, so it is not widened past the first and last point.
 */
export function innerTicks(low: number, high: number, want: number): Ticks {
  if (!(high > low)) {
    return { low, high, step: 1, values: Number.isFinite(low) ? [low] : [] };
  }
  const nice = niceTicks(low, high, want);
  const epsilon = nice.step * 1e-9;
  return {
    low,
    high,
    step: nice.step,
    values: nice.values.filter(value => value >= low - epsilon && value <= high + epsilon)
  };
}

/** The decimals a step needs, from its text: 0.25 needs two, which `log10` gets wrong. */
export function decimalsIn(step: number): number {
  const size = Math.abs(step);
  if (!Number.isFinite(size) || size === 0) {
    return 0;
  }
  const text = String(Number(size.toPrecision(12)));
  const dot = text.indexOf('.');
  if (dot >= 0) {
    return Math.min(6, text.length - dot - 1);
  }
  return text.includes('e-') ? 6 : 0;
}

function roundTo(value: number, step: number): number {
  const rounded = Number(value.toFixed(Math.min(10, decimalsIn(step) + 1)));
  return Object.is(rounded, -0) ? 0 : rounded;
}

// ---------------------------------------------------------------------------
// Time

/** The units a time axis steps in. Calendar units (`month`, `year`) are counted in UTC. */
export type TimeUnit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

export interface TimeTicks extends Ticks {
  readonly unit: TimeUnit;
  /** How many units one step is. */
  readonly every: number;
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const LENGTH: Readonly<Record<TimeUnit, number>> = {
  second: SECOND,
  minute: MINUTE,
  hour: HOUR,
  day: DAY,
  week: 7 * DAY,
  month: 30.44 * DAY,
  year: 365.25 * DAY
};

/** The steps a time axis can take, shortest first: the ones a clock and a calendar are read in. */
const LADDER: readonly (readonly [TimeUnit, number])[] = [
  ['second', 1],
  ['second', 5],
  ['second', 15],
  ['second', 30],
  ['minute', 1],
  ['minute', 5],
  ['minute', 15],
  ['minute', 30],
  ['hour', 1],
  ['hour', 3],
  ['hour', 6],
  ['hour', 12],
  ['day', 1],
  ['day', 2],
  ['week', 1],
  ['month', 1],
  ['month', 3],
  ['month', 6],
  ['year', 1]
];

/** 1970-01-05, the first Monday after the epoch, in days. Weeks start on it. */
const FIRST_MONDAY = 4;

/**
 * Ticks for a time axis, in milliseconds since the epoch.
 *
 * The step is the first on the ladder that gives no more than `want`
 * gaps. Past a year a step, it is a nice number of years. Ticks fall on
 * UTC boundaries (midnight, the first of a month, Monday for weeks) and
 * only inside `low`..`high`: the axis ends where the data ends.
 */
export function timeTicks(low: number, high: number, want: number): TimeTicks {
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) {
    return { low, high, step: DAY, unit: 'day', every: 1, values: Number.isFinite(low) ? [low] : [] };
  }
  const span = high - low;
  const goal = Math.max(1, want);
  const rung = LADDER.find(([unit, every]) => span / (LENGTH[unit] * every) <= goal);
  let unit: TimeUnit;
  let every: number;
  if (rung === undefined) {
    unit = 'year';
    const years = niceTicks(0, span / LENGTH.year, goal).step;
    every = Math.max(1, Math.round(years));
  } else {
    [unit, every] = rung;
  }
  const values: number[] = [];
  if (unit === 'month' || unit === 'year') {
    const start = new Date(low);
    let year = start.getUTCFullYear();
    let month = unit === 'year' ? 0 : start.getUTCMonth();
    if (unit === 'year') {
      year = Math.floor(year / every) * every;
    } else {
      month = Math.floor(month / every) * every;
    }
    for (let guard = 0; guard < 10_000; guard++) {
      const at = Date.UTC(year, month, 1);
      if (at > high) {
        break;
      }
      if (at >= low) {
        values.push(at);
      }
      if (unit === 'year') {
        year += every;
      } else {
        month += every;
      }
    }
  } else {
    const size = LENGTH[unit] * every;
    const offset = unit === 'week' ? FIRST_MONDAY * DAY : 0;
    let at = Math.ceil((low - offset) / size) * size + offset;
    for (let guard = 0; at <= high && guard < 10_000; guard++, at += size) {
      values.push(at);
    }
  }
  return { low, high, step: LENGTH[unit] * every, unit, every, values };
}

/** How a time tick is written, by the unit the axis steps in. */
export function timeTickFormat(unit: TimeUnit, withYear: boolean): Intl.DateTimeFormatOptions {
  switch (unit) {
    case 'year':
      return { year: 'numeric', timeZone: 'UTC' };
    case 'month':
      return withYear ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { month: 'short', timeZone: 'UTC' };
    case 'week':
    case 'day':
      return { month: 'short', day: 'numeric', timeZone: 'UTC' };
    case 'hour':
    case 'minute':
      return { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' };
    case 'second':
      return { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' };
  }
}

/**
 * The labels of a time axis.
 *
 * A month axis names the year on its first tick and on each January,
 * so "Jan 2026, Feb, Mar" reads as one year without the year on every
 * tick. `format` replaces all of that.
 */
export function timeLabels(ticks: TimeTicks, locale: string, format?: Intl.DateTimeFormatOptions): string[] {
  if (format !== undefined) {
    const one = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...format });
    return ticks.values.map(value => one.format(value));
  }
  const plain = new Intl.DateTimeFormat(locale, timeTickFormat(ticks.unit, false));
  if (ticks.unit !== 'month') {
    return ticks.values.map(value => plain.format(value));
  }
  const dated = new Intl.DateTimeFormat(locale, timeTickFormat('month', true));
  return ticks.values.map((value, at) =>
    at === 0 || new Date(value).getUTCMonth() === 0 ? dated.format(value) : plain.format(value)
  );
}

/**
 * The names of a band axis whose slots are dates: months as months
 * (the year on the first and on each January), other days as days.
 */
export function bandTimeLabels(times: Float64Array, locale: string, format?: Intl.DateTimeFormatOptions): string[] {
  const values = Array.from(times);
  if (format !== undefined) {
    const one = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...format });
    return values.map(value => one.format(value));
  }
  const months = values.every(value => new Date(value).getUTCDate() === 1 && value % 86_400_000 === 0);
  if (months) {
    return timeLabels(
      { low: values[0], high: values[values.length - 1], step: 0, unit: 'month', every: 1, values },
      locale
    );
  }
  const days = new Intl.DateTimeFormat(locale, timeTickFormat('day', false));
  return values.map(value => days.format(value));
}

/** Whether every time is a UTC midnight, so a readout can leave the clock out. */
export function allMidnight(times: ArrayLike<number>): boolean {
  for (let at = 0; at < times.length; at++) {
    const time = times[at];
    if (Number.isFinite(time) && time % DAY !== 0) {
      return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Numbers

/** Where an axis turns compact: dataviz's rule, in full under 10,000. */
const COMPACT_FROM = 10_000;

/**
 * The labels of a number axis, in the locale's digits and separators.
 *
 * The decimals come from the step, not from each value, so an axis
 * never mixes `1` with `1.50`. An axis that reaches 10,000 is written
 * compact (`10K`, `20K`), with one suffix for the whole axis: where
 * the locale's compact form would mix two (`500K` beside `1.5M`), the
 * axis is written in full instead. `format` carries a style the data
 * has, such as a currency or a percentage.
 */
export function numberLabels(ticks: Ticks, locale: string, format: Intl.NumberFormatOptions = {}): string[] {
  const percent = format.style === 'percent';
  const step = percent ? Number((ticks.step * 100).toPrecision(12)) : ticks.step;
  const reach = Math.max(...ticks.values.map(value => Math.abs(value)), 0) * (percent ? 100 : 1);
  if (reach >= COMPACT_FROM && format.notation === undefined) {
    const scale = 10 ** (3 * Math.floor(Math.log10(reach) / 3));
    const digits = decimalsIn(step / scale);
    const compact = safeNumberFormat(locale, {
      ...format,
      notation: 'compact',
      compactDisplay: 'short',
      minimumFractionDigits: 0,
      maximumFractionDigits: digits
    });
    const suffixes = new Set<string>();
    const labels = ticks.values.map(value => {
      if (value !== 0) {
        suffixes.add(
          compact
            .formatToParts(value)
            .filter(part => part.type === 'compact')
            .map(part => part.value)
            .join('')
        );
      }
      return compact.format(value);
    });
    if (suffixes.size <= 1) {
      return labels;
    }
  }
  const digits = decimalsIn(step);
  const full = safeNumberFormat(locale, { ...format, minimumFractionDigits: digits, maximumFractionDigits: digits });
  return ticks.values.map(value => full.format(value));
}

/** How one value is read out in a tooltip or a table: the data's own format, at its own precision. */
export function numberReadout(locale: string, format: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  return safeNumberFormat(locale, format);
}

/**
 * An `Intl.NumberFormat`, falling back to the plain one when the
 * options are not valid for the locale (a misspelled currency code),
 * because an axis with plain numbers beats a chart that throws.
 */
export function safeNumberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, options);
  } catch {
    try {
      return new Intl.NumberFormat(locale);
    } catch {
      return new Intl.NumberFormat('en');
    }
  }
}
