import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingQueue, TO_PACK } from './ToolbarExample';

const mount = () => renderTest(createComponent(PackingQueue, {}), { width: 340, height: 260 });

/**
 * The page claims that a toolbar with children is one named group whose
 * buttons stay ordinary buttons, each its own tab stop.
 */
describe('the docs toolbar example', () => {
  it('names the group once, and keeps its buttons as buttons', () => {
    const ui = mount();

    expect(ui.getByRole('toolbar')).toHaveSemantics({ role: 'toolbar', name: 'Packing queue actions' });
    for (const name of ['Pack all', 'Print labels', 'Undo']) {
      expect(ui.getByRole('button', { name })).toBeDefined();
    }
  });

  it('runs a button inside it like any other', () => {
    const ui = mount();
    expect(ui.getByText(`${TO_PACK.length} orders to pack`)).toBeDefined();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Pack all' }));
    ui.frame();

    expect(ui.getByText('0 orders to pack')).toBeDefined();
  });
});
