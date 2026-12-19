import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { StockAndBudget } from './MeterExample';

const mount = () => renderTest(createComponent(StockAndBudget, {}), { width: 340, height: 300 });

type Ui = ReturnType<typeof mount>;

/** A meter's record, found by its name. */
const reading = (ui: Ui, name: string) => ui.getSemantics(ui.getByRole('progressbar', { name }));

/** The palette name the fill is painted in: the meter's band. */
function band(ui: Ui, name: string): unknown {
  const fill = ui.getByRole('progressbar', { name }).firstChild?.firstChild;
  return fill?.properties.get('backgroundColor');
}

const press = (ui: Ui, name: string, times = 1) => {
  for (let count = 0; count < times; count++) {
    ui.fireEvent.click(ui.getByRole('button', { name }));
    ui.frame();
  }
};

/**
 * The Meter page claims: a meter reports the value in its own units
 * against its range; screen readers hear `format`'s answer; the band
 * reads up for `optimum: 'high'` and down for `optimum: 'low'`; and the
 * drawn reading has no record of its own.
 */
describe('the docs meter example', () => {
  it('reports the stock in units against the shelf, and speaks the reading', () => {
    const ui = mount();

    expect(reading(ui, 'Speckled mug stock')).toMatchObject({
      role: 'progressbar',
      valueNow: 33,
      valueMin: 0,
      valueMax: 60,
      valueText: '33 left'
    });
    expect(reading(ui, 'Shipping budget').valueText).toBe('$640.00 spent');
  });

  it('walks the stock down from the good band into the poor one', () => {
    const ui = mount();
    expect(band(ui, 'Speckled mug stock')).toBe('controlAccent');

    press(ui, 'Wholesale order of 12');
    expect(reading(ui, 'Speckled mug stock').valueNow).toBe(21);
    expect(band(ui, 'Speckled mug stock')).toBe('textMuted');

    press(ui, 'Wholesale order of 12');
    expect(reading(ui, 'Speckled mug stock').valueText).toBe('9 left');
    expect(band(ui, 'Speckled mug stock')).toBe('danger');
  });

  it('reads the budget the other way, because its good end is low', () => {
    const ui = mount();
    expect(band(ui, 'Shipping budget')).toBe('controlAccent');

    press(ui, 'Book a courier pickup');
    expect(band(ui, 'Shipping budget')).toBe('textMuted');

    press(ui, 'Book a courier pickup', 2);
    expect(reading(ui, 'Shipping budget').valueText).toBe('$1,000.00 spent');
    expect(band(ui, 'Shipping budget')).toBe('danger');
  });

  it('draws the reading inside the meter, where nothing announces it twice', () => {
    const ui = mount();

    expect(ui.querySemantics(ui.getByText('33 left'))).toBeNull();
    expect(ui.getAllByRole('progressbar')).toHaveLength(2);
  });
});
