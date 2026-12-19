import { describe, expect, it } from 'vitest';

import { OverlayService, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OrderMenu } from './MenuExample';

const mount = () => renderTest(createComponent(OrderMenu, {}), { width: 340, height: 320 });

const entries = (ui: Rendered) => ui.runtime.services.get(OverlayService).entries.value;
const items = (ui: Rendered) => ui.getAllByRole('menuitem').map(node => ui.getSemantics(node).label);

/** The row the highlight is painted on, read off its background colour. */
function highlighted(ui: Rendered): string[] {
  return ui
    .getAllByRole('menuitem')
    .filter(node => node.properties.get('backgroundColor') === 'controlBackgroundHovered')
    .map(node => ui.getSemantics(node).label ?? '');
}

function openMenu(ui: Rendered): void {
  ui.fireEvent.click(ui.getByRole('button', { name: 'Actions' }));
  ui.frame();
}

/**
 * The page claims a menu draws nothing until opened, hangs off an
 * anchor cell, walks its items with the arrows over a disabled one,
 * chooses with Enter, closes on Escape, and announces a named `menu` of
 * `menuitem`s.
 */
describe('the docs menu example', () => {
  it('draws nothing until opened, then hangs off the anchor cell', () => {
    const ui = mount();
    expect(ui.queryByRole('menu')).toBeNull();

    openMenu(ui);

    expect(entries(ui)[0].anchor).toBe(ui.getByRole('button', { name: 'Actions' }));
    expect(ui.getByRole('menu')).toHaveSemantics({ role: 'menu', name: 'Order #4999 actions' });
    expect(items(ui)).toEqual(['Mark as packed', 'Mark as shipped', 'Print label', 'Cancel order', 'Refund']);
  });

  it('walks over the disabled item and chooses with Enter', async () => {
    const ui = mount();
    openMenu(ui);
    expect(highlighted(ui)).toEqual(['Mark as packed']);

    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowDown');
    ui.frame();
    expect(highlighted(ui)).toEqual(['Refund']);

    ui.fireEvent.press('Enter');
    await ui.settle();
    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByText('Status: Refunded')).toBeDefined();
  });

  it('closes on Escape without choosing', async () => {
    const ui = mount();
    openMenu(ui);

    ui.fireEvent.press('Escape');
    await ui.settle();

    expect(entries(ui)).toHaveLength(0);
    expect(ui.getByText('Status: Paid')).toBeDefined();
  });
});
