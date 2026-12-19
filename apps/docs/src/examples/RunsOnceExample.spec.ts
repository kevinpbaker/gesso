import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { StockCheck } from './RunsOnceExample';

/**
 * The page claims that a sale changes the numbers and badges inside
 * rows that already exist, and builds no row again. So the spec holds
 * on to the nodes from before the sale and asserts they are the nodes
 * after it.
 */
describe('the docs runs-once example', () => {
  it('opens on the stock the sample data has', () => {
    const ui = renderTest(createComponent(StockCheck, {}), { width: 340, height: 300 });

    expect(ui.getByText('Speckled mug')).toBeDefined();
    expect(ui.getByText('33 on hand')).toBeDefined();
    expect(ui.getByText('4 on hand')).toBeDefined();
    expect(ui.getByText('1 on hand')).toBeDefined();
    expect(ui.getAllByText('Low')).toHaveLength(2);
  });

  it('writes a sale into the nodes that are already on screen', () => {
    const ui = renderTest(createComponent(StockCheck, {}), { width: 340, height: 300 });
    const name = ui.getByText('Serving bowl');
    const count = ui.getByText('1 on hand');

    ui.fireEvent.click(ui.getByLabel('Sell one of each'));
    ui.frame();

    expect(ui.getByText('0 on hand')).toBe(count);
    expect(ui.getByText('Serving bowl')).toBe(name);
    expect(ui.getByText('Out of stock')).toBeDefined();
    expect(ui.getByText('32 on hand')).toBeDefined();
  });

  it('stops at zero', () => {
    const ui = renderTest(createComponent(StockCheck, {}), { width: 340, height: 300 });

    for (let press = 0; press < 3; press++) {
      ui.fireEvent.click(ui.getByLabel('Sell one of each'));
      ui.frame();
    }

    expect(ui.getByText('0 on hand')).toBeDefined();
    expect(ui.getByText('1 on hand')).toBeDefined();
  });
});
