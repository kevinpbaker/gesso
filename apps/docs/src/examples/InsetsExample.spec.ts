import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Catalogue } from './InsetsExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(Catalogue, {}), { width: 400, height: 320 });
  ui.frame();
  return ui;
}

function paddingBottom(ui: Rendered): unknown {
  return ui.getByRole('list', { name: 'Catalogue' }).getProperty('paddingBottom');
}

/**
 * The Insets page claims the bar publishes the room it takes, the list
 * keeps its own 16 px plus that room clear, and the room comes back
 * when the bar leaves and goes again when it returns.
 */
describe('the docs insets example', () => {
  it('keeps the list clear of the bar', () => {
    const ui = mount();
    const bar = ui.getLayout(ui.getByRole('region', { name: 'Cart' }));

    expect(bar.height).toBe(56);
    expect(paddingBottom(ui)).toBe(16 + 56);
  });

  it('gives the room back when the cart is emptied, and takes it again on Add', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Empty cart' }));
    ui.frame();
    ui.frame();

    expect(ui.queryByRole('region', { name: 'Cart' })).toBeNull();
    expect(paddingBottom(ui)).toBe(16);

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Add' })[0]);
    ui.frame();
    ui.frame();

    expect(ui.getByText(/^1 in the cart/)).toBeDefined();
    expect(paddingBottom(ui)).toBe(16 + 56);
  });
});
