import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Cells } from './CellsExample';

/**
 * Three claims, one per kind of value: own state changes one line and
 * not the other, an input from the parent changes both, and the derived
 * total follows either without being stored anywhere.
 */
describe('the docs cells example', () => {
  it('opens on one of each, priced in dollars', () => {
    const ui = renderTest(createComponent(Cells, {}), { width: 340, height: 300 });

    expect(ui.getByText('Speckled mug')).toBeDefined();
    expect(ui.getByText('$32.00')).toBeDefined();
    expect(ui.getByText('Fog bowl')).toBeDefined();
    expect(ui.getByText('$42.00')).toBeDefined();
  });

  it('keeps each line’s own quantity to itself', () => {
    const ui = renderTest(createComponent(Cells, {}), { width: 340, height: 300 });
    ui.fireEvent.click(ui.getByLabel('Increase Speckled mug quantity'));
    ui.frame();

    // The mug line moved to two; the bowl line is still one, so the two
    // cells are separate.
    expect(ui.getByText('$64.00')).toBeDefined();
    expect(ui.getByText('$42.00')).toBeDefined();
  });

  it('follows an input the parent changes, on both lines at once', () => {
    const ui = renderTest(createComponent(Cells, {}), { width: 340, height: 300 });

    ui.fireEvent.click(ui.getByLabel('EUR'));
    ui.frame();

    expect(ui.getByText('€29.44')).toBeDefined();
    expect(ui.getByText('€38.64')).toBeDefined();
  });
});
