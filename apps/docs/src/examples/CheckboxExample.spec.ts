import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { CheckoutOptions } from './CheckboxExample';

const mount = () => renderTest(createComponent(CheckoutOptions, {}), { width: 340, height: 280 });

/**
 * The page claims the row is a `checkbox` named by its label, that an
 * unticked required box is announced as invalid, that a controlled box
 * moves with the application's cell, that an uncontrolled one keeps its
 * own value, that Space and Enter toggle, and that a disabled box
 * refuses. Each is a test.
 */
describe('the docs checkbox example', () => {
  it('announces every box by role, name and state', () => {
    const ui = mount();

    expect(ui.getAllByRole('checkbox')).toHaveLength(4);
    expect(ui.getByRole('checkbox', { name: 'I have read the care card' })).toHaveSemantics({
      role: 'checkbox',
      states: ['invalid', 'required']
    });
    expect(ui.getByRole('checkbox', { name: 'Email me a receipt' })).toHaveSemantics({ states: ['checked'] });
    expect(ui.getByRole('checkbox', { name: 'Insure the parcel' })).toHaveSemantics({ disabled: true, states: [] });
  });

  it('moves the total with the controlled gift wrap box', () => {
    const ui = mount();
    expect(ui.getByText('Total $42.00')).toBeDefined();

    ui.fireEvent.click(ui.getByRole('checkbox', { name: 'Gift wrap, $4.00' }));
    ui.frame();

    expect(ui.getByRole('checkbox', { name: 'Gift wrap, $4.00' })).toHaveSemantics({ states: ['checked'] });
    expect(ui.getByText('Total $46.00')).toBeDefined();
  });

  it('stops calling the care card invalid once it is ticked', () => {
    const ui = mount();
    const care = ui.getByRole('checkbox', { name: 'I have read the care card' });

    ui.fireEvent.click(care);
    ui.frame();

    expect(care).toHaveSemantics({ states: ['checked', 'required'] });
  });

  it('toggles from Space and from Enter', () => {
    const ui = mount();
    const receipt = ui.getByRole('checkbox', { name: 'Email me a receipt' });
    ui.fireEvent.focus(receipt);

    ui.fireEvent.press(' ');
    ui.frame();
    expect(receipt).toHaveSemantics({ states: [] });

    ui.fireEvent.press('Enter');
    ui.frame();
    expect(receipt).toHaveSemantics({ states: ['checked'] });
  });

  it('takes neither a click nor a key while disabled', () => {
    const ui = mount();
    const insure = ui.getByRole('checkbox', { name: 'Insure the parcel' });

    ui.fireEvent.click(insure);
    ui.fireEvent.focus(insure);
    ui.fireEvent.press(' ');
    ui.frame();

    expect(insure).toHaveSemantics({ states: [] });
  });
});
