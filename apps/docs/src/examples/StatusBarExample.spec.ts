import { afterEach, describe, expect, it, vi } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { LOW, ProductLibrary } from './StatusBarExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

async function mount() {
  ui = renderTest(createComponent(ProductLibrary, {}), { width: 640, height: 320 });
  await ui.settle();
}

/**
 * The StatusBar page claims: the bar is a toolbar, an item with
 * `onClick` is a button, text given as a cell changes in place, a busy
 * item is announced politely, and the zoom steps and goes back to 100%.
 */
describe('the docs status bar example', () => {
  it('is a toolbar, and an item with onClick is a button', async () => {
    await mount();
    expect(ui.getByRole('toolbar', { name: 'Status bar' })).toBeDefined();
    expect(ui.getByRole('button', { name: `${LOW.length} low on stock` })).toBeDefined();
    expect(ui.queryByRole('button', { name: '24 products' })).toBeNull();
    expect(ui.getByText('24 products')).toBeDefined();
  });

  it('changes its text in place when the cell behind it changes', async () => {
    await mount();
    ui.fireEvent.click(ui.getByRole('button', { name: `${LOW.length} low on stock` }));
    await ui.settle();
    expect(ui.getByText(`${LOW.length} products`)).toBeDefined();
    expect(ui.getByRole('button', { name: 'Show all' })).toBeDefined();
  });

  it('shows a busy item while the stock syncs, then says so', async () => {
    vi.useFakeTimers();
    try {
      ui = renderTest(createComponent(ProductLibrary, {}), { width: 640, height: 320 });
      ui.frame();
      ui.fireEvent.click(ui.getByRole('button', { name: 'Sync stock' }));
      await vi.advanceTimersByTimeAsync(0);
      ui.frame();
      expect(ui.getByRole('group', { name: 'Syncing stock…', states: ['busy'] })).toBeDefined();
      expect(ui.getByText('Syncing stock…').properties.get('live')).toBe('polite');
      await vi.advanceTimersByTimeAsync(1000);
      ui.frame();
      expect(ui.getByRole('group', { name: 'Stock up to date' })).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('zooms in, and back to 100% from the percentage', async () => {
    await mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Zoom in' }));
    await ui.settle();
    expect(ui.getByText('110%')).toBeDefined();
    ui.fireEvent.click(ui.getByRole('button', { name: /^Zoom 110%/ }));
    await ui.settle();
    expect(ui.getByText('100%')).toBeDefined();
  });
});
