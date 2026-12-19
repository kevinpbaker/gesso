import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderDesk } from './PanelGroupExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const divider = (name: string) => ui.getByRole('separator', { name: `Resize ${name}` });
const value = (name: string) => ui.getSemantics(divider(name)).valueNow;

async function press(key: string, modifiers: { shift?: boolean } = {}) {
  ui.fireEvent.press(key, modifiers);
  await ui.settle();
}

async function mount() {
  ui = renderTest(createComponent(OrderDesk, {}), { width: 720, height: 420 });
  await ui.settle();
}

/**
 * The PanelGroup page claims the arrows move a divider, Enter and the
 * button fold the order list away and back, a double click puts a panel
 * back, and the activity log is a group inside the first.
 */
describe('the docs panel group example', () => {
  it('moves a divider ten pixels with an arrow, fifty with Shift', async () => {
    await mount();
    ui.fireEvent.focus(divider('Orders'));
    await press('ArrowRight');
    expect(value('Orders')).toBe(140);
    await press('ArrowRight', { shift: true });
    expect(value('Orders')).toBe(190);
  });

  it('folds the order list away with Enter, and the button brings it back', async () => {
    await mount();
    ui.fireEvent.focus(divider('Orders'));
    await press('Enter');
    expect(value('Orders')).toBe(0);
    expect(ui.getSemantics(divider('Orders')).states).toEqual(['collapsed']);
    ui.fireEvent.click(ui.getByRole('button', { name: 'Show orders' }));
    await ui.settle();
    expect(value('Orders')).toBe(130);
  });

  it('puts the customer panel back on a double click', async () => {
    await mount();
    ui.fireEvent.focus(divider('Customer'));
    await press('End');
    expect(value('Customer')).toBe(200);
    ui.fireEvent.doubleClick(divider('Customer'));
    await ui.settle();
    expect(value('Customer')).toBe(120);
  });

  it('has the activity log under the order, in a group of its own', async () => {
    await mount();
    ui.fireEvent.focus(divider('Activity'));
    await press('ArrowUp');
    expect(value('Activity')).toBe(90);
  });
});
