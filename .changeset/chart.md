---
'gesso-components': minor
---

`Chart` draws line, area, bar and scatter charts of plain rows. `x` names the field that places a row (on a linear, time or band axis), and each of `series` names a field to draw. Ticks are round numbers or calendar steps, written in the locale of the `I18n` the chart is under. Series take the eight colours of `chartTokens`, a light list and a dark one, chosen by the theme's background. The pointer shows a crosshair and one tooltip with every series. The arrow keys move through the points, and the plot is a `slider` whose value text reads each point out. The chart is a `group` whose description says what it shows, and "Show as table" shows the rows in a read-only `DataGrid`. A line of 100,000 points keeps at most four points for each pixel column, and a hover does not draw the series again. `describeChart` writes the same description for an app's own channel.
