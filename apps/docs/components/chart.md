---
description: 'Chart: line, area, bar and scatter charts of plain rows, with a tooltip, keyboard access to every point, a table view and 100,000 points at a time.'
---

# Chart

A chart of plain rows: a line, an area, bars or a scatter. Give it
the rows your app already has, name the field for the x axis and one
field for each series. The chart reads the rows, picks the ticks,
draws in the theme's colours, and makes every point reachable by
pointer, by keyboard, by screen reader and by an agent.

<LiveExample id="chart" height="420" />

<<< @/src/examples/ChartExample.tsx#chart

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

Every prop takes a value or a cell. A new `rows` array is new data,
and the chart reads it again.

### `ChartXAxis`

| Field    | What it does                                                                      |
| -------- | --------------------------------------------------------------------------------- |
| `key`    | The field of each row that places it along x                                      |
| `scale`  | `'linear'`, `'time'` or `'band'`. See below                                       |
| `label`  | The axis's name, drawn under it. The table's first header. Default `key`          |
| `format` | `Intl` options for writing x: number options for `linear`, date options for dates |

When `scale` is not given, the chart chooses it:

- `bar` uses `band`: each row gets a slot of its own, in the order of the rows.
- A `Date`, or an ISO date such as `2026-03-01`, uses `time`.
- A number uses `linear`.
- Other text uses `band`.

Times are read and drawn in UTC. A date with no time, such as
`2026-03-01`, is that day wherever the reader is. A date and time with
no zone is read as UTC too, so a chart shows the same thing in every
time zone.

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

A value that is not a number (`null`, missing, or text that is not a
number) is a gap. A line breaks at a gap. A gap is not drawn as 0.

### `ChartPoint`

`{ series, row }`: the series' `key`, and the index of the row in
`rows`. A row, not a place along the axis, so the app can look the
row up without knowing how the chart sorted it.

## The axes

The value axis uses round numbers: steps of 1, 2 or 5 times a power
of ten. The axis then grows to whole steps. When the data comes within
2% of an end, the axis moves out one more step, so a peak is not drawn
on the frame. An end at 0 stays.

Zero is on the value axis of a bar or an area chart, because their
marks are lengths measured from 0. An axis that starts at 98 makes a
difference of 2% look like ten times as much. A line or a scatter
leaves 0 off, because their marks are positions: a line of
temperatures forced down to 0 is a flat line. Set `y.zero` to change
this.

Labels are written in the locale of the [I18n](/guide/translating)
the chart is under, with that locale's digits and separators. The
decimals come from the step and not from each value, so one axis
never shows both `1` and `1.50`. An axis that reaches 10,000 is
written compact (`10K`, `20K`) with one suffix for all of it. If the
locale's compact form would mix two suffixes, for example `500K` and
`1.5M`, the axis is written in full.

A time axis steps in the units people read time in: seconds, minutes,
hours, days, weeks (from Monday), months and years. A month axis
writes the year on its first tick and on each January. A linear or a
time x axis ends where the data ends. A band axis writes as many names
as fit, and leaves out every second or third name when they do not.

## Colour

The series take the eight colours of `chartTokens`, in a fixed order.
The light list and the dark list are both chosen. Neither is made by
flipping the other. The chart uses the dark list when the theme's
`background` is dark. Both lists pass the palette checks against
Gesso's own surfaces. In the light theme, three of the eight colours
have less than 3:1 contrast with the surface. That is one reason a
chart always has a legend for two series or more, and always has a
table view.

A series keeps its colour when other series are removed if it has a
`slot`. Colour follows the series and not its place in the list.

Text is never drawn in a series colour. Labels, the legend's names and
the tooltip use the theme's text colours, and a swatch beside the name
shows which series it is. Two to four lines are also named at their
right-hand end. If two of those names would touch, none is drawn, and
the legend and the tooltip name the lines.

Marks follow one set of rules: 2 px lines with round joins, bars at
most 24 px thick with a 4 px rounded end and a square base, a 2 px gap
between the parts of a stack, dots 8 px across with a 2 px ring in
the background colour, and an area filled at a tenth of its colour.
Gridlines are hairlines on the value axis only. To change any of
this, give a theme a `chartTokens` group, as for any
[restyled component](/components/restyling).

## The pointer

On a line or an area, the pointer finds the nearest x. A thin line
marks it, and a dot marks each series at that x. On bars, the band
under the pointer is shaded, and bars side by side are found by lane.
On a scatter, the pointer finds the nearest point within 24 px.

One tooltip shows the x, then each series at that x: the value first,
then the name, beside a swatch of the series' colour. A scatter's
tooltip shows only the point's own series. The tooltip stays inside
the chart. When the pointer leaves the plot, the point is cleared.

## Keyboard

The plot takes focus with Tab.

| Key                | Does                                                       |
| ------------------ | ---------------------------------------------------------- |
| Right, Left        | The next or the previous point of the series, over any gap |
| Down, Up           | The next or the previous series at the same x              |
| Page Down, Page Up | A tenth of the points forward or back                      |
| Home, End          | The first or the last point of the series                  |
| Escape             | Clears the point                                           |

The first arrow press goes to the first point of the first series.
Moving with the keyboard shows the same marks and the same tooltip as
the pointer.

## Semantics

| What             | Value                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| The chart        | `group`, named by `label`                                                                               |
| Its description  | What it shows: the kind, the series, the span of x, and each series' lowest and highest value and where |
| The title        | `heading`, when `showTitle` is on                                                                       |
| The plot         | `slider`, named "`label`: data points"                                                                  |
| The plot's value | `valueNow` is the active point's place, 1 to the number of points; 0 with none                          |
| The plot's text  | `valueText` reads the point out: "Feb 1, 2026, Sales: $16,900.00, 2 of 12"                              |
| The table toggle | A `button`, "Show as table" or "Show as chart"                                                          |
| The table        | A read-only [DataGrid](/components/data-grid), role `grid`, named by `label`                            |

Gesso has no `figure` or `table` role, and a chart is not one control.
So the chart is a `group` with a description that says what an
image would show. The plot is a `slider` because that is what it is
to a keyboard: one stop in the Tab order, with arrow keys that move a
value through a known range. A screen reader reads `valueText` each
time the point moves. Everything the plot draws, the tooltip included,
is in the slider's subtree, and a slider's children are
presentational, so nothing is read twice.

The table is the same data as text. "Show as table" puts a read-only
`DataGrid` in the plot's place, with a column for x and one for each
series, written as the tooltip writes them. It is a real table that
any reader can use, and it is virtual, so 100,000 rows cost what one
screen of them costs.

For an agent, `ui_snapshot` gives the group, its description, the
active point and, when it is shown, the table. The chart adds no
channel of its own, because a component runs in the render worker and
a channel belongs to the app. `describeChart(rows, spec, { locale })`
writes the same description from the app worker, so an app can put it
in its own channel's view.

## Large series

The chart reads its rows once, into typed arrays. After that, nothing
goes through the rows again until the rows change.

A line or an area keeps at most four points for each pixel column of
its plot: the first, the lowest, the highest and the last. The lowest
and the highest are what keep a spike visible. A scatter draws one dot
for each pixel its points land on. A chart that drops points says so
in its lower left corner, for example "100,000 points", so a reader
does not take a smooth line for every row. The tooltip, the keyboard
and the table use every point, not only the ones drawn.

The series are drawn again only when the rows, the size, the theme or
the language changes. The pointer and the keyboard change only the
active point. Its marks are small elements over the plot: a hairline,
a dot on each series, and the tooltip. A hover changes only the pixels
under them, so the renderer does not draw the whole surface again.
Nothing animates, so a chart nobody is using costs no frames.

## What this page has checked

`Chart.spec.ts` mounts the component with `gesso-testing` and checks
these things:

- The group's name and description.
- The slider's name, range and readout.
- The keyboard, along x and between series, with stops at the ends
  and steps over a gap.
- The pointer: it snaps to the nearest x and tells the app the row,
  and leaving the plot clears the point.
- One tooltip with every series, value first.
- The table view.
- The light and dark series colours, and that no label uses a series
  colour.
- Bars rounded only at their data end.
- The note on a thinned line, and "No data" for no rows.
- French dates and numbers.

`chart/scales.spec.ts` and `chart/data.spec.ts` check the ticks, the
labels in several locales, the time steps, the zero rule, stacking,
gaps, the thinning that keeps a spike, and the description.
`ChartExample.spec.ts` checks what the example above claims, by role
and name.

`Chart.budget.spec.ts` holds three budgets for two series of 100,000
points each. The line records at most four points for each pixel
column. A hover does not draw the series again, and its frame costs
less than a tenth of building the chart. When this was written, a
hover was about 1 ms and a build about 29 ms in node. Once the chart
settles, no frame is pending, and no frame did any tick work.

`wholeFrames.spec.ts` uses the example above as it uses every docs
example: a pointer swept across it, Tab, the arrows and the wheel. A
pointer sweep draws no frame whole. Tab draws four whole frames,
because the focus ring of the plot goes round most of the surface.

No screen reader has been run against this chart yet. These checks
show what the semantics tree holds, which is a different question from
how a reader speaks it.

## Next

[DataGrid](/components/data-grid) is the table a chart shows its rows
in. [Meter](/components/meter) is for one value in a known range,
which needs no chart.
