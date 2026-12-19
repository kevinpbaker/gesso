---
description: 'Draw line, area, bar and scatter charts of plain rows with Chart: theme colours, a tooltip, keyboard access to every point, a table view, and 100,000 points at a time.'
---

# Chart

`Chart` draws a line, an area, bars or a scatter from the rows your
application already has. Name the field for the x axis and a field for
each series. The chart picks the ticks, draws in the theme's colours,
and makes every point reachable by pointer, keyboard and screen reader.

<LiveExample id="chart" height="420" />

<<< @/src/examples/ChartExample.tsx#chart

Point at the line for a month's sales. Tab to the plot and use the
arrows to walk the months. Switch to Bar and each month gets a band of
its own. Show as table puts the same rows in a table.

## Rows, the x axis and the series

`rows` are plain objects. `x.key` names the field that places a row
along the x axis, and each series' `key` names a field to draw. A new
`rows` array is new data, and the chart reads it again.

When `x.scale` is not given, the chart chooses it. A bar chart uses
`band`, one slot per row in the order of the rows. A `Date`, or an ISO
date such as `2026-03-01`, uses `time`. A number uses `linear`, and
other text uses `band`. Times are read and drawn in UTC, so a chart
shows the same months in every time zone.

A value that is not a number (`null`, missing, or text) is a gap: a
line breaks there, and a gap is never drawn as 0.

## The kinds

`kind` is `'line'`, `'area'`, `'bar'` or `'scatter'`. Bars and areas
take `stacked`, and bars take `horizontal`. Zero is on the value axis of
a bar or an area chart, because their marks are lengths from 0; a line
or a scatter leaves 0 off, because their marks are positions. Set
`y.zero` to change this.

The value axis uses round steps of 1, 2 or 5 times a power of ten, and
writes its labels in the locale of the [I18n](/guide/translating) the
chart is under, compact from 10,000 (`10K`, `20K`). A time axis steps from
seconds up to years, and a month axis writes the year on its first tick
and on each January.

## Colour

The series take the eight colours of `chartTokens`, with a light list
and a dark list. Give a series a `slot` and it keeps its colour when
other series are removed. Text is never drawn in a series colour: a
swatch beside the name shows which series it is. A chart of two series
or more has a legend unless `legend` is `false`. To change the colours or the marks, give a
theme a `chartTokens` group, as for any
[restyled component](/components/restyling).

## Props

| Prop                                         | Type                                     | Default        |
| -------------------------------------------- | ---------------------------------------- | -------------- |
| `label`                                      | `string`, required                       |                |
| `rows`                                       | `readonly ChartRow[]`, required          |                |
| `x`                                          | `ChartXAxis`, required                   |                |
| `series`                                     | `readonly ChartSeries[]`, required       |                |
| `kind`                                       | `'line' \| 'area' \| 'bar' \| 'scatter'` | `'line'`       |
| `y`                                          | `ChartYAxis`                             | `{}`           |
| `stacked`                                    | `boolean`, for `bar` and `area`          | `false`        |
| `horizontal`                                 | `boolean`, for `bar`                     | `false`        |
| `legend`                                     | `boolean`                                | `true`         |
| `showTitle`                                  | `boolean`                                | `true`         |
| `activePoint`, `defaultActivePoint`          | `ChartPoint \| null`                     | `null`         |
| `onActivePointChange`                        | `(point: ChartPoint \| null) => void`    |                |
| `showTable`, `defaultShowTable`              | `boolean`                                | `false`        |
| `onShowTableChange`                          | `(show: boolean) => void`                |                |
| `width`, `height` and the other layout props | as every control                         | `480` by `300` |

Every prop takes a value or a cell. The full list is in the
[API reference](/reference/api). `activePoint` is controlled in the
usual way: pass it with `onActivePointChange` to own it, or
`defaultActivePoint` to let the chart own it. The same is true of
`showTable`.

### `ChartXAxis`

| Field    | What it does                                                                      |
| -------- | --------------------------------------------------------------------------------- |
| `key`    | The field of each row that places it along x                                      |
| `scale`  | `'linear'`, `'time'` or `'band'`. See below                                       |
| `label`  | The axis's name, drawn under it. The table's first header. Default `key`          |
| `format` | `Intl` options for writing x: number options for `linear`, date options for dates |

### `ChartYAxis`

| Field    | What it does                                                                                    |
| -------- | ----------------------------------------------------------------------------------------------- |
| `label`  | The axis's name, drawn above it                                                                 |
| `format` | `Intl.NumberFormatOptions` for values, for example `{ style: 'currency', currency: 'CAD' }`     |
| `domain` | `[low, high]`, to set the span instead of reading it from the data                              |
| `zero`   | Whether 0 is on the axis. Default `true` for `bar` and `area`, `false` for `line` and `scatter` |

### `ChartSeries`

| Field  | What it does                                                    |
| ------ | --------------------------------------------------------------- |
| `key`  | The field of each row that holds this series' value             |
| `name` | What the legend, the tooltip and the table call it              |
| `slot` | The colour slot, 0 to 7. Default: the series' place in the list |

A `ChartPoint` is `{ series, row }`: a series' `key` and the index of
the row in `rows`, so the application can look the row up however the
chart sorted it.

## Pointer and keyboard

On a line or an area, the pointer finds the nearest x, and a dot marks
each series there. On bars, the band under the pointer is shaded. On a
scatter, the pointer finds the nearest point within 24 pixels. One
tooltip shows the x and each series' value.

The plot is one tab stop. The first arrow press goes to the first point
of the first series, and the keyboard shows the same marks and tooltip
as the pointer.

| Key                | Does                                                       |
| ------------------ | ---------------------------------------------------------- |
| Right, Left        | The next or the previous point of the series, over any gap |
| Down, Up           | The next or the previous series at the same x              |
| Page Down, Page Up | A tenth of the points forward or back                      |
| Home, End          | The first or the last point of the series                  |
| Escape             | Clears the point                                           |

## What a screen reader hears

| What             | Value                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| The chart        | `group`, named by `label`                                                                               |
| Its description  | What it shows: the kind, the series, the span of x, and each series' lowest and highest value and where |
| The title        | `heading`, when `showTitle` is on                                                                       |
| The plot         | `slider`, named "`label`: data points"                                                                  |
| The plot's value | `valueNow` is the active point's place, 1 to the number of points; 0 with none                          |
| The plot's text  | `valueText` reads the point out: "Oct 1, 2025, Sales: $7,589, 2 of 12"                                  |
| The table toggle | A `button`, "Show as table" or "Show as chart"                                                          |
| The table        | A read-only [DataGrid](/components/data-grid), role `grid`, named by `label`                            |

The chart is a `group` whose description says what an image would show.
The plot is a `slider`, because that is what it is to a keyboard: one
stop, with arrow keys that move through a known range. A screen reader
reads `valueText` each time the point moves.

The table view is the same data as text: a read-only, virtual
[DataGrid](/components/data-grid), so 100,000 rows cost one screen of
them. `describeChart(rows, spec, { locale })` writes the same
description in the application worker, for an
[agent's channel](/structure/agents-and-mcp).

## Large series and small widths

The chart reads its rows once, into typed arrays. A line or an area
keeps at most four points per pixel column (the first, the lowest, the
highest and the last), so a spike stays visible. A chart that drops
points says so in its lower left corner, for example "100,000 points".
The tooltip, the keyboard and the table use every point. A hover redraws
only the marks over the plot, not the series.

The chart fills the width it is given; at 340 pixels a band axis leaves
out every second or third name rather than overlapping them. Without a
width it is 480 by 300.

## When to use something else

- One value in a known range: [Meter](/components/meter) or
  [ProgressBar](/components/progress-bar).
- The exact figures, to read or edit: [DataTable](/components/data-table)
  or [DataGrid](/components/data-grid).

## Next

[Tabs](/components/tabs) begins the Navigation components: one screen
cut into a few views.
