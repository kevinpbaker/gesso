import { describe, expect, it } from 'vitest';

import type { UiSemanticsRecord } from 'gesso-core';
import { createComponent, createShellHistory, RouterService, type ShellRequest } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { OPEN, RAIL_ROUTES, ShopAdmin, TO_PACK } from './NavigationRailExample';

function mount(width = 560): Rendered {
  const ui = renderTest(createComponent(ShopAdmin, {}), { width, height: 340, routes: RAIL_ROUTES });
  // The shell's half of routing, played by the test with a memory
  // history, as the routing example's spec plays it.
  const router = ui.runtime.services.get(RouterService);
  const history = createShellHistory({ mode: 'memory' });
  router.setHistory(history);
  history.onChange(url => router.applyUrl(url));
  ui.frame();
  return ui;
}

function url(ui: Rendered): string {
  return ui.runtime.services.get(RouterService).url.value;
}

function rows(ui: Rendered): UiSemanticsRecord[] {
  return ui.getAllByRole('treeitem').map(node => ui.getSemantics(node));
}

/** The rows the rail marks as the current page. */
function current(ui: Rendered): (string | undefined)[] {
  return rows(ui)
    .filter(record => record.states?.includes('current'))
    .map(record => record.label);
}

/**
 * What the NavigationRail page claims of its example: the rail shows
 * where the router is, a press asks the router to go and the rail
 * follows the url, a modified press opens the page somewhere new, the
 * arrows move focus and only Enter navigates, the group starts open,
 * the badges say what they count, and collapsing keeps every name.
 */
describe('the docs navigation rail example', () => {
  it('starts on the orders, with the group open, the badges named and Orders current', () => {
    const ui = mount();

    expect(url(ui)).toBe('/orders');
    expect(ui.getByRole('navigation')).toHaveSemantics({ role: 'navigation', name: 'Shop' });
    expect(rows(ui).map(record => record.label)).toEqual([
      'Orders',
      'Products',
      'Customers',
      'Inbox',
      'Studio',
      'Classes',
      'Team',
      'Settings'
    ]);
    expect(current(ui)).toEqual(['Orders']);
    expect(ui.getSemantics(ui.getByRole('treeitem', { name: 'Orders' })).description).toBe(`${TO_PACK} to pack`);
    expect(ui.getSemantics(ui.getByRole('treeitem', { name: 'Inbox' })).description).toBe(`${OPEN} open`);
    expect(ui.getByText(`${TO_PACK} paid orders to pack.`)).toBeTruthy();
  });

  it('navigates on a press, and marks the page the router landed on', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('treeitem', { name: 'Classes' }));
    ui.frame();

    expect(url(ui)).toBe('/studio/classes');
    expect(current(ui)).toEqual(['Classes']);
    expect(ui.getByText('9 classes this week.')).toBeTruthy();
  });

  it('follows a navigation that did not come from the rail', () => {
    const ui = mount();

    ui.runtime.services.get(RouterService).navigate('/settings');
    ui.frame();

    expect(current(ui)).toEqual(['Settings']);
  });

  it('moves focus with the arrows and navigates only on Enter', () => {
    const ui = mount();
    ui.fireEvent.focus(ui.getByRole('treeitem', { name: 'Orders' }));
    ui.frame();

    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('ArrowDown');
    ui.frame();
    expect(ui.getByRole('treeitem', { name: 'Studio' })).toHaveFocus();
    expect(url(ui)).toBe('/orders');

    ui.fireEvent.press('ArrowRight');
    ui.fireEvent.press('ArrowDown');
    ui.fireEvent.press('Enter');
    ui.frame();
    expect(url(ui)).toBe('/studio/team');
    expect(current(ui)).toEqual(['Team']);
  });

  it('opens a page somewhere new on a Cmd-click or Ctrl-Enter, and stays where it is', () => {
    const ui = mount();
    const requests: ShellRequest[] = [];
    ui.runtime.onShellRequest(request => requests.push(request));

    ui.fireEvent.click(ui.getByRole('treeitem', { name: 'Inbox' }), { modifiers: { meta: true } });
    ui.fireEvent.focus(ui.getByRole('treeitem', { name: 'Settings' }));
    ui.fireEvent.press('Enter', { ctrl: true });
    ui.frame();

    expect(requests.filter(request => request.type === 'openRoute')).toEqual([
      { type: 'openRoute', url: '/inbox' },
      { type: 'openRoute', url: '/settings' }
    ]);
    expect(url(ui)).toBe('/orders');
    expect(current(ui)).toEqual(['Orders']);
  });

  it('collapses to icons and keeps every row named', () => {
    const ui = mount(340);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Hide labels' }));
    ui.frame();

    expect(ui.queryByText('Products')).toBeNull();
    expect(rows(ui).map(record => record.label)).toContain('Products');
    expect(ui.getByRole('button', { name: 'Show labels' })).toBeTruthy();
  });
});
