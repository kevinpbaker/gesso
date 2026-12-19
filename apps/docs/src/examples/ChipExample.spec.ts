import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductFilters } from './ChipExample';

const mount = () => renderTest(createComponent(ProductFilters, {}), { width: 340, height: 340 });

/**
 * The page claims that a chip is a button whose `pressed` state follows
 * `selected`, that the count joins the name, that a controlled row has
 * one chip on at a time, that Space toggles a chip, and that a
 * disabled chip refuses.
 */
describe('the docs chip example', () => {
  it('announces each chip as a button, with its count in the name', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'All' })).toHaveSemantics({ states: ['pressed'] });
    expect(ui.getByRole('button', { name: 'Mugs, 6' })).toHaveSemantics({ states: [] });
    expect(ui.getByText('24 products')).toBeTruthy();
  });

  it('keeps one category on at a time', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Planters, 5' }));
    ui.frame();

    expect(ui.getByRole('button', { name: 'Planters, 5' })).toHaveSemantics({ states: ['pressed'] });
    expect(ui.getByRole('button', { name: 'All' })).toHaveSemantics({ states: [] });
    expect(ui.getByText('5 products')).toBeTruthy();
    expect(ui.getByText('Moss planter')).toBeTruthy();
  });

  it('toggles the low-stock chip with Space', () => {
    const ui = mount();
    const low = ui.getByRole('button', { name: 'Low stock' });

    ui.fireEvent.focus(low);
    ui.fireEvent.press(' ');
    ui.frame();

    expect(low).toHaveSemantics({ states: ['pressed'] });
    expect(ui.getByText('8 products')).toBeTruthy();
  });

  it('refuses a press on the disabled chip', () => {
    const ui = mount();
    const sale = ui.getByRole('button', { name: 'On sale' });

    ui.fireEvent.click(sale);
    ui.frame();

    expect(ui.getSemantics(sale).disabled).toBe(true);
    expect(sale).toHaveSemantics({ states: [] });
  });
});
