import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { RecentOrders } from './OrdersExample';

/**
 * What Gesso is, shown rather than told: a real list of orders that
 * opens newest first and sorts when a header is pressed.
 */
describe('the docs orders example', () => {
  it('opens on the newest order', () => {
    const ui = renderTest(createComponent(RecentOrders, {}), { width: 340, height: 280 });

    expect(ui.getByText('#4999')).toBeDefined();
    expect(ui.queryByText('#4800')).toBeNull();
  });

  it('sorts oldest first when the Order header is pressed', () => {
    const ui = renderTest(createComponent(RecentOrders, {}), { width: 340, height: 280 });

    const header = ui.getAllByLabel('Order').find(node => ui.querySemantics(node)?.role === 'columnheader');
    ui.fireEvent.click(header!);
    ui.frame();

    expect(ui.getByText('#4800')).toBeDefined();
    expect(ui.queryByText('#4999')).toBeNull();
  });
});
