/**
 * A chart's rows, read once into the arrays every other part of it
 * works from.
 *
 * Rows are plain objects, so an application charts what it already
 * has: the rows of a channel's view, a query's answer, a grid's data.
 * Reading them is the only pass over the whole data. Everything after
 * it (ticks, thinning, finding the point under the pointer) works on
 * the typed arrays here, and nothing here imports a renderer, so all
 * of it runs in a spec, in a render worker and in an app worker.
 */

/** One row of data: one point on each series. */
export type ChartRow = Readonly<Record<string, unknown>>;

export type ChartKind = 'line' | 'area' | 'bar' | 'scatter';

/** How the x axis places a row: by a number, by a time, or in a slot of its own. */
export type ChartScale = 'linear' | 'time' | 'band';

export interface ChartXAxis {
  /** The field of each row that places it along x. */
  readonly key: string;
  /**
   * `band` gives each row a slot of its own, in the order of the rows.
   * `time` reads numbers as milliseconds, `Date`s, and ISO strings
   * (`2026-03-01`, read as UTC). `linear` reads numbers.
   *
   * Left out: `band` for a bar chart, `time` when the first value is a
   * `Date` or an ISO date, `linear` for a number and `band` for any
   * other text.
   */
  readonly scale?: ChartScale;
  /** The axis's name, drawn under it and used as the table's first header. Default `key`. */
  readonly label?: string;
  /** How x values are written on the axis and in a readout. Number options for `linear`, date options for `time`. */
  readonly format?: Intl.NumberFormatOptions | Intl.DateTimeFormatOptions;
}

export interface ChartYAxis {
  /** The axis's name, drawn above it. */
  readonly label?: string;
  /** How values are written, for example `{ style: 'currency', currency: 'CAD' }`. */
  readonly format?: Intl.NumberFormatOptions;
  /** The span of the axis, instead of the one the data gives. */
  readonly domain?: readonly [number, number];
  /**
   * Whether 0 is on the axis. Default true for `bar` and `area`, whose
   * marks are lengths measured from 0, and false for `line` and
   * `scatter`, whose marks are positions.
   */
  readonly zero?: boolean;
}

export interface ChartSeries {
  /** The field of each row that holds this series' value. */
  readonly key: string;
  /** What the legend, the tooltip and the table call it. */
  readonly name: string;
  /**
   * The colour slot, 0 to 7. Default: the series' place in the list.
   * Give it when series can be filtered out, so the rest keep their
   * colours: colour follows the series, never its place.
   */
  readonly slot?: number;
}

/** What a chart shows, apart from its rows. */
export interface ChartSpec {
  readonly kind?: ChartKind;
  readonly x: ChartXAxis;
  readonly y?: ChartYAxis;
  readonly series: readonly ChartSeries[];
  /** Pile the series up. For `bar` and `area` only. */
  readonly stacked?: boolean;
  /** Bars along the y axis, categories down the side. For `bar` only. */
  readonly horizontal?: boolean;
}

/** A point: a series, and a row of the data. */
export interface ChartPoint {
  readonly series: string;
  readonly row: number;
}

export interface SeriesData {
  readonly key: string;
  readonly name: string;
  readonly slot: number;
  /** The value at each position, NaN where the row has none. */
  readonly ys: Float64Array;
  /** Where each value's mark starts and ends along the value axis: 0 and the value, or its place in a pile. */
  readonly from: Float64Array;
  readonly to: Float64Array;
  /** How many positions have a value. */
  readonly valid: number;
  /** The lowest and highest value, and the positions they are at; -1 with no values. */
  readonly min: number;
  readonly max: number;
  readonly minAt: number;
  readonly maxAt: number;
}

export interface ChartData {
  readonly kind: ChartKind;
  readonly scale: ChartScale;
  readonly stacked: boolean;
  readonly horizontal: boolean;
  /** Positions along x, in order. A row whose x cannot be read is left out. */
  readonly count: number;
  /** The row at each position. */
  readonly rowOf: Int32Array;
  /** The position of each row, -1 for a row left out. */
  readonly positionOf: Int32Array;
  /** The x of each position: a number, a time in ms, or the slot index for `band`. */
  readonly xs: Float64Array;
  /** Each slot's name, for `band`; empty otherwise. */
  readonly categories: readonly string[];
  /**
   * Each slot's time, for a `band` whose values are all dates (a bar
   * for each month); null otherwise. The axis and the readout write
   * these as dates in the locale, not as the ISO text.
   */
  readonly bandTimes: Float64Array | null;
  readonly series: readonly SeriesData[];
  readonly xLow: number;
  readonly xHigh: number;
  readonly yLow: number;
  readonly yHigh: number;
  /** Whether the y span was given rather than read from the data. */
  readonly yGiven: boolean;
}

/** The colour slots a palette has. A ninth series takes slot 0 again only if the app says so. */
export const SERIES_SLOTS = 8;

const ISO_DATE = /^\d{4}-\d{2}(-\d{2})?([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

/** The scale an x axis takes when none is given. */
export function inferScale(kind: ChartKind, rows: readonly ChartRow[], key: string): ChartScale {
  if (kind === 'bar') {
    return 'band';
  }
  for (const row of rows) {
    const value = row[key];
    if (value === null || value === undefined) {
      continue;
    }
    if (value instanceof Date) {
      return 'time';
    }
    if (typeof value === 'number') {
      return 'linear';
    }
    if (typeof value === 'string') {
      return ISO_DATE.test(value) ? 'time' : 'band';
    }
    return 'band';
  }
  return 'linear';
}

/** A time in ms, from a number, a `Date` or an ISO string; NaN for anything else. */
export function timeOf(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'string' && value !== '') {
    // A date with no time is read as UTC by `Date.parse` already; a
    // date and time with no zone would be read as local, so it is
    // pinned to UTC as well and a chart reads the same everywhere.
    const zoned = /[T ]\d/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
    return Date.parse(zoned);
  }
  return Number.NaN;
}

function numberOf(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return Number(value);
  }
  return Number.NaN;
}

/** The rows, read into a chart's arrays. */
export function chartData(rows: readonly ChartRow[], spec: ChartSpec): ChartData {
  const kind = spec.kind ?? 'line';
  const scale = spec.x.scale ?? inferScale(kind, rows, spec.x.key);
  const stacked = spec.stacked === true && (kind === 'bar' || kind === 'area');
  const horizontal = spec.horizontal === true && kind === 'bar';
  const key = spec.x.key;

  // Positions: every row for a band, the rows with a readable x for
  // the rest, sorted by x unless they already are.
  const positionOf = new Int32Array(rows.length).fill(-1);
  let order: number[] = [];
  const raw = new Float64Array(rows.length);
  const categories: string[] = [];
  if (scale === 'band') {
    for (let row = 0; row < rows.length; row++) {
      order.push(row);
      raw[row] = row;
      const value = rows[row][key];
      categories.push(
        value === null || value === undefined
          ? ''
          : value instanceof Date
            ? value.toISOString().slice(0, 10)
            : String(value)
      );
    }
  } else {
    let sorted = true;
    let last = Number.NEGATIVE_INFINITY;
    for (let row = 0; row < rows.length; row++) {
      const x = scale === 'time' ? timeOf(rows[row][key]) : numberOf(rows[row][key]);
      raw[row] = x;
      if (!Number.isFinite(x)) {
        continue;
      }
      if (x < last) {
        sorted = false;
      }
      last = x;
      order.push(row);
    }
    if (!sorted) {
      // Stable, so rows that share an x keep the order they came in.
      order = order
        .map((row, at) => [row, at])
        .sort((a, b) => raw[a[0]] - raw[b[0]] || a[1] - b[1])
        .map(([row]) => row);
    }
  }
  let bandTimes: Float64Array | null = null;
  if (scale === 'band' && rows.length > 0) {
    const times = new Float64Array(rows.length);
    let dated = true;
    for (let row = 0; row < rows.length && dated; row++) {
      const value = rows[row][key];
      times[row] =
        value instanceof Date || (typeof value === 'string' && ISO_DATE.test(value)) ? timeOf(value) : Number.NaN;
      dated = Number.isFinite(times[row]);
    }
    bandTimes = dated ? times : null;
  }
  const count = order.length;
  const rowOf = Int32Array.from(order);
  const xs = new Float64Array(count);
  for (let at = 0; at < count; at++) {
    positionOf[rowOf[at]] = at;
    xs[at] = scale === 'band' ? at : raw[rowOf[at]];
  }

  const up = new Float64Array(count);
  const down = new Float64Array(count);
  const series: SeriesData[] = spec.series.map((one, index) => {
    const ys = new Float64Array(count);
    const from = new Float64Array(count);
    const to = new Float64Array(count);
    let valid = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let minAt = -1;
    let maxAt = -1;
    for (let at = 0; at < count; at++) {
      const y = numberOf(rows[rowOf[at]][one.key]);
      ys[at] = Number.isFinite(y) ? y : Number.NaN;
      if (!Number.isFinite(y)) {
        from[at] = Number.NaN;
        to[at] = Number.NaN;
        continue;
      }
      valid++;
      if (y < min) {
        min = y;
        minAt = at;
      }
      if (y > max) {
        max = y;
        maxAt = at;
      }
      if (stacked) {
        // Positive values pile up from 0 and negative ones down from
        // it, so a pile with a loss in it still reads from its base.
        if (y >= 0) {
          from[at] = up[at];
          up[at] += y;
          to[at] = up[at];
        } else {
          from[at] = down[at];
          down[at] += y;
          to[at] = down[at];
        }
      } else {
        from[at] = 0;
        to[at] = y;
      }
    }
    return {
      key: one.key,
      name: one.name,
      slot: (((one.slot ?? index) % SERIES_SLOTS) + SERIES_SLOTS) % SERIES_SLOTS,
      ys,
      from,
      to,
      valid,
      min: minAt < 0 ? Number.NaN : min,
      max: maxAt < 0 ? Number.NaN : max,
      minAt,
      maxAt
    };
  });

  const xLow = count === 0 ? 0 : scale === 'band' ? 0 : xs[0];
  const xHigh = count === 0 ? 1 : scale === 'band' ? count - 1 : xs[count - 1];

  const given = spec.y?.domain;
  let yLow = Number.POSITIVE_INFINITY;
  let yHigh = Number.NEGATIVE_INFINITY;
  if (given !== undefined && Number.isFinite(given[0]) && Number.isFinite(given[1]) && given[1] > given[0]) {
    yLow = given[0];
    yHigh = given[1];
  } else {
    for (const one of series) {
      for (let at = 0; at < count; at++) {
        const top = stacked ? one.to[at] : one.ys[at];
        if (!Number.isFinite(top)) {
          continue;
        }
        const bottom = stacked ? one.from[at] : top;
        yLow = Math.min(yLow, bottom, top);
        yHigh = Math.max(yHigh, bottom, top);
      }
    }
    if (!Number.isFinite(yLow)) {
      yLow = 0;
      yHigh = 1;
    }
    // Zero is on the axis when the marks are lengths, and left off when
    // they are positions: a bar axis that starts at 98 makes 2% look
    // like ten times as much, and a temperature line forced down to 0
    // is flat. (Gesso Sheets' `valueSpan`.)
    const zero = spec.y?.zero ?? (kind === 'bar' || kind === 'area');
    if (zero) {
      yLow = Math.min(yLow, 0);
      yHigh = Math.max(yHigh, 0);
    }
    if (yLow === yHigh) {
      // A flat series still needs a span. Half its size either side
      // puts it through the middle.
      const pad = yLow === 0 ? 1 : Math.abs(yLow) / 2;
      yLow = zero && yLow >= 0 ? 0 : yLow - pad;
      yHigh = yHigh + pad;
    }
  }

  return {
    kind,
    scale,
    stacked,
    horizontal,
    count,
    rowOf,
    positionOf,
    xs,
    categories,
    bandTimes,
    series,
    xLow,
    xHigh,
    yLow,
    yHigh,
    yGiven: given !== undefined
  };
}

// ---------------------------------------------------------------------------
// Finding positions

/** The position whose x is nearest `x`, by binary search over the sorted xs; -1 with none. */
export function nearestPosition(xs: Float64Array, count: number, x: number): number {
  if (count === 0 || !Number.isFinite(x)) {
    return -1;
  }
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (xs[middle] < x) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  if (low > 0 && Math.abs(xs[low - 1] - x) <= Math.abs(xs[low] - x)) {
    // Ties go to the earlier position, and so do equal xs, so the
    // first of several rows at one x is the one found.
    let at = low - 1;
    while (at > 0 && xs[at - 1] === xs[at]) {
      at--;
    }
    return at;
  }
  return low;
}

/** The first position at or after `x`. */
export function firstAtOrAfter(xs: Float64Array, count: number, x: number): number {
  let low = 0;
  let high = count;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (xs[middle] < x) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** The next position along a series that has a value, `step` positions on; the same position when there is none. */
export function stepPosition(one: SeriesData, from: number, step: number, count: number): number {
  if (count === 0) {
    return -1;
  }
  let at = Math.min(count - 1, Math.max(0, from + step));
  const direction = step >= 0 ? 1 : -1;
  while (at >= 0 && at < count && !Number.isFinite(one.ys[at])) {
    at += direction;
  }
  if (at < 0 || at >= count) {
    return from;
  }
  return at;
}

/** The first or last position of a series that has a value; -1 with none. */
export function endPosition(one: SeriesData, count: number, last: boolean): number {
  if (last) {
    for (let at = count - 1; at >= 0; at--) {
      if (Number.isFinite(one.ys[at])) {
        return at;
      }
    }
    return -1;
  }
  for (let at = 0; at < count; at++) {
    if (Number.isFinite(one.ys[at])) {
      return at;
    }
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Thinning

/**
 * A line's points, thinned to what its pixels can show.
 *
 * Each pixel column keeps the first, the lowest, the highest and the
 * last point that fall in it, in their own order. The lowest and the
 * highest are what make a spike visible, and a spike is usually what
 * the chart was drawn to find; the first and the last join the columns
 * so the line does not jump. Under two points a pixel, nothing is
 * dropped. (Gesso Sheets' `downsample`, by pixel instead of by bucket.)
 *
 * `px` maps a position's x to its pixel, `value` gives the value to
 * keep extremes of. The result is the kept positions, in order, with
 * -1 where the line has a gap (a position with no value).
 */
export function thinLine(
  count: number,
  px: (at: number) => number,
  value: (at: number) => number,
  width: number
): { readonly positions: Int32Array; readonly thinned: boolean } {
  if (count <= Math.max(2, width * 2)) {
    const positions = new Int32Array(count);
    for (let at = 0; at < count; at++) {
      positions[at] = Number.isFinite(value(at)) ? at : -1;
    }
    return { positions, thinned: false };
  }
  const kept: number[] = [];
  let column = Number.NaN;
  let first = -1;
  let low = -1;
  let high = -1;
  let last = -1;
  const flush = (): void => {
    if (first < 0) {
      return;
    }
    const four = [first, low, high, last].filter((at, index, all) => all.indexOf(at) === index).sort((a, b) => a - b);
    kept.push(...four);
    first = -1;
  };
  for (let at = 0; at < count; at++) {
    const y = value(at);
    if (!Number.isFinite(y)) {
      flush();
      if (kept.length > 0 && kept[kept.length - 1] !== -1) {
        kept.push(-1);
      }
      column = Number.NaN;
      continue;
    }
    const here = Math.floor(px(at));
    if (here !== column) {
      flush();
      column = here;
      first = low = high = last = at;
      continue;
    }
    last = at;
    if (y < value(low)) {
      low = at;
    }
    if (y > value(high)) {
      high = at;
    }
  }
  flush();
  return { positions: Int32Array.from(kept), thinned: true };
}

/**
 * A scatter's points, one for each pixel they land on.
 *
 * Points that land on a pixel already drawn add nothing a reader can
 * see, so a hundred thousand points over a few hundred thousand pixels
 * draw as many marks as there are pixels they cover.
 */
export function thinScatter(
  count: number,
  px: (at: number) => number,
  py: (at: number) => number
): { readonly positions: Int32Array; readonly thinned: boolean } {
  const seen = new Set<number>();
  const kept: number[] = [];
  let drawable = 0;
  for (let at = 0; at < count; at++) {
    const x = px(at);
    const y = py(at);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      continue;
    }
    drawable++;
    const cell = Math.round(x) * 65_536 + Math.round(y);
    if (seen.has(cell)) {
      continue;
    }
    seen.add(cell);
    kept.push(at);
  }
  return { positions: Int32Array.from(kept), thinned: kept.length < drawable };
}
