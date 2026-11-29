import { distinctUntilChanged, map, type Subject } from 'rxjs';

import {
  Box,
  Column,
  defineModifier,
  measurePaintText,
  Paint,
  percent,
  relativeLuminance,
  Row,
  Text,
  themeExtension,
  UiEnvironmentKeys,
  type UiChild,
  type UiNodeRef,
  type UiPaint,
  type UiPointerEvent
} from 'gesso-core';
import {
  computed,
  createComponent,
  i18nFrom,
  input,
  internalState,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import { Button } from './Button';
import {
  chartData,
  endPosition,
  stepPosition,
  type ChartData,
  type ChartKind,
  type ChartPoint,
  type ChartRow,
  type ChartSeries,
  type ChartSpec,
  type ChartXAxis,
  type ChartYAxis
} from './chart/data';
import { chartReaders, describeData, type ChartSay } from './chart/describe';
import {
  activeMarks,
  drawChart,
  layoutChart,
  markAt,
  tooltipFor,
  type ActiveMark,
  type ActiveMarks,
  type ChartInk,
  type ChartLayout,
  type TooltipContent
} from './chart/paint';
import { controlled } from './controlled';
import { DataGrid, type DataGridColumn } from './DataGrid';
import { trackFocus } from './focus';
import { CONTROL_FOCUS_RING, keymap, layoutOf, modifiersOf, type ControlLayoutProps } from './internals';
import { componentMessages, wordsFor } from './messages';
import { chartTokens } from './tokens';

export type {
  ChartKind,
  ChartPoint,
  ChartRow,
  ChartScale,
  ChartSeries,
  ChartSpec,
  ChartXAxis,
  ChartYAxis
} from './chart/data';

export interface ChartProps extends ControlLayoutProps {
  /** Receives the node that holds the points, the one that takes focus. */
  ref?: UiNodeRef;
  /** What the chart shows, in a few words. Its accessible name, and the title drawn above it. */
  label: string;
  /** Draws `label` as a title above the chart. Default true. */
  showTitle?: boolean;
  /** `line` (the default), `area`, `bar` or `scatter`. */
  kind?: ChartKind;
  /** The data, one object per row. A new array is new data; the chart reads it again. */
  rows: readonly ChartRow[];
  /** What places a row along x, and how x is written. */
  x: ChartXAxis;
  /** How values are written, and the span of the value axis. */
  y?: ChartYAxis;
  /** The fields to draw, one series each, in the order of their colours. */
  series: readonly ChartSeries[];
  /** Pile the series up. For `bar` and `area`. Default false. */
  stacked?: boolean;
  /** Bars along the x axis, categories down the side. For `bar`. Default false. */
  horizontal?: boolean;
  /** Draws the legend for two series or more. Default true. */
  legend?: boolean;
  /** The point the pointer or the keyboard is on, with `onActivePointChange`. */
  activePoint?: ChartPoint | null;
  defaultActivePoint?: ChartPoint | null;
  onActivePointChange?: (point: ChartPoint | null) => void;
  /** Shows the rows as a table instead of the chart. */
  showTable?: boolean;
  defaultShowTable?: boolean;
  onShowTableChange?: (show: boolean) => void;
}

/**
 * A line, area, bar or scatter chart of plain rows.
 *
 * ## What it is made of
 *
 * The rows are read once into typed arrays (`chart/data.ts`). A pure
 * layout turns those and the chart's size into pixels and labels
 * (`chart/paint.ts`), and one painted node draws the series. It is
 * made again only when the data, the size, the theme or the language
 * changes. The active point, which is all the pointer and the keyboard
 * change, is marked by small elements over the plot (a hairline, a dot
 * on each series) and a tooltip, so a hover damages a few pixels and
 * never the plot. Nothing animates, so a chart that is not being used
 * costs nothing.
 *
 * ## Reaching it without seeing it
 *
 * The chart is a `group`, named by `label`, and its description says
 * what it shows: the kind, the series, the span of x, and where each
 * series is lowest and highest. Inside it, the plot is a `slider`
 * over the points: the arrow keys move along x and between series, and
 * the slider's value text reads the point out ("Mar 2026, Revenue:
 * $12,400.00, 3 of 12"). The tooltip and every mark are in the
 * slider's presentational subtree, so nothing is read twice. "Show as
 * table" swaps the plot for a read-only `DataGrid` of the same rows,
 * which is the table a screen reader, an agent and a sighted reader
 * can all use.
 *
 * ## Colour
 *
 * Series take the eight colours of `chartTokens` in order, the light
 * list or the dark one by the theme's background, and a series keeps
 * its slot when others are removed if the app gives it one. Text is
 * never in a series colour. Two series or more always have a legend,
 * and two to four lines are also named at their ends.
 */
export function Chart(inputs: Inputs<ChartProps>, ctx: ComponentContext): UiChild {
  const label = inputs.label;
  const kind = input(inputs.kind, 'line');
  const stacked = input(inputs.stacked, false);
  const horizontal = input(inputs.horizontal, false);
  const legend = input(inputs.legend, true);
  const showTitle = input(inputs.showTitle, true).value !== false;

  const i18n = i18nFrom(ctx);
  const say = wordsFor(ctx);
  const sayNow: ChartSay = (id, values) => i18n.lookup(id, values, componentMessages).value;
  const focus = trackFocus(ctx, inputs.ref);

  const active = controlled<ChartPoint | null>({
    component: 'Chart',
    name: 'activePoint',
    source: inputs.activePoint,
    initial: inputs.defaultActivePoint,
    fallback: null,
    onChange: inputs.onActivePointChange
  });
  const table = controlled<boolean>({
    component: 'Chart',
    name: 'showTable',
    source: inputs.showTable,
    initial: inputs.defaultShowTable,
    fallback: false,
    onChange: inputs.onShowTableChange
  });

  const spec = computed<ChartSpec>(() => ({
    kind: kind.value ?? 'line',
    x: inputs.x.value,
    y: inputs.y.value,
    series: inputs.series.value ?? [],
    stacked: stacked.value === true,
    horizontal: horizontal.value === true
  }));
  const data = computed<ChartData>(() => chartData(inputs.rows.value ?? [], spec.value));
  const locale = computed(() => i18n.locale.value);
  const readers = computed(() => chartReaders(data.value, spec.value, locale.value, sayNow));

  const ink = internalState<ChartInk>({ tokens: chartTokens.defaults, dark: false }, 'Chart.ink');
  const holder = ctx.bounds('Chart.plot');
  const size = computed(() => ({ width: Math.round(holder.value.width), height: Math.round(holder.value.height) }), {
    equal: (a, b) => a.width === b.width && a.height === b.height
  });

  const layout = computed<ChartLayout>(() =>
    layoutChart(data.value, spec.value, {
      width: size.value.width,
      height: size.value.height,
      ink: ink.value,
      locale: locale.value,
      say: sayNow,
      legend: legend.value !== false
    })
  );

  // The series picture. Its inputs are the layout, the data and the
  // ink, which is to say it is made again when they change and never
  // because the pointer moved.
  const picture = computed<UiPaint>(() => {
    const drawn = layout.value;
    const rows = data.value;
    const colours = ink.value;
    return {
      draw: (surface, box) => drawChart(surface, drawn, rows, colours, box.scale),
      inputs: [drawn, rows, colours]
    };
  });

  /** The active point, as a position and a series index. */
  const mark = computed<ActiveMark | null>(
    read => {
      const point = read(active.value);
      const current = data.value;
      if (point === null || point === undefined) {
        return null;
      }
      const at = point.row >= 0 && point.row < current.positionOf.length ? current.positionOf[point.row] : -1;
      const series = current.series.findIndex(one => one.key === point.series);
      return at < 0 || series < 0 ? null : { at, series };
    },
    { equal: (a, b) => a === b || (a !== null && b !== null && a.at === b.at && a.series === b.series) }
  );

  const marks = computed<ActiveMarks>(() => activeMarks(layout.value, data.value, ink.value, mark.value));

  const tooltip = computed<TooltipContent | null>(() =>
    tooltipFor(layout.value, data.value, readers.value, mark.value)
  );

  const summary = computed(() => describeData(data.value, spec.value, locale.value, sayNow));

  const readout = computed(() => {
    const on = mark.value;
    const current = data.value;
    if (on === null) {
      return sayNow('gesso.chart.hint');
    }
    const one = current.series[on.series];
    return sayNow('gesso.chart.readout', {
      x: readers.value.x(on.at),
      name: one.name,
      value: readers.value.y(one.ys[on.at]),
      at: on.at + 1,
      count: current.count
    });
  });

  /** Moves the active point to a position and series, as rows the app can read. */
  const moveTo = (at: number, series: number): void => {
    const current = data.value;
    const one = current.series[series];
    if (one === undefined || at < 0 || at >= current.count) {
      return;
    }
    const next: ChartPoint = { series: one.key, row: current.rowOf[at] };
    const held = active.current();
    if (held !== null && held.series === next.series && held.row === next.row) {
      return;
    }
    active.change(next);
  };
  const clear = (): void => {
    if (active.current() !== null) {
      active.change(null);
    }
  };

  const onPointerMove = (event: UiPointerEvent): void => {
    const box = holder.value;
    const found = markAt(layout.value, data.value, ink.value, event.x - box.x, event.y - box.y);
    if (found === null) {
      clear();
    } else {
      moveTo(found.at, found.series);
    }
  };

  /** Where the keyboard starts: the point already active, else the first of the first series with a value. */
  const start = (): ActiveMark | null => {
    const on = mark.value;
    if (on !== null) {
      return on;
    }
    const current = data.value;
    for (let series = 0; series < current.series.length; series++) {
      const at = endPosition(current.series[series], current.count, false);
      if (at >= 0) {
        return { at, series };
      }
    }
    return null;
  };
  const step = (by: number) => (): void => {
    const on = start();
    if (on === null) {
      return;
    }
    if (mark.value === null) {
      moveTo(on.at, on.series);
      return;
    }
    const current = data.value;
    moveTo(stepPosition(current.series[on.series], on.at, by, current.count), on.series);
  };
  const page = (sign: number) => (): void => {
    const count = data.value.count;
    step(sign * Math.max(1, Math.round(count / 10)))();
  };
  const toEnd = (last: boolean) => (): void => {
    const on = start();
    if (on === null) {
      return;
    }
    const current = data.value;
    moveTo(endPosition(current.series[on.series], current.count, last), on.series);
  };
  const switchSeries = (by: number) => (): void => {
    const on = start();
    const current = data.value;
    if (on === null || current.series.length === 0) {
      return;
    }
    const total = current.series.length;
    for (let tried = 1; tried <= total; tried++) {
      const series = (((on.series + by * tried) % total) + total) % total;
      if (Number.isFinite(current.series[series].ys[on.at])) {
        moveTo(on.at, series);
        return;
      }
    }
  };

  const keys = keymap({
    ArrowRight: step(1),
    ArrowLeft: step(-1),
    ArrowUp: switchSeries(-1),
    ArrowDown: switchSeries(1),
    PageUp: page(-1),
    PageDown: page(1),
    Home: toEnd(false),
    End: toEnd(true),
    Escape: clear
  });

  const plot = Box(
    {
      ref: focus.ref,
      position: 'absolute',
      left: 0,
      top: 0,
      width: percent(100),
      height: percent(100),
      focusable: true,
      modifiers: [CONTROL_FOCUS_RING],
      role: 'slider',
      label: say('gesso.chart.explore', { chart: label }),
      valueNow: mark.pipe(map(on => (on === null ? 0 : on.at + 1))),
      valueMin: 0,
      valueMax: data.pipe(map(current => current.count)),
      valueText: readout,
      visible: table.value.pipe(map(show => !show)),
      onPointerMove,
      onPointerLeave: clear,
      onKeyDown: keys
    },
    marks.pipe(
      map(drawn =>
        drawn.crosshair === null && drawn.band === null && drawn.dots.length === 0 ? [] : marksBox(drawn, ink.value)
      )
    ),
    tooltip.pipe(map(content => (content === null ? [] : tooltipBox(content, size.value.width, size.value.height))))
  );

  // The series picture is the plot's sibling, under it, not its child:
  // a pointer move re-places the marks and the tooltip inside the plot,
  // and a picture inside would be re-placed with them and drawn again
  // whole, which made every frame the pointer entered or left the plot
  // a whole one.
  const series = Paint({
    position: 'absolute',
    left: 0,
    top: 0,
    width: percent(100),
    height: percent(100),
    hitTestable: false,
    visible: table.value.pipe(map(show => !show)),
    paint: picture
  });

  const grid = table.value.pipe(
    distinctUntilChanged(),
    map(show => (show ? [tableOf(data, spec, readers, label)] : []))
  );

  const showTableWord = say('gesso.chart.showTable');
  const showChartWord = say('gesso.chart.showChart');
  const header: UiChild[] = [];
  if (showTitle) {
    header.push(
      Text({
        text: label,
        textStyle: 'body',
        fontWeight: 600,
        color: 'text',
        role: 'heading',
        flexGrow: 1,
        flexShrink: 1
      })
    );
  } else {
    header.push(Box({ flexGrow: 1 }));
  }
  header.push(
    createComponent(Button, {
      label: computed(read => (read(table.value) ? showChartWord.value : showTableWord.value)),
      size: 'small',
      variant: 'plain',
      onClick: () => table.change(!table.current())
    })
  );

  return Column(
    {
      width: 480,
      height: 300,
      ...layoutOf(inputs),
      modifiers: modifiersOf(inputs, chartInk(ink)),
      gap: 4,
      role: 'group',
      label,
      description: summary
    },
    Row({ y: 'center', gap: 8 }, ...header),
    Box(
      {
        modifiers: [holder.modifier],
        position: 'relative',
        flexGrow: 1,
        flexShrink: 1,
        minHeight: 0
      },
      series,
      plot,
      grid
    )
  );
}

/**
 * The marks for the active point, as elements: a hairline, a band, and
 * a dot with a ring in the background colour on each series.
 *
 * Held in a box with no size at the plot's corner, so what is added
 * and taken away on a pointer move is the marks themselves, a few
 * pixels each, and never a box the size of the plot.
 */
function marksBox(marks: ActiveMarks, ink: ChartInk): UiChild {
  const ring = ink.tokens.ring;
  // Each mark as a rectangle in the plot's pixels, then all of them
  // inside one box at their bounds: the box reaches no further than
  // the marks, so moving it damages only what they cover.
  const parts: {
    rect: { x: number; y: number; width: number; height: number };
    make: (left: number, top: number) => UiChild;
  }[] = [];
  if (marks.band !== null) {
    const band = marks.band;
    parts.push({
      rect: band,
      make: (left, top) =>
        Box({
          position: 'absolute',
          left,
          top,
          width: band.width,
          height: band.height,
          backgroundColor: 'text',
          opacity: 0.08
        })
    });
  }
  if (marks.crosshair !== null) {
    const line = { ...marks.crosshair, x: Math.round(marks.crosshair.x) - 0.5 };
    parts.push({
      rect: line,
      make: (left, top) =>
        Box({
          position: 'absolute',
          left,
          top,
          width: line.width,
          height: line.height,
          backgroundColor: ink.tokens.label
        })
    });
  }
  for (const dot of marks.dots) {
    const outer = dot.radius + ring;
    parts.push({
      rect: { x: dot.x - outer, y: dot.y - outer, width: outer * 2, height: outer * 2 },
      make: (left, top) =>
        Box(
          {
            position: 'absolute',
            left,
            top,
            width: outer * 2,
            height: outer * 2,
            borderRadius: outer,
            backgroundColor: 'background',
            x: 'center',
            y: 'center'
          },
          Box({ width: dot.radius * 2, height: dot.radius * 2, borderRadius: dot.radius, backgroundColor: dot.color })
        )
    });
  }
  const left = Math.min(...parts.map(part => part.rect.x));
  const top = Math.min(...parts.map(part => part.rect.y));
  const right = Math.max(...parts.map(part => part.rect.x + part.rect.width));
  const bottom = Math.max(...parts.map(part => part.rect.y + part.rect.height));
  return Box(
    { position: 'absolute', left, top, width: right - left, height: bottom - top, hitTestable: false },
    ...parts.map(part => part.make(part.rect.x - left, part.rect.y - top))
  );
}

/** The tooltip, beside its point and kept inside the chart. */
function tooltipBox(content: TooltipContent, width: number, height: number): UiChild {
  const font = { fontSize: 12 };
  const swatch = 8;
  const rowWidth = Math.max(
    measurePaintText(content.title, { fontSize: 12, fontWeight: 600 }),
    ...content.rows.map(
      row =>
        swatch +
        6 +
        measurePaintText(row.value, { fontSize: 12, fontWeight: 600 }) +
        6 +
        measurePaintText(row.name, font)
    )
  );
  const boxWidth = rowWidth + 16;
  const boxHeight = 8 + 16 * (content.rows.length + 1) + 4 * content.rows.length + 8;
  const right = content.x + 12;
  const left = right + boxWidth <= width ? right : Math.max(0, content.x - 12 - boxWidth);
  const top = Math.min(Math.max(0, content.y - boxHeight / 2), Math.max(0, height - boxHeight));
  return Column(
    {
      position: 'absolute',
      left,
      top,
      padding: 8,
      gap: 4,
      borderRadius: 6,
      backgroundColor: 'tooltipBackground',
      hitTestable: false
    },
    Text({
      text: content.title,
      textStyle: 'bodySmall',
      fontWeight: 600,
      color: 'tooltipForeground',
      textWrap: 'none',
      selectable: false
    }),
    ...content.rows.map(row =>
      Row(
        { gap: 6, y: 'center' },
        Box({ width: swatch, height: swatch, borderRadius: 2, backgroundColor: row.color }),
        // Values lead and names follow; both in the tooltip's own ink,
        // never in the series colour.
        Text({
          text: row.value,
          textStyle: 'bodySmall',
          fontWeight: 600,
          color: 'tooltipForeground',
          textWrap: 'none',
          selectable: false
        }),
        Text({
          text: row.name,
          textStyle: 'bodySmall',
          color: 'tooltipForeground',
          textWrap: 'none',
          selectable: false
        })
      )
    )
  );
}

/** The rows as a read-only table, in x order, written as the tooltip writes them. */
function tableOf(
  data: { readonly value: ChartData },
  spec: { readonly value: ChartSpec },
  readers: { readonly value: ReturnType<typeof chartReaders> },
  label: { readonly value: string | undefined }
): UiChild {
  const current = data.value;
  const read = readers.value;
  const columns: DataGridColumn[] = [
    { key: '__x', header: spec.value.x.label ?? spec.value.x.key, width: 140 },
    ...current.series.map(one => ({ key: one.key, header: one.name, width: 120 }))
  ];
  const index = new Map(current.series.map(one => [one.key, one]));
  return Box(
    { position: 'absolute', left: 0, top: 0, width: percent(100), height: percent(100) },
    createComponent(DataGrid, {
      label: label.value ?? '',
      columns,
      rowCount: current.count,
      readOnly: true,
      width: percent(100),
      height: percent(100),
      getValue: (row: number, column: string) => {
        if (column === '__x') {
          return read.x(row);
        }
        const one = index.get(column);
        return one === undefined ? '' : read.y(one.ys[row]);
      }
    })
  );
}

/**
 * Publishes the chart's tokens and whether its theme is dark, from the
 * theme the chart is under, and again when that theme changes.
 *
 * Dark is read from the background, because a theme has no flag for
 * it: a background darker than mid-grey takes the dark series colours.
 */
const chartInkKind = defineModifier<Subject<ChartInk> & { readonly value: ChartInk }>({
  name: 'chartInk',
  attach(host, sink) {
    const publish = (): void => {
      const theme = host.environment(UiEnvironmentKeys.theme);
      const tokens = themeExtension(theme, chartTokens);
      const dark = relativeLuminance(theme.colors.background) < 0.18;
      const held = sink.value;
      if (held.dark === dark && (held.tokens === tokens || chartTokens.equals(held.tokens, tokens))) {
        return;
      }
      sink.next({ tokens, dark });
    };
    publish();
    host.onEnvironment(publish);
  }
});

function chartInk(sink: Subject<ChartInk> & { readonly value: ChartInk }) {
  return chartInkKind(sink);
}
