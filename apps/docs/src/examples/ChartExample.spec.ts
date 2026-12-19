import { describe, expect, it } from 'vitest';

import { createComponent, createI18n, provideI18n } from 'gesso-framework';
import { Column } from 'gesso-core';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SalesChart } from './ChartExample';

const mount = (width = 720) => {
  const i18n = createI18n({ source: {}, locale: 'en-US', onMissing: () => {} });
  const ui = renderTest(Column({ width, height: 420, provide: [provideI18n(i18n)] }, createComponent(SalesChart, {})), {
    width,
    height: 420
  });
  ui.frame();
  return ui;
};

/**
 * What the Chart page claims of its example: the chart is a group a
 * screen reader can name and read a summary of, the arrow keys walk the
 * months and read each one out, the same rows can be shown as a table,
 * and the kind switches between line, area and bar.
 */
describe('the docs chart example', () => {
  it('is a group named by its label, with a summary of what it shows', () => {
    const ui = mount();
    const chart = ui.getSemantics(ui.getByRole('group', { name: 'Monthly sales' }));
    expect(chart.description).toBe(
      'Line chart, 1 series, 12 points. Month from Sep 1, 2025 to Aug 1, 2026. ' +
        'Sales: lowest $5,350 at Feb 1, 2026, highest $10,483 at Dec 1, 2025.'
    );
  });

  it('reads each month out as the arrow keys move', () => {
    const ui = mount();
    const points = ui.getByRole('slider', { name: 'Monthly sales: data points' });
    ui.fireEvent.focus(points);
    ui.fireEvent.keyDown('ArrowRight');
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(ui.getSemantics(points).valueText).toBe('Oct 1, 2025, Sales: $7,589, 2 of 12');
  });

  it('shows the same rows as a table', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Show as table' }));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('grid', { name: 'Monthly sales' }))).toMatchObject({
      rowCount: 13,
      columnCount: 2
    });
  });

  it('switches to a bar chart', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('radio', { name: 'Bar' }));
    ui.frame();
    const chart = ui.getSemantics(ui.getByRole('group', { name: 'Monthly sales' }));
    expect(chart.description).toMatch(/^Bar chart, 1 series, 12 points\./);
  });

  it('fits a narrow page', () => {
    const ui = mount(340);
    expect(ui.getByRole('slider', { name: 'Monthly sales: data points' })).toBeTruthy();
  });
});
