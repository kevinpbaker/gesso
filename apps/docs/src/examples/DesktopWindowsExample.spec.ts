import { describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { createStockStore, stockChannel, stockSource, TwoWindows } from './DesktopWindowsExample';
import { juniper } from './sample';

const FIRST = juniper.stockLevels[0];

/** Two windows, each served a source of its own over one store. */
function mount(): { ui: Rendered; dispose: () => void } {
  const store = createStockStore();
  const tokens = [stockChannel(1), stockChannel(2)];
  const channels = createChannelRegistry(tokens.map(token => ({ token, source: stockSource(store) })));
  const ui = renderTest(createComponent(TwoWindows, { tokens }), {
    width: 640,
    height: 360,
    channels: channels.registry
  });
  return { ui, dispose: () => channels.dispose() };
}

/** The product's button in one window, by its accessible name. */
function product(ui: Rendered, window: 0 | 1, onHand: number) {
  return ui.getAllByRole('button', { name: `${FIRST.name}, ${onHand} on hand` })[window]!;
}

/** Lets patches already sent to the other window land. */
async function settle(ui: Rendered): Promise<void> {
  for (let round = 0; round < 3; round++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    ui.frame();
  }
}

describe('the docs desktop windows example', () => {
  it('keeps a selection per window', async () => {
    const { ui, dispose } = mount();
    await settle(ui);

    ui.fireEvent.click(product(ui, 0, FIRST.onHand));
    await settle(ui);

    // Only the window that was pressed shows the selected product.
    expect(ui.getAllByRole('button', { name: 'Sold one' })).toHaveLength(1);
    dispose();
  });

  it('shows a sale made in one window in the other', async () => {
    const { ui, dispose } = mount();
    await settle(ui);

    ui.fireEvent.click(product(ui, 0, FIRST.onHand));
    await settle(ui);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Sold one' }));
    await settle(ui);

    // Both windows replicate the one store, so both lists agree.
    expect(ui.getAllByRole('button', { name: `${FIRST.name}, ${FIRST.onHand - 1} on hand` })).toHaveLength(2);
    expect(ui.queryByRole('button', { name: `${FIRST.name}, ${FIRST.onHand} on hand` })).toBeNull();
    dispose();
  });
});
