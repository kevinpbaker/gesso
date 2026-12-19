import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';

import { ShippingBoxes } from './InspectorExample';

const SIZE = { width: 340, height: 400 };

/** What the inspector page claims about its example. */
describe('the docs inspector example', () => {
  it('shows one box’s values, and Mixed where the two chosen differ', () => {
    const ui = renderTest(createComponent(ShippingBoxes, {}), SIZE);
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Height' })).valueText).toBe('15 cm');
    ui.fireEvent.click(ui.getByLabel('Both'));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Height' })).valueText).toBe('Mixed');
    // The two boxes are as wide as each other, so width is not mixed.
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Width' })).valueText).toBe('30 cm');
  });

  it('moves each chosen box from its own value on an arrow', () => {
    const ui = renderTest(createComponent(ShippingBoxes, {}), SIZE);
    ui.fireEvent.click(ui.getByLabel('Both'));
    ui.frame();
    ui.fireEvent.focus(ui.getByRole('spinbutton', { name: 'Height' }));
    ui.fireEvent.keyDown('ArrowUp', { shift: true });
    ui.frame();
    ui.fireEvent.click(ui.getByLabel('Small box'));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Height' })).valueText).toBe('25 cm');
    ui.fireEvent.click(ui.getByLabel('Large box'));
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Height' })).valueText).toBe('35 cm');
  });

  it('takes a value typed in another unit', () => {
    const ui = renderTest(createComponent(ShippingBoxes, {}), SIZE);
    const height = ui.getByRole('spinbutton', { name: 'Height' });
    ui.fireEvent.focus(height);
    ui.fireEvent.keyDown('End');
    ui.fireEvent.keyDown('Home', { shift: true });
    for (const character of '10 in') {
      ui.fireEvent.type(character);
    }
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.getSemantics(ui.getByRole('spinbutton', { name: 'Height' })).valueText).toBe('25.4 cm');
  });
});
