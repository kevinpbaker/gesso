import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { ShellService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ROWS, StockSheet } from './DataGridExample';
import { formatMoney, juniper } from './sample';

const SIZE = { width: 460, height: 400 };

function sheet(): Rendered {
  const ui = renderTest(createComponent(StockSheet, {}), SIZE);
  ui.frame();
  return ui;
}

const grid = (ui: Rendered): UiNode => ui.getByRole('grid');
const press = (ui: Rendered, key: string, modifiers?: { shift?: boolean; ctrl?: boolean }): void => {
  ui.fireEvent.press(key, modifiers);
  ui.frame();
};
/** The value drawn in the active cell. */
const activeValue = (ui: Rendered): string | undefined =>
  ui
    .getAllByRole('gridcell')
    .map(node => ui.getSemantics(node))
    .find(record => record.states?.includes('selected'))?.label;

const speckledMug = juniper.products[0];
const stockValue = juniper.products.reduce((sum, product) => sum + product.priceCents * product.stock, 0);

/**
 * What the DataGrid page claims of its example: a grid that announces
 * its size, a frozen product column and numbered rows, formulas that
 * show their result through the column's format and follow an edit, a
 * Value column that refuses an edit, copy as stored values, and the
 * keyboard reaching the total row.
 */
describe('the docs data grid example', () => {
  it('announces the grid, its headers and its size', () => {
    const ui = sheet();

    expect(grid(ui)).toHaveSemantics({ role: 'grid', name: 'Stock' });
    expect(ui.getAllByRole('columnheader').map(node => ui.getSemantics(node).label)).toEqual(
      expect.arrayContaining(['Row', 'Product, column A', 'Value, column E'])
    );
    // The header row is row 1, and the row headers are a column.
    expect(ui.getSemantics(grid(ui))).toMatchObject({ rowCount: ROWS + 1, columnCount: 6 });
    expect(ui.getAllByRole('rowheader', { name: '1' })).toHaveLength(1);
  });

  it('shows each formula as its result, through the money format', () => {
    const ui = sheet();

    expect(speckledMug.name).toBe('Speckled mug');
    const value = formatMoney(speckledMug.priceCents * speckledMug.stock);
    expect(ui.getAllByRole('gridcell', { name: value })).toHaveLength(1);
  });

  it('works the formulas out again after an edit', () => {
    const ui = sheet();
    ui.fireEvent.click(ui.getAllByRole('gridcell', { name: String(speckledMug.stock) })[0]);
    ui.frame();

    // Typing replaces the cell; Enter commits and moves down.
    press(ui, '4');
    ui.fireEvent.type('0');
    press(ui, 'Enter');

    expect(ui.getAllByRole('gridcell', { name: formatMoney(speckledMug.priceCents * 40) })).toHaveLength(1);
    press(ui, 'End', { ctrl: true });
    const total = stockValue + speckledMug.priceCents * (40 - speckledMug.stock);
    expect(activeValue(ui)).toBe(formatMoney(total));
  });

  it('refuses to edit a Value cell, and opens the editor on a formula-free cell', () => {
    const ui = sheet();
    ui.fireEvent.focus(grid(ui));
    ui.frame();

    press(ui, 'End');
    press(ui, 'Enter');
    expect(ui.queryByRole('textbox')).toBeNull();

    press(ui, 'Home');
    press(ui, 'F2');
    expect(ui.getByRole('textbox')).toBeTruthy();
    press(ui, 'Escape');
    expect(ui.queryByRole('textbox')).toBeNull();
    expect(activeValue(ui)).toBe('Speckled mug');
  });

  it('copies a range as the stored values, tab-separated', () => {
    const ui = sheet();
    const copied: string[] = [];
    ui.runtime.services.get(ShellService).setHandler(request => {
      if (request.type === 'clipboard') {
        copied.push(request.text);
      }
    });
    ui.fireEvent.focus(grid(ui));
    ui.frame();

    press(ui, 'ArrowRight');
    press(ui, 'ArrowRight');
    press(ui, 'ArrowRight', { shift: true });
    press(ui, 'c', { ctrl: true });

    expect(copied).toEqual([`${speckledMug.priceCents / 100}\t${speckledMug.stock}`]);
  });

  it('keeps the frozen Product column in place while the rest scroll sideways', () => {
    const ui = renderTest(createComponent(StockSheet, {}), { width: 340, height: 400 });
    ui.frame();
    ui.fireEvent.focus(grid(ui));
    ui.frame();
    const before = ui.getVisibleBox(ui.getAllByRole('gridcell', { name: 'Speckled mug' })[0]);

    press(ui, 'End');
    ui.frame();
    expect(grid(ui).properties.get('scrollX')).toBeGreaterThan(0);
    const after = ui.getVisibleBox(ui.getAllByRole('gridcell', { name: 'Speckled mug' })[0]);
    expect(after.x).toBeCloseTo(before.x, 0);
  });
});
