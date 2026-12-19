import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductRow, SHELF, Shelf } from './InputsOutputsExample';
import type { Product } from './sample';

const SIZE = { width: 360, height: 320 };
const [MUG, BOWL] = SHELF;

/**
 * The page's claims, one test each: an input follows the Observable a
 * parent passed, an optional input holds its default until its source
 * speaks, `emit` reaches the parent's handler or nobody, and
 * `into(subject)` turns many rows' outputs into one stream.
 */
describe('the docs inputs and outputs example', () => {
  it('follows the Observable the parent passed, rather than reading it once', () => {
    const product = new BehaviorSubject<Product>(MUG);
    const ui = renderTest(createComponent(ProductRow, { product, onAdd: () => {} }), SIZE);

    expect(ui.getByText('Speckled mug')).toBeDefined();

    product.next(BOWL);
    ui.frame();

    expect(ui.getByText('Fog bowl')).toBeDefined();
    expect(ui.queryByText('Speckled mug')).toBeNull();
  });

  it('holds the default for an optional input, and gives it up when the source speaks', () => {
    const inBasket = new BehaviorSubject<number | undefined>(undefined);
    const ui = renderTest(createComponent(ProductRow, { product: MUG, inBasket, onAdd: () => {} }), SIZE);

    expect(ui.getByText('$32.00')).toBeDefined();

    inBasket.next(2);
    ui.frame();

    expect(ui.getByText('$32.00 · 2 in basket')).toBeDefined();
  });

  it('reaches the parent’s handler with emit', () => {
    const added: string[] = [];
    const ui = renderTest(
      createComponent(ProductRow, { product: MUG, onAdd: product => added.push(product.name) }),
      SIZE
    );

    ui.fireEvent.click(ui.getByRole('button', { name: 'Add Speckled mug' }));
    ui.frame();

    expect(added).toEqual(['Speckled mug']);
  });

  it('emits into nobody when the parent passed no handler', () => {
    const ui = renderTest(createComponent(ProductRow, { product: MUG } as never), SIZE);

    expect(() => {
      ui.fireEvent.click(ui.getByRole('button', { name: 'Add Speckled mug' }));
      ui.frame();
    }).not.toThrow();
  });

  it('gathers every row’s output into one stream for the parent', () => {
    const ui = renderTest(createComponent(Shelf, {}), SIZE);

    expect(ui.getByText('Your basket is empty')).toBeDefined();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Add Speckled mug' }));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Add Speckled mug' }));
    ui.fireEvent.click(ui.getByRole('button', { name: 'Add Fog bowl' }));
    ui.frame();

    expect(ui.getByText('3 items · $106.00')).toBeDefined();
    expect(ui.getByText('$32.00 · 2 in basket')).toBeDefined();
  });
});
