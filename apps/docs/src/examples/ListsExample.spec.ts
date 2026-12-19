import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { MugShelf } from './ListsExample';

/**
 * The page's claims: `Each` draws a row per item and keeps a row's node
 * while it stays in the list, and `Show` adds and removes one child as
 * its condition changes.
 */
describe('the docs lists example', () => {
  it('draws every mug, and no reorder button while the switch is off', () => {
    const ui = renderTest(createComponent(MugShelf, {}), { width: 340, height: 280 });

    expect(ui.getByText('Speckled mug')).toBeDefined();
    expect(ui.getByText('Juniper mug')).toBeDefined();
    expect(ui.getAllByText('Low')).toHaveLength(4);
    expect(ui.queryByLabel('Reorder 4 mugs')).toBeNull();
  });

  it('narrows to the low mugs, keeping the rows that stay', () => {
    const ui = renderTest(createComponent(MugShelf, {}), { width: 340, height: 280 });
    const moss = ui.getByText('Moss mug');

    ui.fireEvent.click(ui.getByLabel('Low stock only'));
    ui.frame();

    expect(ui.queryByText('Speckled mug')).toBeNull();
    expect(ui.queryByText('Fog mug')).toBeNull();
    expect(ui.getByText('Moss mug')).toBe(moss);
    expect(ui.getByLabel('Reorder 4 mugs')).toBeDefined();
  });

  it('takes the button away when the switch goes off', () => {
    const ui = renderTest(createComponent(MugShelf, {}), { width: 340, height: 280 });

    ui.fireEvent.click(ui.getByLabel('Low stock only'));
    ui.frame();
    ui.fireEvent.click(ui.getByLabel('Low stock only'));
    ui.frame();

    expect(ui.queryByLabel('Reorder 4 mugs')).toBeNull();
    expect(ui.getByText('Speckled mug')).toBeDefined();
  });
});
