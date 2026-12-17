/**
 * Length values accepted by size and offset properties.
 *
 * A plain number is logical pixels. Anything else is a small tagged
 * object built by the helpers below — never a string to parse — so a
 * typo is a type error, and a malformed value reaching the engine at
 * runtime throws at layout rather than silently becoming zero.
 *
 *   width: 200            // pixels
 *   width: percent(50)    // half of the containing size, when it is
 *                         // definite; behaves as `auto` otherwise
 *   width: percent(100, 32) // the containing size plus 32, CSS's
 *                         // `calc(100% + 32px)`
 *   margin: auto          // or 'auto': main-axis auto margins absorb free space;
 *                         // cross-axis ones centre the item
 *   minWidth: auto        // the default: a flex item's automatic
 *                         // minimum, its min-content size
 */

export interface PercentLength {
  readonly unit: 'percent';
  readonly value: number;
  /** Pixels added once the percentage is resolved. Absent means 0. */
  readonly offset?: number;
}

export interface AutoLength {
  readonly unit: 'auto';
}

/**
 * `'auto'` is the one string a length takes, the same as the `auto`
 * constant: it is what an author coming from CSS writes first
 * (`marginLeft="auto"`), and the engine already reads it as `auto`.
 */
export type UiLength = number | PercentLength | AutoLength | 'auto';

/** A grid track that takes a share of free space, `fr(1)`. */
export interface FrLength {
  readonly unit: 'fr';
  readonly value: number;
}

/** A grid track bounded below and above, `minmax(100, fr(1))`. */
export interface MinMaxTrack {
  readonly unit: 'minmax';
  readonly min: number | PercentLength | AutoLength;
  readonly max: number | PercentLength | AutoLength | FrLength;
}

/**
 * Tracks repeated as many times as fit the grid, CSS's
 * `repeat(auto-fit, …)` and `repeat(auto-fill, …)`: made by
 * `repeat('auto-fit', …)`, counted when the grid is laid out (see
 * `LayoutEngine` `autoRepeated`). `fit` drops the repeated tracks no item
 * is in, and their gaps, so the items share the width; `fill` keeps them.
 */
export interface AutoRepeat {
  readonly unit: 'repeat';
  readonly mode: 'fit' | 'fill';
  readonly sizes: readonly (number | PercentLength | AutoLength | FrLength | MinMaxTrack)[];
}

/** What a grid's `columns` / `rows` arrays hold: at most one `AutoRepeat` among them. */
export type UiTrackSize = number | PercentLength | AutoLength | FrLength | MinMaxTrack | AutoRepeat;

export function fr(value: number): FrLength {
  if (!(value >= 0) || !Number.isFinite(value)) {
    throw new Error(`fr(): expected a non-negative finite number, got ${String(value)}.`);
  }
  return { unit: 'fr', value };
}

export function minmax(min: MinMaxTrack['min'], max: MinMaxTrack['max']): MinMaxTrack {
  return { unit: 'minmax', min, max };
}

/**
 * `repeat(3, fr(1))` → three `fr(1)` tracks; several sizes repeat as a
 * pattern. `repeat('auto-fit', minmax(200, fr(1)))` repeats them as many
 * times as fit the grid's width, as CSS's `repeat(auto-fit, …)` does:
 * each counted at its largest size that is a length, else its smallest
 * (200 there), with the gaps, and at least once.
 */
export function repeat(count: number | 'auto-fit' | 'auto-fill', ...sizes: UiTrackSize[]): UiTrackSize[] {
  if (count === 'auto-fit' || count === 'auto-fill') {
    if (sizes.length === 0) {
      throw new Error(`repeat('${count}'): expected at least one track size.`);
    }
    const fixed = sizes.map(size => {
      if (isAutoRepeat(size)) {
        throw new Error(`repeat('${count}'): an automatic repeat cannot hold another.`);
      }
      if (fixedTrackLength(size) === undefined) {
        throw new Error(
          `repeat('${count}'): each track needs a length to count by, its smallest or its largest (200, percent(), minmax(200, fr(1))), as in CSS.`
        );
      }
      return size;
    });
    return [{ unit: 'repeat', mode: count === 'auto-fit' ? 'fit' : 'fill', sizes: fixed }];
  }
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`repeat(): expected a non-negative integer count, got ${String(count)}.`);
  }
  if (sizes.length === 0) {
    throw new Error('repeat(): expected at least one track size.');
  }
  const tracks: UiTrackSize[] = [];
  for (let i = 0; i < count; i++) {
    tracks.push(...sizes);
  }
  return tracks;
}

export function isFrLength(value: unknown): value is FrLength {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as FrLength).unit === 'fr' &&
    typeof (value as FrLength).value === 'number'
  );
}

export function isMinMaxTrack(value: unknown): value is MinMaxTrack {
  return typeof value === 'object' && value !== null && (value as MinMaxTrack).unit === 'minmax';
}

/**
 * A percentage of the containing size, plus `offset` pixels:
 * `percent(100, 32)` is CSS's `calc(100% + 32px)`, `percent(50, -8)` its
 * `calc(50% - 8px)`. Like any percentage it needs a definite base, and
 * behaves as `auto` without one, offset and all.
 */
export function percent(value: number, offset = 0): PercentLength {
  if (!Number.isFinite(value)) {
    throw new Error(`percent(): expected a finite number, got ${String(value)}.`);
  }
  if (!Number.isFinite(offset)) {
    throw new Error(`percent(): expected a finite offset, got ${String(offset)}.`);
  }
  return offset === 0 ? { unit: 'percent', value } : { unit: 'percent', value, offset };
}

/** A percentage resolved against a definite `base`, its offset added. */
export function percentOf(length: PercentLength, base: number): number {
  return (base * length.value) / 100 + (length.offset ?? 0);
}

export const auto: AutoLength = Object.freeze({ unit: 'auto' });

export function isAutoLength(value: unknown): value is AutoLength | 'auto' {
  return value === 'auto' || (typeof value === 'object' && value !== null && (value as AutoLength).unit === 'auto');
}

export function isPercentLength(value: unknown): value is PercentLength {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as PercentLength).unit === 'percent' &&
    typeof (value as PercentLength).value === 'number'
  );
}

/**
 * Resolves a property value to pixels.
 *
 * Returns `undefined` when the property is unset, `null`, `auto`, or a
 * percentage of an indefinite size — every case the caller treats as
 * "no value". Returns `'auto'` only when `keepAuto` is set, for the
 * properties where auto means something (margins, minimum sizes).
 *
 * Anything else that is not a finite number or a tagged length throws,
 * naming the property: `width: '100%'` must fail loudly, not lay out
 * as if the property were absent.
 */
export function resolveLength(
  value: unknown,
  base: number | undefined,
  property: string,
  keepAuto = false
): number | undefined | 'auto' {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Property '${property}' must be a finite number, got ${String(value)}.`);
    }
    return value;
  }
  if (isAutoLength(value)) {
    return keepAuto ? 'auto' : undefined;
  }
  if (isPercentLength(value)) {
    if (base === undefined || !Number.isFinite(base)) {
      return undefined;
    }
    return percentOf(value, base);
  }
  throw new Error(
    `Property '${property}' has an invalid length ${describe(value)}. Use a number of pixels, percent(n), or auto.`
  );
}

/**
 * Why a value cannot be a length, or undefined when it can: the rules
 * `resolveLength` lays out by, for checking a value when it is written
 * (each length property's `validate`), where the error names the
 * element, rather than when it is laid out, where it would stop the
 * frame and everything else in it.
 */
export function lengthProblem(value: unknown, property: string): string | undefined {
  if (value === undefined || value === null || isAutoLength(value) || isPercentLength(value)) {
    return undefined;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? undefined : `Property '${property}' must be a finite number, got ${String(value)}.`;
  }
  return `Property '${property}' has an invalid length ${describe(value)}. Use a number of pixels, percent(n), or auto.`;
}

function describe(value: unknown): string {
  if (typeof value === 'string') {
    return `'${value}'`;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

export function isAutoRepeat(value: unknown): value is AutoRepeat {
  return typeof value === 'object' && value !== null && (value as { unit?: unknown }).unit === 'repeat';
}

/**
 * The length an automatic repeat counts a track by (CSS Grid §7.2.3.2):
 * its largest size when that is a length, else its smallest; a percent
 * of `available`. Undefined for a track with neither (auto, fr()).
 */
export function fixedTrackLength(size: UiTrackSize, available?: number): number | undefined {
  const length = (value: unknown): number | undefined =>
    typeof value === 'number'
      ? value
      : isPercentLength(value)
        ? available === undefined
          ? 0
          : percentOf(value, available)
        : undefined;
  if (isMinMaxTrack(size)) {
    return length(size.max) ?? length(size.min);
  }
  return length(size);
}
