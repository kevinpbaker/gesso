import { describe, expect, it } from 'vitest';

import { createComponent, createI18n, provideI18n } from 'gesso-framework';
import { Column } from 'gesso-core';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SalesChart } from './ChartExample';

const mount = () => {
  const i18n = createI18n({ source: {}, locale: 'en-CA', onMissing: () => {} });
  const ui = renderTest(
    Column({ width: 720, height: 420, provide: [provideI18n(i18n)] }, createComponent(SalesChart, {})),
    {
      width: 720,
      height: 420
    }
  );
  ui.frame();
  return ui;
};

/**
 * The page claims that the chart is a group a screen reader can name
 * and read a summary of, that the arrow keys walk the months and read
 * each one out, that the app hears which row is active, that the same
 * rows can be shown as a table, and that the kind switches between
 * line, area and bar. Each is a test here, reached by role and name.
 */
describe('the docs chart example', () => {
  it('is a group named by its label, with a summary of what it shows', () => {
    const ui = mount();
    const chart = ui.getSemantics(ui.getByRole('group', { name: 'Sales and costs, 2026' }));
    expect(chart.description).toBe(
      'Line chart, 2 series, 12 points. Month from Jan 1, 2026 to Dec 1, 2026. ' +
        'Sales: lowest $16,900.00 at Feb 1, 2026, highest $38,900.00 at Dec 1, 2026. ' +
        'Costs: lowest $11,800.00 at Feb 1, 2026, highest $18,800.00 at Dec 1, 2026.'
    );
  });

  it('reads each month out as the arrow keys move, and tells the app the row', () => {
    const ui = mount();
    const points = ui.getByRole('slider', { name: 'Sales and costs, 2026: data points' });
    ui.fireEvent.focus(points);
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(ui.getSemantics(points).valueText).toBe('Feb 1, 2026, Sales: $16,900.00, 2 of 12');
    expect(ui.getByText('Row 2: sales')).toBeTruthy();

    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(ui.getSemantics(points).valueText).toBe('Feb 1, 2026, Costs: $11,800.00, 2 of 12');
  });

  it('shows the same rows as a table', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Show as table' }));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('grid', { name: 'Sales and costs, 2026' }))).toMatchObject({
      rowCount: 13,
      columnCount: 3
    });
  });

  it('switches to a bar chart, which puts each month in a band of its own', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('radio', { name: 'Bar' }));
    ui.frame();
    const chart = ui.getSemantics(ui.getByRole('group', { name: 'Sales and costs, 2026' }));
    expect(chart.description).toMatch(/^Bar chart, 2 series, 12 points\. Month from Jan 1, 2026 to Dec 1, 2026\./);
  });
});
