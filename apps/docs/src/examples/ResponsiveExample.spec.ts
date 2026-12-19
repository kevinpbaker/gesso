import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderScreen } from './ResponsiveExample';

function mount(width: number): Rendered {
  const ui = renderTest(createComponent(OrderScreen, {}), { width, height: 300 });
  ui.frame();
  return ui;
}

/** Whether the customer sits beside the items rather than above them. */
function sideBySide(ui: Rendered): boolean {
  const customer = ui.getLayout(ui.getByRole('group', { name: 'Customer' }));
  const items = ui.getLayout(ui.getByRole('group', { name: 'Items' }));
  return items.x > customer.x && items.y === customer.y;
}

/**
 * The Responsive page claims the detail pane branches on its own width,
 * not the window's: wide enough, the customer sits beside the items;
 * narrow, above them; and moving the divider changes the arm with the
 * window the same size.
 */
describe('the docs responsive example', () => {
  it('puts the customer beside the items in a wide pane', () => {
    expect(sideBySide(mount(720))).toBe(true);
  });

  it('stacks them in a narrow pane', () => {
    expect(sideBySide(mount(340))).toBe(false);
  });

  it('changes arm when the divider moves, at the same window width', () => {
    const ui = mount(720);
    ui.fireEvent.focus(ui.getByRole('separator'));
    ui.fireEvent.press('End');
    ui.frame();

    expect(sideBySide(ui)).toBe(false);

    ui.fireEvent.press('Home');
    ui.frame();

    expect(sideBySide(ui)).toBe(true);
  });
});
