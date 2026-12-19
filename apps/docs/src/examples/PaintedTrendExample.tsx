import { paintTextMetrics, percent, type PaintBox, type PaintSurface, type UiChild, type UiPaint } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoneyCompact, formatMonth, juniper } from './sample';

type Measure = 'sales' | 'orders';

const MEASURES = [
  { value: 'sales', label: 'Sales' },
  { value: 'orders', label: 'Orders' }
];

/** Each measure's twelve months, oldest first, and how to say one value. */
const SERIES: Readonly<Record<Measure, { values: readonly number[]; say: (value: number) => string }>> = {
  sales: { values: juniper.monthlySales.map(month => month.salesCents), say: formatMoneyCompact },
  orders: { values: juniper.monthlySales.map(month => month.orders), say: value => `${value} orders` }
};

const MONTHS = juniper.monthlySales.map(month => formatMonth(month.month));

/** The sentence a screen reader hears for the picture: what a sighted reader takes from it. */
export function describeTrend(measure: Measure): string {
  const { values, say } = SERIES[measure];
  const high = values.indexOf(Math.max(...values));
  const low = values.indexOf(Math.min(...values));
  return (
    `${measure === 'sales' ? 'Sales' : 'Orders'} by month, ${MONTHS[0]} to ${MONTHS[11]}: ` +
    `highest ${say(values[high])} in ${MONTHS[high]}, lowest ${say(values[low])} in ${MONTHS[low]}`
  );
}

// #region readout
/** A plate with the best month's value, sized from the text it holds and kept inside the box. */
function readout(surface: PaintSurface, label: string, at: { x: number; y: number }, width: number): void {
  const style = { fontSize: 11, fontWeight: 600 };
  const { width: textWidth, ascent, descent } = paintTextMetrics(label, style);
  const plateWidth = textWidth + 12;
  const plateHeight = ascent + descent + 6;
  const x = Math.min(Math.max(at.x - plateWidth / 2, 0), width - plateWidth);
  const y = Math.max(at.y - plateHeight - 8, 0);
  surface.fillColor('text');
  surface.beginPath();
  surface.roundRect(x, y, plateWidth, plateHeight, 4);
  surface.fill();
  surface.fillColor('background');
  // The baseline sits below the plate's middle by half of what the
  // font reaches above it, less half of what it reaches below.
  surface.text(label, x + 6, y + plateHeight / 2 + (ascent - descent) / 2, style);
}
// #endregion readout

// #region painter
/** The painter for one measure: a line through the months, a dot on the best one, and its readout. */
function trendPaint(measure: Measure): UiPaint {
  const { values, say } = SERIES[measure];
  return {
    // The picture is made again only when an input changes.
    inputs: [measure],
    draw(surface: PaintSurface, box: PaintBox) {
      const top = 28;
      const height = box.height - top - 4;
      const max = Math.max(...values);
      const min = Math.min(...values);
      const point = (value: number, index: number) => ({
        x: 4 + (index / (values.length - 1)) * (box.width - 8),
        y: top + (1 - (value - min) / (max - min)) * height
      });
      surface.strokeColor('primary');
      surface.lineWidth(2);
      surface.lineJoin('round');
      surface.beginPath();
      values.forEach((value, index) => {
        const { x, y } = point(value, index);
        if (index === 0) {
          surface.moveTo(x, y);
        } else {
          surface.lineTo(x, y);
        }
      });
      surface.stroke();
      const best = point(max, values.indexOf(max));
      surface.fillColor('primary');
      surface.beginPath();
      surface.arc(best.x, best.y, 4, 0, Math.PI * 2);
      surface.fill();
      readout(surface, `${MONTHS[values.indexOf(max)]}: ${say(max)}`, best, box.width);
    }
  };
}
// #endregion painter

// #region trend
/**
 * The shop's last twelve months, drawn by a painter rather than built
 * from elements. The `paint` node carries `role="image"` and a label
 * that says what the picture shows, so a screen reader gets the trend
 * as a sentence.
 */
export function SalesTrend(): UiChild {
  const measure = internalState<Measure>('sales');

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Measure"
        options={MEASURES}
        value={measure}
        onChange={next => (measure.value = next as Measure)}
      />
      <paint
        role="image"
        label={computed(() => describeTrend(measure.value))}
        width={percent(100)}
        flexGrow={1}
        paint={computed(() => trendPaint(measure.value))}
      />
    </column>
  );
}
// #endregion trend
