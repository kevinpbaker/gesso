import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { SALES, SalesByGroup } from './RecipeGroupedRowsExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(SalesByGroup, {}), { width: 460, height: 420 });
  ui.frame();
  return ui;
}
const cells = (ui: Rendered): string[] => ui.getAllByRole('gridcell').map(node => ui.getSemantics(node).label ?? '');
const click = (ui: Rendered, role: 'button' | 'radio' | 'gridcell' | 'columnheader', name: string | RegExp): void => {
  ui.fireEvent.click(ui.getByRole(role, { name }));
  ui.frame();
};

/** What the page claims: the headings come first, and open, sort and regroup without another line in the screen. */
describe('the grouped rows recipe', () => {
  it('starts with the categories closed, and opens one', () => {
    const ui = mount();
    const categories = [...new Set(SALES.map(sale => sale.category))].sort();
    expect(cells(ui)).toHaveLength(categories.length);
    const first = categories[0]!;
    const count = SALES.filter(sale => sale.category === first).length;
    expect(cells(ui)[0]).toBe(`${first}, ${count.toLocaleString('en-US')} rows`);
    click(ui, 'gridcell', new RegExp(`^${first}, `));
    expect(cells(ui)[2]).toBe(first);
    ui.getByText('5,000 sales');
  });

  it('groups by month, which no column holds, in the order of the year', () => {
    const ui = mount();
    click(ui, 'radio', 'Month');
    const names = cells(ui).map(name => name.split(',')[0]);
    expect(names.slice(0, 2)).toEqual(['January 2026', 'February 2026']);
    click(ui, 'columnheader', 'Price');
    click(ui, 'columnheader', 'Price');
    click(ui, 'gridcell', /^January 2026, /);
    const dearest = Math.max(...SALES.filter(sale => sale.sold.startsWith('2026-01')).map(sale => sale.cents));
    expect(cells(ui)[4]).toBe(`$${(dearest / 100).toFixed(2)}`);
    click(ui, 'button', 'Open all');
    click(ui, 'button', 'Close all');
    click(ui, 'radio', 'None');
    expect(cells(ui).some(name => name.includes('rows'))).toBe(false);
  });
});
