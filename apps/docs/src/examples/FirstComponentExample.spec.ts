import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { BasketCount } from './FirstComponentExample';
import { findProduct } from './sample';

/**
 * The page's claims: the input reaches the screen, a click writes the
 * count into the caption that is already there, and the button's label
 * is the name a screen reader reads.
 */
describe('the docs first component', () => {
  it('shows the product it is given, and counts when its button is pressed', () => {
    const product = findProduct('prd-01')!.name;
    const ui = renderTest(createComponent(BasketCount, { product }), { width: 340, height: 200 });

    expect(ui.getByText('Speckled mug')).toBeDefined();
    expect(ui.getByRole('button')).toHaveSemantics({ role: 'button', name: 'Add one' });
    const caption = ui.getByText('0 in your basket');

    ui.fireEvent.click(ui.getByRole('button'));
    ui.fireEvent.click(ui.getByRole('button'));
    ui.frame();

    // The same node, holding new text: nothing was built again.
    expect(ui.getByText('2 in your basket')).toBe(caption);
  });

  it('falls back to its default when no product is passed', () => {
    const ui = renderTest(createComponent(BasketCount, {}), { width: 340, height: 200 });

    expect(ui.getByText('Mug')).toBeDefined();
  });
});
