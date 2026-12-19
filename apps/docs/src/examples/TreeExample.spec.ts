import { describe, expect, it } from 'vitest';

import type { UiSemanticsRecord } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Catalogue } from './TreeExample';

const SIZE = { width: 460, height: 340 };

function tree(): Rendered {
  return renderTest(createComponent(Catalogue, {}), SIZE);
}

/** The rows the tree has now, in the order they are drawn. */
function items(ui: Rendered): UiSemanticsRecord[] {
  return ui.getAllByRole('treeitem').map(node => ui.getSemantics(node));
}

function labels(ui: Rendered): (string | undefined)[] {
  return items(ui).map(record => record.label);
}

/** The row the tree reports as chosen, by name. */
function chosen(ui: Rendered): string | undefined {
  return items(ui).find(record => record.states?.includes('selected'))?.label;
}

/** The line under the tree that describes the chosen row. */
function line(ui: Rendered): string | undefined {
  return ui.textOf().find(text => text.includes(': '));
}

const MUGS = ['Speckled mug', 'Fog mug', 'Moss mug', 'Tall latte mug', 'Espresso cup', 'Juniper mug'];

/**
 * What the Tree page claims of its example: only the open part of the
 * model has rows; a row says how deep it is and where it sits among its
 * siblings; a press and the buttons open and close branches; the chosen
 * key survives a collapse; and the arrow keys do what the keyboard
 * table says.
 */
describe('the docs tree example', () => {
  it('renders the open part of the model, and says how deep each row is', () => {
    const ui = tree();

    expect(ui.getByRole('tree')).toHaveSemantics({ role: 'tree', name: 'Catalogue' });
    expect(labels(ui)).toEqual(['Mugs', ...MUGS, 'Bowls', 'Plates', 'Planters', 'Glazes']);
    expect(items(ui).map(record => record.level)).toEqual([1, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1]);
    // Among siblings, as ARIA means it, rather than the row number.
    expect(items(ui)[7]).toMatchObject({ posInSet: 2, setSize: 5 });
    expect(items(ui)[2]).toMatchObject({ posInSet: 2, setSize: 6 });
    // A branch says which way it is; a leaf says nothing about opening.
    expect(items(ui)[0].states).toEqual(['expanded']);
    expect(items(ui)[7].states).toEqual(['collapsed']);
    expect(items(ui)[1].states).toBeUndefined();
  });

  it('opens and closes a branch from a press, and describes the chosen row', () => {
    const ui = tree();

    ui.fireEvent.click(ui.getByRole('treeitem', { name: 'Bowls' }));
    ui.frame();
    expect(labels(ui).slice(7, 13)).toEqual([
      'Bowls',
      'Fog bowl',
      'Noodle bowl',
      'Cereal bowl',
      'Serving bowl',
      'Speckled bowl'
    ]);
    expect(chosen(ui)).toBe('Bowls');
    expect(line(ui)).toBe('Bowls: 5 products');

    ui.fireEvent.click(ui.getByRole('treeitem', { name: 'Fog bowl' }));
    ui.frame();
    expect(line(ui)).toBe('Fog bowl: $42.00, 39 in stock');

    ui.fireEvent.click(ui.getByRole('treeitem', { name: 'Bowls' }));
    ui.frame();
    expect(labels(ui)).not.toContain('Fog bowl');
  });

  it('expands and collapses everything from a button, because the app owns the set', () => {
    const ui = tree();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Collapse all' }));
    ui.frame();
    expect(labels(ui)).toEqual(['Mugs', 'Bowls', 'Plates', 'Planters', 'Glazes']);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Expand all' }));
    ui.frame();
    expect(labels(ui).slice(0, 3)).toEqual(['Mugs', 'Speckled mug', 'Fog mug']);
    expect(items(ui).every(record => record.states?.includes('collapsed') !== true)).toBe(true);
  });

  it('keeps a chosen key whose row was collapsed away, and starts again from the top', () => {
    const ui = tree();
    ui.fireEvent.focus(ui.getByRole('tree'));
    ui.frame();
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowRight');
    ui.frame();
    expect(chosen(ui)).toBe('Speckled mug');

    ui.fireEvent.click(ui.getByRole('button', { name: 'Collapse all' }));
    ui.frame();
    // The key is still the chosen one, and no visible row answers to it.
    expect(line(ui)).toMatch(/^Speckled mug: /);
    expect(chosen(ui)).toBeUndefined();

    ui.fireEvent.press('ArrowDown');
    ui.frame();
    expect(chosen(ui)).toBe('Mugs');
  });

  it('walks and opens with the keys the keyboard table lists', () => {
    const ui = tree();
    ui.fireEvent.focus(ui.getByRole('tree'));
    ui.frame();
    const press = (key: string): void => {
      ui.fireEvent.press(key);
      ui.frame();
    };

    press('ArrowDown');
    expect(chosen(ui)).toBe('Mugs');
    // Mugs is open already, so Right steps into it rather than opening it.
    press('ArrowRight');
    expect(chosen(ui)).toBe('Speckled mug');
    // From a leaf, Left steps out to the parent; on an open branch it closes it.
    press('ArrowLeft');
    expect(chosen(ui)).toBe('Mugs');
    press('ArrowLeft');
    expect(labels(ui)).not.toContain('Speckled mug');

    press('ArrowDown');
    expect(chosen(ui)).toBe('Bowls');
    press('ArrowRight');
    expect(labels(ui)).toContain('Fog bowl');
    press('ArrowUp');
    expect(chosen(ui)).toBe('Mugs');

    press('End');
    expect(chosen(ui)).toBe('Glazes');
    // Clamped rather than wrapped.
    press('ArrowDown');
    expect(chosen(ui)).toBe('Glazes');
    press('Home');
    expect(chosen(ui)).toBe('Mugs');
  });
});
