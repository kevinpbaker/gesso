import { measurePaintText, type PaintSurface } from 'gesso-core';

import type { ChartTokens } from '../tokens';
import {
  firstAtOrAfter,
  nearestPosition,
  thinLine,
  thinScatter,
  type ChartData,
  type ChartSpec,
  type SeriesData
} from './data';
import type { ChartReaders, ChartSay } from './describe';
import { bandTimeLabels, innerTicks, numberLabels, roomyTicks, timeLabels, timeTicks, type Ticks } from './scales';

/**
 * Where everything in a chart goes, and the strokes that put it there.
 *
 * `layoutChart` turns the data and a size into pixels and strings: the
 * plot's rectangle, each tick's place and label, the legend, and the
 * points each line keeps after thinning. It is a pure function, so a
 * spec asserts the numbers. `drawChart` turns a layout into strokes
 * and decides nothing, which is Gesso Sheets'
 * `ChartPaint.ts` rule: the paint callback is the part that cannot be
 * asserted, so it is kept thin.
 *
 * A layout is made when the data, the size, the theme or the language
 * changes, and at no other time. The series picture is made from it on
 * the same changes. The pointer and the keyboard only move the active
 * point, whose marks `activeMarks` places as small elements, so a hover
 * never draws a hundred thousand points again.
 */

/** The colours a chart is drawn in, resolved for the theme it is under. */
export interface ChartInk {
  readonly tokens: ChartTokens;
  readonly dark: boolean;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface TickMark {
  /** Along its axis, in the chart's pixels. */
  readonly px: number;
  readonly label: string;
}

export interface LegendItem {
  readonly x: number;
  readonly y: number;
  readonly name: string;
  readonly color: string;
}

export interface DirectLabel {
  readonly x: number;
  readonly y: number;
  readonly name: string;
}

export interface ChartLayout {
  readonly width: number;
  readonly height: number;
  readonly plot: Rect;
  /** The message drawn instead of marks when there is nothing to draw, else null. */
  readonly empty: string | null;
  readonly horizontal: boolean;
  /** A band's size along the category axis, in pixels; 0 for a linear or time axis. */
  readonly slot: number;
  /** Each series' colour. */
  readonly colors: readonly string[];
  readonly valueTicks: readonly (TickMark & { readonly value: number })[];
  readonly categoryTicks: readonly TickMark[];
  /** Where 0, or the axis's low end when 0 is not on it, is along the value axis. */
  readonly baseline: number;
  readonly valueTitle: string | null;
  readonly categoryTitle: string | null;
  readonly legend: readonly LegendItem[];
  readonly direct: readonly DirectLabel[];
  /** "100,000 points" when the marks were thinned, else null. */
  readonly note: string | null;
  /** The positions each line, area or scatter series draws, -1 for a gap. */
  readonly marks: readonly Int32Array[];
  /** A bar's thickness, and where each series' bar starts from a band's middle. */
  readonly barWidth: number;
  readonly barOffsets: readonly number[];
  /** A position's place along the category axis: its x, or its band's middle. */
  along(at: number): number;
  /** A value's place along the value axis. */
  across(value: number): number;
}

export interface ChartLayoutOptions {
  readonly width: number;
  readonly height: number;
  readonly ink: ChartInk;
  readonly locale: string;
  readonly say: ChartSay;
  /** Draw the legend for two series or more. Default true. */
  readonly legend?: boolean;
}

const PAD = 8;
const LEGEND_ROW = 18;
const SWATCH = 10;
const TITLE_ROW = 16;
const TICK_ROW = 18;
/** Room a tick label wants beside the next one, so labels never touch. */
const LABEL_GAP = 12;
/** A value tick for every 40 px or so, a category tick for every 90. */
const VALUE_SPACING = 40;
const CATEGORY_SPACING = 90;
const MAX_CATEGORY_GUTTER = 140;
const MAX_DIRECT_GUTTER = 120;

/** The colour a series is drawn in. */
export function seriesColor(ink: ChartInk, one: SeriesData): string {
  const list = ink.dark ? ink.tokens.seriesDark : ink.tokens.series;
  return list[one.slot % list.length] ?? '#888888';
}

/** The value a mark of a series reaches at a position: its top in a pile, else the value. */
export function topOf(data: ChartData, one: SeriesData, at: number): number {
  return data.stacked ? one.to[at] : one.ys[at];
}

export function layoutChart(data: ChartData, spec: ChartSpec, options: ChartLayoutOptions): ChartLayout {
  const { width, height, ink, locale, say } = options;
  const tokens = ink.tokens;
  const font = { fontSize: tokens.fontSize };
  const measure = (text: string): number => measurePaintText(text, font);
  const colors = data.series.map(one => seriesColor(ink, one));
  const horizontal = data.horizontal;

  // The legend, along the top, wrapping onto a second row if it must.
  const legend: LegendItem[] = [];
  let top = PAD;
  if (options.legend !== false && data.series.length >= 2) {
    let x = 0;
    let row = 0;
    data.series.forEach((one, index) => {
      const size = SWATCH + 6 + measure(one.name) + 16;
      if (x > 0 && x + size > width) {
        x = 0;
        row++;
      }
      legend.push({ x, y: top + row * LEGEND_ROW, name: one.name, color: colors[index] });
      x += size;
    });
    top += (row + 1) * LEGEND_ROW + 4;
  }

  const valueTitle = spec.y?.label ?? null;
  const categoryTitle = spec.x.label ?? null;
  if (valueTitle !== null && !horizontal) {
    top += TITLE_ROW;
  }
  let bottom = PAD + TICK_ROW;
  if ((categoryTitle !== null && !horizontal) || (valueTitle !== null && horizontal)) {
    bottom += TITLE_ROW;
  }
  if (categoryTitle !== null && horizontal) {
    top += TITLE_ROW;
  }

  // The value ticks decide the left gutter of an upright chart, so they
  // are chosen first, from the height the plot will have.
  const valueLength = horizontal ? Math.max(1, width - 2 * PAD) : Math.max(1, height - top - bottom);
  const valueWant = Math.max(2, Math.floor(valueLength / (horizontal ? CATEGORY_SPACING : VALUE_SPACING)));
  const ticks: Ticks = data.yGiven
    ? innerTicks(data.yLow, data.yHigh, valueWant)
    : roomyTicks(data.yLow, data.yHigh, valueWant);
  const valueLabels = numberLabels(ticks, locale, spec.y?.format);
  const names =
    data.bandTimes === null
      ? data.categories
      : bandTimeLabels(data.bandTimes, locale, spec.x.format as Intl.DateTimeFormatOptions | undefined);

  let left: number;
  if (horizontal) {
    const widest = Math.max(0, ...names.map(measure));
    // The labels end 6 px before the plot, and a label as wide as the gutter allows is not cut.
    left = Math.min(MAX_CATEGORY_GUTTER, widest) + PAD + 6;
  } else {
    left = Math.max(16, ...valueLabels.map(measure)) + PAD;
  }

  // Names at the end of each line, for two to four lines: identity
  // beside the mark as well as in the legend.
  const directable =
    (data.kind === 'line' || data.kind === 'area') && data.series.length >= 2 && data.series.length <= 4;
  const directWidth = directable
    ? Math.min(MAX_DIRECT_GUTTER, Math.max(...data.series.map(one => measure(one.name))))
    : 0;
  // A horizontal chart's last value label is centred on the plot's
  // right edge, so half of it needs room past the plot.
  const lastLabel = horizontal && valueLabels.length > 0 ? measure(valueLabels[valueLabels.length - 1]) / 2 + 4 : 0;
  const right = directable ? directWidth + PAD + 6 : Math.max(PAD * 2, lastLabel);

  const plot: Rect = {
    x: left,
    y: top,
    width: Math.max(0, width - left - right),
    height: Math.max(0, height - top - bottom)
  };

  const nothing =
    data.count === 0 || data.series.every(one => one.valid === 0)
      ? say('gesso.chart.empty')
      : plot.width < 16 || plot.height < 16
        ? ''
        : null;

  // The value axis.
  const valueSpan = ticks.high - ticks.low || 1;
  const across = horizontal
    ? (value: number): number => plot.x + ((value - ticks.low) / valueSpan) * plot.width
    : (value: number): number => plot.y + plot.height - ((value - ticks.low) / valueSpan) * plot.height;
  const valueTicks = ticks.values.map((value, index) => ({ value, px: across(value), label: valueLabels[index] }));
  const baseline = across(Math.min(Math.max(0, ticks.low), ticks.high));

  // The category axis.
  const length = horizontal ? plot.height : plot.width;
  const start = horizontal ? plot.y : plot.x;
  let slot = 0;
  let along: (at: number) => number;
  let categoryTicks: TickMark[] = [];
  if (data.scale === 'band') {
    slot = length / Math.max(1, data.count);
    along = at => start + (at + 0.5) * slot;
    const widest = Math.max(1, ...names.map(measure));
    const room = horizontal ? tokens.fontSize + 6 : widest + LABEL_GAP;
    const every = Math.max(1, Math.ceil(data.count / Math.max(1, Math.floor(length / room))));
    for (let at = 0; at < data.count; at += every) {
      categoryTicks.push({ px: along(at), label: names[at] });
    }
  } else {
    const span = data.xHigh - data.xLow;
    along = span > 0 ? at => start + ((data.xs[at] - data.xLow) / span) * length : () => start + length / 2;
    const place = (value: number): number =>
      span > 0 ? start + ((value - data.xLow) / span) * length : start + length / 2;
    for (let want = Math.max(2, Math.floor(length / CATEGORY_SPACING)); want >= 1; want--) {
      let labels: string[];
      let values: readonly number[];
      if (data.scale === 'time') {
        const time = timeTicks(data.xLow, data.xHigh, want);
        values = time.values;
        labels = timeLabels(time, locale, spec.x.format as Intl.DateTimeFormatOptions | undefined);
      } else {
        const inner = innerTicks(data.xLow, data.xHigh, want);
        values = inner.values;
        labels = numberLabels(inner, locale, spec.x.format as Intl.NumberFormatOptions | undefined);
      }
      categoryTicks = values.map((value, index) => ({ px: place(value), label: labels[index] }));
      if (want === 1 || !overlaps(categoryTicks, measure)) {
        break;
      }
    }
  }

  // Bars: at most 24 px, a 2 px gap between neighbours, the group
  // centred in its band with a fifth of the band left as air.
  const lanes = data.kind === 'bar' && !data.stacked ? Math.max(1, data.series.length) : 1;
  const room = slot * 0.8;
  const barWidth = Math.max(1, Math.min(tokens.barMaxWidth, (room - tokens.gap * (lanes - 1)) / lanes));
  const group = lanes * barWidth + tokens.gap * (lanes - 1);
  const barOffsets = data.series.map((_, index) =>
    lanes === 1 ? -barWidth / 2 : -group / 2 + index * (barWidth + tokens.gap)
  );

  // The points each mark keeps.
  let thinned = false;
  const marks: Int32Array[] = data.series.map(one => {
    if (data.kind === 'bar') {
      return new Int32Array(0);
    }
    if (data.kind === 'scatter') {
      const kept = thinScatter(data.count, along, at =>
        Number.isFinite(one.ys[at]) ? across(one.ys[at]) : Number.NaN
      );
      thinned ||= kept.thinned;
      return kept.positions;
    }
    const kept = thinLine(data.count, along, at => topOf(data, one, at), Math.max(1, plot.width));
    thinned ||= kept.thinned;
    return kept.positions;
  });

  // Direct labels go only where they can be read: if two would touch,
  // none is drawn, and the legend and the tooltip carry the names.
  let direct: DirectLabel[] = [];
  if (directable && nothing === null) {
    direct = data.series
      .map(one => {
        let at = data.count - 1;
        while (at >= 0 && !Number.isFinite(topOf(data, one, at))) {
          at--;
        }
        return at < 0 ? null : { x: plot.x + plot.width + 6, y: across(topOf(data, one, at)), name: one.name };
      })
      .filter((label): label is DirectLabel => label !== null)
      .sort((a, b) => a.y - b.y);
    for (let at = 1; at < direct.length; at++) {
      if (direct[at].y - direct[at - 1].y < tokens.fontSize + 2) {
        direct = [];
        break;
      }
    }
  }

  return {
    width,
    height,
    plot,
    empty: nothing,
    horizontal,
    slot,
    colors,
    valueTicks,
    categoryTicks,
    baseline,
    valueTitle,
    categoryTitle,
    legend,
    direct,
    note: thinned ? say('gesso.chart.points', { count: data.count }) : null,
    marks,
    barWidth,
    barOffsets,
    along,
    across
  };
}

function overlaps(ticks: readonly TickMark[], measure: (text: string) => number): boolean {
  for (let at = 1; at < ticks.length; at++) {
    const gap = ticks[at].px - ticks[at - 1].px;
    if (gap < (measure(ticks[at].label) + measure(ticks[at - 1].label)) / 2 + LABEL_GAP) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Drawing

/** The series picture: gridlines, axes, labels, marks, legend. */
export function drawChart(
  surface: PaintSurface,
  layout: ChartLayout,
  data: ChartData,
  ink: ChartInk,
  scale: number
): void {
  const tokens = ink.tokens;
  const font = { fontSize: tokens.fontSize };
  const hairline = 1 / Math.max(1, scale);
  const { plot, horizontal } = layout;

  drawLegend(surface, layout, tokens);

  if (layout.empty !== null) {
    if (layout.empty !== '') {
      surface.fillColor(tokens.label);
      surface.text(layout.empty, layout.width / 2, layout.height / 2, { fontSize: 13, align: 'center' });
    }
    return;
  }

  // Gridlines on the value axis only, hairline and recessive: a value
  // is read by following it across to its mark.
  surface.save();
  surface.lineWidth(hairline);
  surface.strokeColor(tokens.grid);
  for (const tick of layout.valueTicks) {
    surface.beginPath();
    if (horizontal) {
      surface.moveTo(tick.px, plot.y);
      surface.lineTo(tick.px, plot.y + plot.height);
    } else {
      surface.moveTo(plot.x, tick.px);
      surface.lineTo(plot.x + plot.width, tick.px);
    }
    surface.stroke();
  }
  // The baseline, which bars grow from and a reader measures from.
  surface.strokeColor(tokens.axis);
  surface.beginPath();
  if (horizontal) {
    surface.moveTo(layout.baseline, plot.y);
    surface.lineTo(layout.baseline, plot.y + plot.height);
  } else {
    surface.moveTo(plot.x, layout.baseline);
    surface.lineTo(plot.x + plot.width, layout.baseline);
  }
  surface.stroke();
  surface.restore();

  // Tick labels, in the muted text colour, never a series colour.
  surface.fillColor(tokens.label);
  for (const tick of layout.valueTicks) {
    if (horizontal) {
      surface.text(tick.label, tick.px, plot.y + plot.height + 14, { ...font, align: 'center' });
    } else {
      surface.text(tick.label, plot.x - 6, tick.px + 4, { ...font, align: 'right' });
    }
  }
  for (const tick of layout.categoryTicks) {
    if (horizontal) {
      surface.text(clip(tick.label, plot.x - 7, font), plot.x - 6, tick.px + 4, { ...font, align: 'right' });
    } else {
      surface.text(tick.label, tick.px, plot.y + plot.height + 14, { ...font, align: 'center' });
    }
  }
  const titleFont = { ...font, fontWeight: 600 };
  if (layout.valueTitle !== null) {
    if (horizontal) {
      surface.text(layout.valueTitle, plot.x + plot.width, plot.y + plot.height + 30, { ...titleFont, align: 'right' });
    } else {
      surface.text(layout.valueTitle, 0, plot.y - 8, { ...titleFont, align: 'left' });
    }
  }
  if (layout.categoryTitle !== null) {
    if (horizontal) {
      surface.text(layout.categoryTitle, 0, plot.y - 8, { ...titleFont, align: 'left' });
    } else {
      surface.text(layout.categoryTitle, plot.x + plot.width, plot.y + plot.height + 30, {
        ...titleFont,
        align: 'right'
      });
    }
  }

  switch (data.kind) {
    case 'bar':
      drawBars(surface, layout, data, tokens);
      break;
    case 'scatter':
      drawScatter(surface, layout, data, ink);
      break;
    case 'area':
      drawAreas(surface, layout, data, tokens);
      drawLines(surface, layout, data, tokens);
      break;
    default:
      drawLines(surface, layout, data, tokens);
  }

  surface.fillColor(tokens.label);
  for (const label of layout.direct) {
    surface.text(label.name, label.x, label.y + 4, { ...font, align: 'left' });
  }
  if (layout.note !== null) {
    // Lower left, under the value axis's labels, where no axis title goes.
    surface.text(layout.note, 0, layout.height - 4, { fontSize: tokens.fontSize - 1, align: 'left' });
  }
}

function drawLegend(surface: PaintSurface, layout: ChartLayout, tokens: ChartTokens): void {
  for (const item of layout.legend) {
    surface.fillColor(item.color);
    surface.beginPath();
    surface.roundRect(item.x, item.y + 2, SWATCH, SWATCH, 2);
    surface.fill();
    surface.fillColor(tokens.label);
    surface.text(item.name, item.x + SWATCH + 6, item.y + SWATCH + 1, { fontSize: tokens.fontSize + 1 });
  }
}

/** A label cut with an ellipsis to fit `room`. */
function clip(text: string, room: number, font: { fontSize: number }): string {
  if (measurePaintText(text, font) <= room) {
    return text;
  }
  let end = text.length;
  while (end > 1 && measurePaintText(`${text.slice(0, end)}…`, font) > room) {
    end--;
  }
  return `${text.slice(0, end)}…`;
}

function drawLines(surface: PaintSurface, layout: ChartLayout, data: ChartData, tokens: ChartTokens): void {
  surface.save();
  surface.lineWidth(tokens.lineWidth);
  surface.lineJoin('round');
  surface.lineCap('round');
  data.series.forEach((one, index) => {
    const marks = layout.marks[index];
    surface.strokeColor(layout.colors[index]);
    surface.beginPath();
    let open = false;
    let alone = -1;
    for (let at = 0; at < marks.length; at++) {
      const position = marks[at];
      if (position < 0) {
        open = false;
        continue;
      }
      const x = layout.along(position);
      const y = layout.across(topOf(data, one, position));
      if (open) {
        surface.lineTo(x, y);
        alone = -1;
      } else {
        surface.moveTo(x, y);
        open = true;
        alone = position;
      }
      // A point with no neighbour on either side is a dot, not a line
      // of no length.
      const next = marks[at + 1];
      if (alone >= 0 && (next === undefined || next < 0)) {
        surface.stroke();
        surface.fillColor(layout.colors[index]);
        surface.beginPath();
        surface.arc(x, y, tokens.markerRadius, 0, Math.PI * 2);
        surface.fill();
        surface.beginPath();
        open = false;
      }
    }
    surface.stroke();
  });
  surface.restore();
}

function drawAreas(surface: PaintSurface, layout: ChartLayout, data: ChartData, tokens: ChartTokens): void {
  surface.save();
  surface.alpha(tokens.areaOpacity);
  data.series.forEach((one, index) => {
    const marks = layout.marks[index];
    surface.fillColor(layout.colors[index]);
    let run: number[] = [];
    const close = (): void => {
      if (run.length < 2) {
        run = [];
        return;
      }
      surface.beginPath();
      surface.moveTo(layout.along(run[0]), layout.across(topOf(data, one, run[0])));
      for (const position of run) {
        surface.lineTo(layout.along(position), layout.across(topOf(data, one, position)));
      }
      for (let at = run.length - 1; at >= 0; at--) {
        const position = run[at];
        const floor = data.stacked ? layout.across(one.from[position]) : layout.baseline;
        surface.lineTo(layout.along(position), floor);
      }
      surface.closePath();
      surface.fill();
      run = [];
    };
    for (const position of marks) {
      if (position < 0) {
        close();
      } else {
        run.push(position);
      }
    }
    close();
  });
  surface.restore();
}

function drawScatter(surface: PaintSurface, layout: ChartLayout, data: ChartData, ink: ChartInk): void {
  const tokens = ink.tokens;
  const total = layout.marks.reduce((sum, marks) => sum + marks.length, 0);
  // The surface ring keeps overlapping dots apart. Past a few thousand
  // dots it is paint nobody can see, so it is left off.
  const ring = total <= 5000;
  data.series.forEach((one, index) => {
    for (const position of layout.marks[index]) {
      const x = layout.along(position);
      const y = layout.across(one.ys[position]);
      if (ring) {
        surface.fillColor('background');
        surface.beginPath();
        surface.arc(x, y, tokens.markerRadius + tokens.ring, 0, Math.PI * 2);
        surface.fill();
      }
      surface.fillColor(layout.colors[index]);
      surface.beginPath();
      surface.arc(x, y, tokens.markerRadius, 0, Math.PI * 2);
      surface.fill();
    }
  });
}

function drawBars(surface: PaintSurface, layout: ChartLayout, data: ChartData, tokens: ChartTokens): void {
  const gap = data.stacked ? tokens.gap : 0;
  // In a pile only the outermost part has a rounded end: the end of the data.
  const outer = new Int32Array(data.count).fill(-1);
  const under = new Int32Array(data.count).fill(-1);
  if (data.stacked) {
    data.series.forEach((one, index) => {
      for (let at = 0; at < data.count; at++) {
        if (one.ys[at] > 0) {
          outer[at] = index;
        } else if (one.ys[at] < 0) {
          under[at] = index;
        }
      }
    });
  }
  data.series.forEach((one, index) => {
    surface.fillColor(layout.colors[index]);
    for (let at = 0; at < data.count; at++) {
      const value = one.ys[at];
      if (!Number.isFinite(value) || value === 0) {
        continue;
      }
      const middle = layout.along(at);
      const from = layout.across(data.stacked ? one.from[at] : 0);
      let to = layout.across(data.stacked ? one.to[at] : value);
      // The 2 px gap between the parts of a pile, taken from each
      // part's far end, so every part keeps its base.
      const sign = Math.sign(to - from);
      if (data.stacked && Math.abs(to - from) > gap) {
        to -= sign * gap;
      } else if (data.stacked) {
        continue;
      }
      const rounded = !data.stacked || (value > 0 ? outer[at] === index : under[at] === index);
      const start = middle + layout.barOffsets[index];
      const radius = rounded ? Math.min(tokens.barRadius, layout.barWidth / 2, Math.abs(to - from)) : 0;
      if (layout.horizontal) {
        bar(
          surface,
          Math.min(from, to),
          start,
          Math.abs(to - from),
          layout.barWidth,
          radius,
          to > from ? 'right' : 'left'
        );
      } else {
        bar(
          surface,
          start,
          Math.min(from, to),
          layout.barWidth,
          Math.abs(to - from),
          radius,
          to < from ? 'top' : 'bottom'
        );
      }
    }
  });
}

/** A bar with its data end rounded and its base square. */
function bar(
  surface: PaintSurface,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  end: 'top' | 'bottom' | 'left' | 'right'
): void {
  surface.beginPath();
  if (r <= 0) {
    surface.rect(x, y, w, h);
    surface.fill();
    return;
  }
  const half = Math.PI / 2;
  switch (end) {
    case 'top':
      surface.moveTo(x, y + h);
      surface.lineTo(x, y + r);
      surface.arc(x + r, y + r, r, Math.PI, Math.PI + half);
      surface.lineTo(x + w - r, y);
      surface.arc(x + w - r, y + r, r, -half, 0);
      surface.lineTo(x + w, y + h);
      break;
    case 'bottom':
      surface.moveTo(x, y);
      surface.lineTo(x + w, y);
      surface.lineTo(x + w, y + h - r);
      surface.arc(x + w - r, y + h - r, r, 0, half);
      surface.lineTo(x + r, y + h);
      surface.arc(x + r, y + h - r, r, half, Math.PI);
      break;
    case 'right':
      surface.moveTo(x, y);
      surface.lineTo(x + w - r, y);
      surface.arc(x + w - r, y + r, r, -half, 0);
      surface.lineTo(x + w, y + h - r);
      surface.arc(x + w - r, y + h - r, r, 0, half);
      surface.lineTo(x, y + h);
      break;
    case 'left':
      surface.moveTo(x + w, y);
      surface.lineTo(x + w, y + h);
      surface.lineTo(x + r, y + h);
      surface.arc(x + r, y + h - r, r, half, Math.PI);
      surface.lineTo(x, y + r);
      surface.arc(x + r, y + r, r, Math.PI, Math.PI + half);
      break;
  }
  surface.closePath();
  surface.fill();
}

// ---------------------------------------------------------------------------
// The active point

/** A position and a series, by index: what the pointer or the keyboard is on. */
export interface ActiveMark {
  readonly at: number;
  readonly series: number;
}

/** A dot over the active point: its middle, its radius, and its series' colour. */
export interface ActiveDot {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: string;
}

/** What marks the active point: a crosshair on a line or an area, a band on bars, and a dot on each series. */
export interface ActiveMarks {
  readonly crosshair: Rect | null;
  readonly band: Rect | null;
  readonly dots: readonly ActiveDot[];
}

const NO_MARKS: ActiveMarks = { crosshair: null, band: null, dots: [] };

/**
 * Where the marks for the active point go, in the chart's pixels.
 *
 * They are drawn as small elements, not as a second picture over the
 * plot. A picture the size of the plot that changed on every pointer
 * move was damage over most of the surface, so every hover frame was
 * drawn whole. A line a pixel wide and a few dots are damage a few
 * pixels wide, where they were and where they are.
 */
export function activeMarks(
  layout: ChartLayout,
  data: ChartData,
  ink: ChartInk,
  active: ActiveMark | null
): ActiveMarks {
  if (active === null || layout.empty !== null || active.at < 0 || active.at >= data.count) {
    return NO_MARKS;
  }
  const tokens = ink.tokens;
  const { plot } = layout;
  const middle = layout.along(active.at);
  if (data.kind === 'bar') {
    return {
      crosshair: null,
      band: layout.horizontal
        ? { x: plot.x, y: middle - layout.slot / 2, width: plot.width, height: layout.slot }
        : { x: middle - layout.slot / 2, y: plot.y, width: layout.slot, height: plot.height },
      dots: []
    };
  }
  const shown = data.kind === 'scatter' ? [active.series] : data.series.map((_, index) => index);
  const dots: ActiveDot[] = [];
  for (const index of shown) {
    const one = data.series[index];
    if (one === undefined) {
      continue;
    }
    const value = data.kind === 'scatter' ? one.ys[active.at] : topOf(data, one, active.at);
    if (!Number.isFinite(value)) {
      continue;
    }
    dots.push({
      x: middle,
      y: layout.across(value),
      radius: tokens.markerRadius + (index === active.series ? 1 : 0),
      color: layout.colors[index]
    });
  }
  return {
    crosshair: data.kind === 'scatter' ? null : { x: middle, y: plot.y, width: 1, height: plot.height },
    band: null,
    dots
  };
}

/**
 * The point under the pointer, in the chart's pixels; null off the plot.
 *
 * A line or an area snaps to the nearest x, so a reader aims at a
 * date and never at a 2 px line. A bar is found by its band, and by
 * its lane when bars stand side by side. A scatter point is found when
 * the pointer is within `hitRadius` of it.
 */
export function markAt(layout: ChartLayout, data: ChartData, ink: ChartInk, x: number, y: number): ActiveMark | null {
  const { plot } = layout;
  if (layout.empty !== null || data.count === 0) {
    return null;
  }
  const reach = data.kind === 'scatter' ? ink.tokens.hitRadius : 0;
  if (x < plot.x - reach || x > plot.x + plot.width + reach || y < plot.y - reach || y > plot.y + plot.height + reach) {
    return null;
  }
  const alongPointer = layout.horizontal ? y : x;
  const acrossPointer = layout.horizontal ? x : y;

  if (data.kind === 'scatter') {
    const r = ink.tokens.hitRadius;
    const span = data.xHigh - data.xLow;
    const length = plot.width;
    const valueAt = (px: number): number => (span > 0 ? data.xLow + ((px - plot.x) / length) * span : data.xLow);
    let from =
      data.scale === 'band'
        ? Math.max(0, Math.floor((x - r - plot.x) / Math.max(1e-9, layout.slot)))
        : firstAtOrAfter(data.xs, data.count, valueAt(x - r));
    from = Math.max(0, from);
    let best: ActiveMark | null = null;
    let bestDistance = r * r;
    for (let at = from; at < data.count; at++) {
      const px = layout.along(at);
      if (px > x + r) {
        break;
      }
      for (let index = 0; index < data.series.length; index++) {
        const value = data.series[index].ys[at];
        if (!Number.isFinite(value)) {
          continue;
        }
        const dx = px - x;
        const dy = layout.across(value) - y;
        const distance = dx * dx + dy * dy;
        if (distance <= bestDistance) {
          bestDistance = distance;
          best = { at, series: index };
        }
      }
    }
    return best;
  }

  let at: number;
  if (data.scale === 'band') {
    const start = layout.horizontal ? plot.y : plot.x;
    at = Math.min(data.count - 1, Math.max(0, Math.floor((alongPointer - start) / Math.max(1e-9, layout.slot))));
  } else {
    const span = data.xHigh - data.xLow;
    const value = span > 0 ? data.xLow + ((x - plot.x) / plot.width) * span : data.xLow;
    at = nearestPosition(data.xs, data.count, value);
  }
  if (at < 0) {
    return null;
  }

  if (data.kind === 'bar' && !data.stacked && data.series.length > 1) {
    const middle = layout.along(at);
    let lane = -1;
    let nearest = Number.POSITIVE_INFINITY;
    data.series.forEach((_, index) => {
      const centre = middle + layout.barOffsets[index] + layout.barWidth / 2;
      const distance = Math.abs(alongPointer - centre);
      if (distance < nearest) {
        nearest = distance;
        lane = index;
      }
    });
    return { at, series: lane };
  }

  if (data.kind === 'bar' && data.stacked) {
    // The part of the pile under the pointer, else its top.
    let top = -1;
    for (let index = 0; index < data.series.length; index++) {
      const one = data.series[index];
      if (!Number.isFinite(one.ys[at])) {
        continue;
      }
      const a = layout.across(one.from[at]);
      const b = layout.across(one.to[at]);
      if (acrossPointer >= Math.min(a, b) && acrossPointer <= Math.max(a, b)) {
        return { at, series: index };
      }
      if (one.ys[at] > 0) {
        top = index;
      }
    }
    return { at, series: Math.max(0, top) };
  }

  // A line or an area: the series nearest the pointer at that x.
  let series = 0;
  let nearest = Number.POSITIVE_INFINITY;
  data.series.forEach((one, index) => {
    const value = topOf(data, one, at);
    if (!Number.isFinite(value)) {
      return;
    }
    const distance = Math.abs(layout.across(value) - acrossPointer);
    if (distance < nearest) {
      nearest = distance;
      series = index;
    }
  });
  return { at, series };
}

/** What the tooltip says, and where its point is. */
export interface TooltipContent {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly rows: readonly {
    readonly color: string;
    readonly value: string;
    readonly name: string;
    readonly active: boolean;
  }[];
}

/**
 * The tooltip for the active point: the x, then every series at that x
 * (only the point's own series on a scatter), value first, name after,
 * each beside a swatch of its colour.
 */
export function tooltipFor(
  layout: ChartLayout,
  data: ChartData,
  read: ChartReaders,
  active: ActiveMark | null
): TooltipContent | null {
  if (active === null || layout.empty !== null || active.at < 0 || active.at >= data.count) {
    return null;
  }
  const one = data.series[active.series];
  if (one === undefined) {
    return null;
  }
  const shown = data.kind === 'scatter' ? [active.series] : data.series.map((_, index) => index);
  const rows = shown.map(index => ({
    color: layout.colors[index],
    value: read.y(data.series[index].ys[active.at]),
    name: data.series[index].name,
    active: index === active.series
  }));
  const middle = layout.along(active.at);
  const value =
    data.kind === 'bar' ? (data.stacked ? one.to[active.at] : one.ys[active.at]) : topOf(data, one, active.at);
  const across = Number.isFinite(value) ? layout.across(value) : layout.horizontal ? layout.plot.x : layout.plot.y;
  return {
    x: layout.horizontal ? across : middle,
    y: layout.horizontal ? middle : across,
    title: read.x(active.at),
    rows
  };
}
