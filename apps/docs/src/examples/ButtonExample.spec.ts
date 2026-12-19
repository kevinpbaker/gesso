import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderActions } from './ButtonExample';

const mount = () => renderTest(createComponent(OrderActions, {}), { width: 340, height: 260 });

/**
 * The page claims that `label` is both the words and the name, that a
 * press calls `onClick`, and that a disabled button refuses the press.
 */
describe('the docs button example', () => {
  it('names each button by its label', () => {
    const ui = mount();

    for (const name of ['Mark as packed', 'Print label', 'Refund', 'Email customer']) {
      expect(ui.getByRole('button', { name })).toBeDefined();
    }
  });

  it('packs the order and then refuses a second press', () => {
    const ui = mount();
    expect(ui.getByText('Status: Paid')).toBeDefined();

    const pack = ui.getByRole('button', { name: 'Mark as packed' });
    ui.fireEvent.click(pack);
    ui.frame();
    expect(ui.getByText('Status: Packed')).toBeDefined();
    expect(ui.getSemantics(pack).disabled).toBe(true);
  });
});
