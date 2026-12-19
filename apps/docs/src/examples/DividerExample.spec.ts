import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductSummary } from './DividerExample';

const mount = () => renderTest(createComponent(ProductSummary, {}), { width: 340, height: 180 });

/**
 * The Divider page claims: a rule is a nameless `separator`, one pixel
 * thick, that spans its parent on the other axis, and a press on it
 * goes through to what is behind it.
 */
describe('the docs divider example', () => {
  it('announces each rule as a separator with no name', () => {
    const ui = mount();
    const rules = ui.getAllByRole('separator');

    expect(rules).toHaveLength(3);
    for (const rule of rules) {
      expect(ui.getSemantics(rule).label).toBeUndefined();
    }
  });

  it('draws one pixel across, the full length of its parent', () => {
    const ui = mount();
    const [horizontal, vertical] = ui.getAllByRole('separator').map(rule => ui.getLayout(rule));
    const facts = ui.getLayout(ui.getByText('In stock'));

    expect(horizontal.height).toBe(1);
    expect(horizontal.width).toBe(340 - 32);
    expect(vertical.width).toBe(1);
    // The row of facts is two lines high, and so is the rule in it.
    expect(vertical.height).toBeGreaterThan(facts.height);
  });

  it('is not hit testable', () => {
    const ui = mount();
    const [horizontal] = ui.getAllByRole('separator');

    expect(horizontal.properties.get('hitTestable')).toBe(false);
  });
});
