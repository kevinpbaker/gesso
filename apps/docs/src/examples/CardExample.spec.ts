import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { LOW_STOCK, ORDER, OrderCards } from './CardExample';

const mount = () => renderTest(createComponent(OrderCards, {}), { width: 340, height: 440 });

/**
 * The Card page claims: a card is a `group` named by its `title`, or
 * by `label` when it draws its own heading, and what is inside it keeps
 * its own roles.
 */
describe('the docs card example', () => {
  it('names a card by its title', () => {
    const ui = mount();

    expect(ui.getByRole('group', { name: `Order ${ORDER.id}` })).toHaveSemantics({
      role: 'group',
      name: `Order ${ORDER.id}`
    });
    expect(ui.getByText(`Order ${ORDER.id}`)).toBeDefined();
  });

  it('names a card by its label when it draws its own heading', () => {
    const ui = mount();

    expect(ui.getByRole('group', { name: 'Low stock' })).toBeDefined();
    expect(LOW_STOCK.length).toBeGreaterThan(0);
    expect(ui.getByText(`${LOW_STOCK[0].name}: ${LOW_STOCK[0].onHand} left`)).toBeDefined();
  });

  it('leaves the controls inside a card as they are', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'Mark as shipped' })).toBeDefined();
    expect(ui.getByRole('button', { name: 'Print packing slip' })).toBeDefined();
  });
});
