import { describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { CheckoutChoices } from './RadioGroupExample';

const mount = () => renderTest(createComponent(CheckoutChoices, {}), { width: 340, height: 300 });

/** The options a screen reader would report as chosen, across both groups. */
function chosen(ui: Rendered): string[] {
  return ui
    .getAllByRole('radio')
    .filter((node: UiNode) => (ui.getSemantics(node).states ?? []).includes('checked'))
    .map((node: UiNode) => ui.getSemantics(node).label ?? '');
}

/**
 * The page claims each group is one `radiogroup` whose arrows move the
 * choice, that they wrap and step over a disabled option, that Home and
 * End go to the ends, and that a disabled option refuses a click. Each
 * is a test, driven through the keys the keyboard table names.
 */
describe('the docs radio group example', () => {
  it('announces two groups and every option in them', () => {
    const ui = mount();

    expect(ui.getByRole('radiogroup', { name: 'Delivery' })).toHaveSemantics({ role: 'radiogroup' });
    expect(ui.getByRole('radiogroup', { name: 'Glaze' })).toHaveSemantics({ role: 'radiogroup' });
    expect(ui.getAllByRole('radio')).toHaveLength(7);
    expect(chosen(ui)).toEqual(['Standard, 5 days, free', 'Speckled oat']);
  });

  it('moves the choice with the arrows, and the shipping line follows', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('radiogroup', { name: 'Delivery' }));
    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();

    expect(chosen(ui)).toEqual(['Express, 2 days, $12.00', 'Speckled oat']);
    expect(ui.getByText('Shipping $12.00')).toBeDefined();
  });

  it('steps over the disabled courier and wraps, and answers Home and End', () => {
    const ui = mount();
    ui.fireEvent.focus(ui.getByRole('radiogroup', { name: 'Delivery' }));

    ui.fireEvent.keyDown('End');
    ui.frame();
    expect(chosen(ui)[0]).toBe('Pick up at the studio');

    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(chosen(ui)[0]).toBe('Standard, 5 days, free');

    ui.fireEvent.keyDown('ArrowUp');
    ui.frame();
    expect(chosen(ui)[0]).toBe('Pick up at the studio');

    ui.fireEvent.keyDown('Home');
    ui.frame();
    expect(chosen(ui)[0]).toBe('Standard, 5 days, free');
  });

  it('refuses a click on a disabled option, and keeps the uncontrolled value to itself', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Same-day courier' }));
    ui.frame();
    expect(chosen(ui)).toEqual(['Standard, 5 days, free', 'Speckled oat']);

    ui.fireEvent.click(ui.getByRole('radio', { name: 'Moss' }));
    ui.frame();
    expect(chosen(ui)).toEqual(['Standard, 5 days, free', 'Moss']);
  });
});
