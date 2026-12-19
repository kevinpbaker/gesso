import { describe, expect, it } from 'vitest';

import type { UiNode, UiSemanticsRecord } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Inventory } from './DataTableExample';
import { juniper } from './sample';

const SIZE = { width: 460, height: 330 };

function table(): Rendered {
  return renderTest(createComponent(Inventory, {}), SIZE);
}

/** The product names in the body rows, top to bottom, as the table has them now. */
function names(ui: Rendered): string[] {
  return ui
    .getAllByRole('row')
    .slice(1)
    .map(row => ui.textOf(row)[0]);
}

function recordsFor(ui: Rendered, role: 'row' | 'columnheader'): UiSemanticsRecord[] {
  return ui.getAllByRole(role).map((node: UiNode) => ui.getSemantics(node));
}

/** The line under the table that describes the chosen product, if any. */
function chosenLine(ui: Rendered): string | undefined {
  ui.frame();
  return ui.textOf().find(text => text.includes(' in stock'));
}

const products = juniper.products;

/**
 * What the DataTable page claims of its example: a grid whose rows know
 * where they sit in the whole set; a sortable header that cycles the
 * sort; a column with no `compare` that is not a tab stop; a button that
 * writes the controlled sort; a chosen row that survives a sort; and
 * the keys in the keyboard table.
 */
describe('the docs data table example', () => {
  it('announces a grid, its column headers and where each row sits', () => {
    const ui = table();

    expect(ui.getByRole('grid')).toHaveSemantics({ role: 'grid', name: 'Products' });
    expect(recordsFor(ui, 'columnheader').map(record => record.label)).toEqual([
      'Product',
      'Category',
      'Price',
      'Stock'
    ]);
    const rows = recordsFor(ui, 'row').slice(1);
    expect(rows[0].posInSet).toBe(1);
    // The data's size, not the window's.
    expect(rows[0].setSize).toBe(products.length);
    expect(names(ui)[0]).toBe('Speckled mug');
  });

  it('cycles a sortable header through ascending, descending and off', () => {
    const ui = table();
    const price = ui.getByRole('columnheader', { name: 'Price' });

    ui.fireEvent.click(price);
    ui.frame();
    expect(names(ui)[0]).toBe('Ash white glaze');
    expect(ui.getSemantics(price).description).toBe('sorted ascending');

    ui.fireEvent.click(price);
    ui.frame();
    expect(names(ui)[0]).toBe('Tall planter');
    expect(ui.getSemantics(price).description).toBe('sorted descending');

    ui.fireEvent.click(price);
    ui.frame();
    expect(names(ui)[0]).toBe('Speckled mug');
    expect(ui.getSemantics(price).description).toBeUndefined();
  });

  it('sorts from a button, because the application owns the sort', () => {
    const ui = table();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Lowest stock first' }));
    ui.frame();

    expect(names(ui)[0]).toBe('Serving bowl');
    expect(ui.getSemantics(ui.getByRole('columnheader', { name: 'Stock' })).description).toBe('sorted ascending');
  });

  it('leaves a column with no compare unsortable and out of the tab order', () => {
    const ui = table();
    const category = ui.getByRole('columnheader', { name: 'Category' });

    expect(category.properties.get('focusable')).toBeUndefined();
    ui.fireEvent.click(category);
    ui.frame();
    expect(names(ui)[0]).toBe('Speckled mug');
  });

  it('keeps the chosen row through a sort, because the choice is an index into rows', () => {
    const ui = table();
    expect(chosenLine(ui)).toBeUndefined();

    ui.fireEvent.click(ui.getAllByRole('row')[2]);
    expect(chosenLine(ui)).toBe('Fog mug: Fog glaze, 47 in stock');
    const chosen = () => recordsFor(ui, 'row').filter(record => record.states?.includes('selected'));
    expect(chosen()[0].posInSet).toBe(2);

    ui.fireEvent.click(ui.getByRole('columnheader', { name: 'Product' }));
    ui.frame();
    expect(chosenLine(ui)).toBe('Fog mug: Fog glaze, 47 in stock');
    expect(chosen()).toHaveLength(1);
    expect(chosen()[0].posInSet).not.toBe(2);
  });

  it('moves the choice with the keys the keyboard table lists', () => {
    const ui = table();
    ui.fireEvent.focus(ui.getByRole('grid'));
    ui.frame();
    const line = (index: number) => `${products[index].name}: `;

    ui.fireEvent.press('ArrowDown');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(0)}`));
    ui.fireEvent.press('ArrowDown');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(1)}`));
    // A page is ten rows.
    ui.fireEvent.press('PageDown');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(11)}`));
    ui.fireEvent.press('End');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(products.length - 1)}`));
    // Clamped rather than wrapped.
    ui.fireEvent.press('ArrowDown');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(products.length - 1)}`));
    ui.fireEvent.press('Home');
    expect(chosenLine(ui)).toMatch(new RegExp(`^${line(0)}`));
  });

  it('scrolls to a row that is not mounted when the keyboard reaches it', () => {
    const ui = table();
    const grid = ui.getByRole('grid');
    ui.fireEvent.focus(grid);
    ui.frame();

    expect(grid.properties.get('scrollY') ?? 0).toBe(0);
    ui.fireEvent.press('End');
    ui.frame();
    expect(grid.properties.get('scrollY')).toBeGreaterThan(0);
    expect(names(ui)).toContain(products.at(-1)!.name);
  });
});
