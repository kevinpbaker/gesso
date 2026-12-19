import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { formatMoney } from './sample';
import { SalesTile, TOTALS } from './SegmentedControlExample';

const mount = () => renderTest(createComponent(SalesTile, {}), { width: 340, height: 220 });

const states = (ui: Rendered, name: string) => ui.getSemantics(ui.getByRole('radio', { name })).states;

/**
 * The page claims a segmented control is a radio group rather than a
 * tab list, that a controlled one drives what reads its cell, that the
 * arrows walk and the walk is the choice, and that a disabled segment
 * is drawn, refuses a click and is stepped over. Each is a test.
 */
describe('the docs segmented control example', () => {
  it('declares two radio groups and no tab list', () => {
    const ui = mount();

    expect(ui.getAllByRole('radiogroup').map(node => ui.getSemantics(node).label)).toEqual(['Range', 'Measure']);
    expect(ui.queryByRole('tablist')).toBeNull();
  });

  it('drives the figure from the controlled tracks', () => {
    const ui = mount();
    expect(ui.getByText(`${TOTALS.month.orders} orders`)).toBeTruthy();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Sales' }));
    ui.frame();
    expect(ui.getByText(formatMoney(TOTALS.month.salesCents))).toBeTruthy();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Week' }));
    ui.frame();
    expect(states(ui, 'Week')).toEqual(['checked']);
    expect(ui.getByText(formatMoney(TOTALS.week.salesCents))).toBeTruthy();
  });

  it('walks with the arrows, steps over the disabled segment, and refuses its click', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'All' }));
    ui.frame();
    expect(states(ui, 'Month')).toEqual(['checked']);

    ui.fireEvent.focus(ui.getByRole('radiogroup', { name: 'Range' }));
    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(states(ui, 'Year')).toEqual(['checked']);
    expect(ui.getByText(`${TOTALS.year.orders} orders`)).toBeTruthy();

    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(states(ui, 'Week')).toEqual(['checked']);
    expect(states(ui, 'All')).toBeUndefined();
  });
});
