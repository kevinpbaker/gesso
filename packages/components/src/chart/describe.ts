import { formatMessage, type MessageValues } from 'gesso-framework';

import { componentMessages, type ComponentMessageId } from '../messages';
import { chartData, type ChartData, type ChartRow, type ChartSpec } from './data';
import { allMidnight, numberReadout, safeNumberFormat } from './scales';

/** How a chart writes one x and one value: the same words in the tooltip, the table and the summary. */
export interface ChartReaders {
  /** The x of a position. */
  x(at: number): string;
  /** A value on the value axis; `no value` for NaN. */
  y(value: number): string;
}

/** Says one of the chart's words, in a language. */
export type ChartSay = (id: ComponentMessageId, values?: MessageValues) => string;

/** The built-in English words, or the catalog's words in `locale`. */
export function englishSay(locale: string): ChartSay {
  return (id, values = {}) => formatMessage(componentMessages, id, values, locale);
}

export function chartReaders(
  data: ChartData,
  spec: ChartSpec,
  locale: string,
  say: ChartSay = englishSay(locale)
): ChartReaders {
  const value = numberReadout(locale, spec.y?.format);
  const none = say('gesso.chart.noValue');
  const y = (one: number): string => (Number.isFinite(one) ? value.format(one) : none);
  if (data.scale === 'band') {
    const times = data.bandTimes;
    if (times !== null) {
      const given = spec.x.format as Intl.DateTimeFormatOptions | undefined;
      const format = new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        ...(given ?? (allMidnight(times) ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' }))
      });
      return { x: at => format.format(times[at]), y };
    }
    return { x: at => data.categories[at] ?? '', y };
  }
  if (data.scale === 'time') {
    const given = spec.x.format as Intl.DateTimeFormatOptions | undefined;
    const options: Intl.DateTimeFormatOptions =
      given ?? (allMidnight(data.xs) ? { dateStyle: 'medium' } : { dateStyle: 'medium', timeStyle: 'short' });
    let format: Intl.DateTimeFormat;
    try {
      format = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
    } catch {
      format = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'medium' });
    }
    return { x: at => format.format(data.xs[at]), y };
  }
  const number = safeNumberFormat(locale, (spec.x.format as Intl.NumberFormatOptions | undefined) ?? {});
  return { x: at => number.format(data.xs[at]), y };
}

/**
 * What the chart shows, in sentences: its kind, how many series and
 * points, the span of x, and where each series is lowest and highest.
 *
 * It is the chart's `description`, so a screen reader hears it after
 * the chart's name and `ui_snapshot` gives it to an agent. It is
 * exported because an application can put the same words in its own
 * channel's view, from the app worker, where no component runs.
 * (Calcwright's `plotDescription`, made general.)
 */
export function describeChart(
  rows: readonly ChartRow[],
  spec: ChartSpec,
  options: { readonly locale?: string; readonly say?: ChartSay } = {}
): string {
  const locale = options.locale ?? 'en';
  const data = chartData(rows, spec);
  return describeData(data, spec, locale, options.say ?? englishSay(locale));
}

/** The same, from rows already read. */
export function describeData(
  data: ChartData,
  spec: ChartSpec,
  locale: string,
  say: ChartSay = englishSay(locale)
): string {
  const kind = say('gesso.chart.kind', { kind: data.kind });
  if (data.count === 0) {
    return `${kind}. ${say('gesso.chart.empty')}.`;
  }
  const read = chartReaders(data, spec, locale, say);
  const sentences = [say('gesso.chart.summary', { kind, series: data.series.length, count: data.count })];
  sentences.push(
    say('gesso.chart.span', {
      axis: spec.x.label ?? spec.x.key,
      from: read.x(0),
      to: read.x(data.count - 1)
    })
  );
  for (const one of data.series) {
    if (one.valid === 0) {
      continue;
    }
    sentences.push(
      say('gesso.chart.range', {
        name: one.name,
        min: read.y(one.min),
        minAt: read.x(one.minAt),
        max: read.y(one.max),
        maxAt: read.x(one.maxAt)
      })
    );
  }
  return sentences.join(' ');
}
