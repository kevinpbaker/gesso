/**
 * Formatters for the sample world, built on `Intl`.
 *
 * Every one is pure: none reads the clock, and the one that needs the
 * present takes it as `now`, which a worker gets from `stillNow()`. So a
 * still reads the same on every run.
 *
 * Two choices keep the output the same on every machine. Times are shown
 * in UTC, which is the clock the sample world is written in, so a reader
 * in Auckland and a spec in CI see the same "12:00 PM". And the locale is
 * fixed at `en-US`: Juniper prices in dollars, and its short month names
 * ("Sep") have stayed put across ICU releases where `en-GB`'s have not.
 */

const LOCALE = 'en-US';
const TIME_ZONE = 'UTC';

const MONEY = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD' });
const MONEY_COMPACT = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1
});
const COMPACT = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 1 });
const WHOLE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const DATE = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeZone: TIME_ZONE });
const SHORT_DATE = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric', timeZone: TIME_ZONE });
const MONTH = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: TIME_ZONE });
const WEEKDAY = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: TIME_ZONE });
const TIME = new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Newer ICU puts a narrow no-break space before "AM" and "PM". It looks
 * like a space and is not one, so a spec that writes "12:00 PM" would
 * fail on one Node and pass on the next.
 */
function plainSpaces(text: string): string {
  return text.replace(/[\u202f\u00a0]/g, ' ');
}

/** `4800` cents as "$48.00". Prices are whole cents everywhere, so sums never drift. */
export function formatMoney(cents: number): string {
  return MONEY.format(cents / 100);
}

/** `1240000` cents as "$12.4K", for a chart axis or a stat tile with no room for cents. */
export function formatMoneyCompact(cents: number): string {
  return MONEY_COMPACT.format(cents / 100);
}

/** `1240` as "1.2K". */
export function formatCompact(value: number): string {
  return COMPACT.format(value);
}

/** `0.423` as "42%", or "42.3%" with `digits` of 1. Takes a ratio, as a chart computes it. */
export function formatPercent(ratio: number, digits = 0): string {
  return new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: digits }).format(ratio);
}

/** An instant as "Sep 1, 2026". */
export function formatDate(at: number): string {
  return DATE.format(at);
}

/** An instant as "Sep 1", for a list where the year goes without saying. */
export function formatShortDate(at: number): string {
  return SHORT_DATE.format(at);
}

/** An instant's month as "Sep", for a chart's axis. */
export function formatMonth(at: number): string {
  return MONTH.format(at);
}

/** An instant's day of the week as "Tue", for a class timetable. */
export function formatWeekday(at: number): string {
  return WEEKDAY.format(at);
}

/** An instant as "6:00 PM". */
export function formatTime(at: number): string {
  return plainSpaces(TIME.format(at));
}

/**
 * How long ago `at` was, seen from `now`: "just now", "14 min ago",
 * "2 h ago", "3 d ago". A week or more shows the date instead, because
 * "23 d ago" makes a reader count. The future reads "in 2 h".
 */
export function formatRelative(at: number, now: number): string {
  const gap = now - at;
  const size = Math.abs(gap);
  if (size >= 7 * DAY) {
    return formatShortDate(at);
  }
  const amount =
    size < MINUTE
      ? undefined
      : size < HOUR
        ? `${WHOLE.format(Math.floor(size / MINUTE))} min`
        : size < DAY
          ? `${WHOLE.format(Math.floor(size / HOUR))} h`
          : `${WHOLE.format(Math.floor(size / DAY))} d`;
  if (amount === undefined) {
    return 'just now';
  }
  return gap >= 0 ? `${amount} ago` : `in ${amount}`;
}
