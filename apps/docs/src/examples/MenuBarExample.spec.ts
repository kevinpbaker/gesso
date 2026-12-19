import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { nodesUnder, renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { RECENT, ShopMenuBar } from './MenuBarExample';

const mount = () => renderTest(createComponent(ShopMenuBar, {}), { width: 340, height: 300 });

type Ui = ReturnType<typeof mount>;

/** The rows of the open panel, in order, whatever their role. */
function openItems(ui: Ui): string[] {
  const menu = ui.queryByRole('menu');
  if (menu === null) return [];
  return nodesUnder(menu)
    .filter(node => ['menuitem', 'menuitemcheckbox'].includes(ui.querySemantics(node)?.role ?? ''))
    .map(node => ui.getSemantics(node).label ?? '');
}

/**
 * The page claims the bar is one stop that opens nothing until asked,
 * that the arrows walk from one menu to the next with a panel open,
 * that a letter opens the menu it names, that a disabled command is
 * stepped over, that a setting is a checked `menuitemcheckbox`, and
 * that Escape closes to the bar.
 */
describe('the docs menu bar example', () => {
  it('opens nothing until asked, and walks to the next menu with the arrows', () => {
    const ui = mount();
    expect(ui.getByRole('menubar')).toBeTruthy();
    expect(ui.queryByRole('menu')).toBeNull();

    ui.fireEvent.focus(ui.getByRole('menubar'));
    ui.fireEvent.keyDown('ArrowDown');
    ui.frame();
    expect(openItems(ui)).toEqual(['Mark as packed', 'Mark as shipped', 'Refund']);

    ui.fireEvent.keyDown('ArrowRight');
    ui.frame();
    expect(openItems(ui)).toEqual(['Show refunded orders', 'Show customer names']);
  });

  it('chooses a command, and then steps over it once it no longer applies', () => {
    const ui = mount();
    ui.fireEvent.focus(ui.getByRole('menubar'));
    ui.fireEvent.keyDown('ArrowDown');
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.getAllByText('Packed').length).toBeGreaterThan(0);

    ui.fireEvent.focus(ui.getByRole('menubar'));
    ui.fireEvent.keyDown('ArrowDown');
    ui.fireEvent.keyDown('Enter');
    ui.frame();
    expect(ui.getAllByText('Shipped').length).toBeGreaterThan(0);
  });

  it('opens the menu a letter names, and ticks a setting', () => {
    const ui = mount();
    ui.fireEvent.focus(ui.getByRole('menubar'));
    ui.fireEvent.keyDown('v');
    ui.frame();

    const refunded = ui.getByRole('menuitemcheckbox', { name: 'Show refunded orders' });
    expect(refunded).toHaveSemantics({ states: ['checked'] });

    ui.fireEvent.keyDown('Escape');
    ui.frame();
    expect(ui.queryByRole('menu')).toBeNull();
    expect(ui.getByText(RECENT[0].id)).toBeTruthy();
  });
});
