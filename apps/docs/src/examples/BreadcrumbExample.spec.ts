import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';
import type { UiNode } from 'gesso-core';

import { CatalogueTrail } from './BreadcrumbExample';

const mount = () => renderTest(createComponent(CatalogueTrail, {}), { width: 720, height: 300 });

type Ui = ReturnType<typeof mount>;

/** The crumbs of a trail, by the landmark that holds them. */
function crumbsOf(ui: Ui, landmark: string): string[] {
  const nav = ui.getByRole('navigation', { name: landmark });
  return ui
    .getAllByRole('listitem')
    .filter(node => within(nav, node))
    .map(node => ui.getSemantics(node).label ?? nameOfChild(ui, node));
}

/** The link names inside one landmark, which is what Tab and Enter reach. */
function linksOf(ui: Ui, landmark: string): string[] {
  const nav = ui.getByRole('navigation', { name: landmark });
  return ui
    .getAllByRole('link')
    .filter(node => within(nav, node))
    .map(node => ui.getSemantics(node).label ?? '');
}

/** A listitem holding a link says nothing itself; the link inside it does. */
function nameOfChild(ui: Ui, listItem: UiNode): string {
  const link = ui.getAllByRole('link').find(node => within(listItem, node));
  return link === undefined ? '' : (ui.getSemantics(link).label ?? '');
}

function within(ancestor: UiNode, node: UiNode): boolean {
  for (let current: UiNode | null = node; current !== null; current = current.parent) {
    if (current === ancestor) {
      return true;
    }
  }
  return false;
}

const NAV = 'Catalogue';

/**
 * What the Breadcrumb page claims of its example: the last crumb is not
 * a link and takes no tab stop, following a crumb cuts the trail back
 * to it, a trail longer than `maxItems` folds its middle into one named
 * button, and pressing the button unfolds the trail in place and keeps
 * the keyboard inside it.
 */
describe('the docs breadcrumb example', () => {
  it('draws a named landmark holding a list of crumbs', () => {
    const ui = mount();

    expect(ui.getByRole('navigation', { name: NAV })).toBeTruthy();
    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', 'Products', 'Bowls']);
  });

  it('leaves the page you are on out of the links', () => {
    const ui = mount();

    expect(linksOf(ui, NAV)).toEqual(['Juniper', 'Products']);
    expect(ui.queryByRole('link', { name: 'Bowls' })).toBeNull();
    // Read as content: the listitem holding it is named by the words it draws.
    expect(ui.getByRole('listitem', { name: 'Bowls' })).toBeTruthy();
  });

  it('cuts the trail back to the crumb that was followed', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('link', { name: 'Products' }));
    ui.frame();

    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', 'Products']);
    expect(linksOf(ui, NAV)).toEqual(['Juniper']);
    expect(ui.getByRole('button', { name: 'Planters' })).toBeTruthy();
  });

  it('answers the keyboard on the crumb that has focus', () => {
    const ui = mount();

    ui.fireEvent.focus(ui.getByRole('link', { name: 'Juniper' }));
    ui.fireEvent.press('Enter');
    ui.frame();

    expect(crumbsOf(ui, NAV)).toEqual(['Juniper']);
  });

  it('folds a trail four deep into one crumb named for what it hides', () => {
    const ui = mount();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Fog bowl' }));
    ui.frame();

    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', '', 'Fog bowl']);
    const fold = ui.getByRole('button', { name: 'Show 2 hidden steps' });
    expect(ui.getSemantics(fold).states).toEqual(['collapsed']);
    expect(ui.getByText('$42.00, 39 in stock')).toBeTruthy();
  });

  it('unfolds the trail in place and keeps the keyboard inside it', () => {
    const ui = mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'Fog bowl' }));
    ui.frame();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Show 2 hidden steps' }));
    ui.frame();

    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', 'Products', 'Bowls', 'Fog bowl']);
    // The button that was pressed is gone, so focus is on the first crumb it revealed.
    expect(ui.querySemantics(ui.runtime.input.focus.focusedNode!)?.label).toBe('Products');

    ui.fireEvent.press('Enter');
    ui.frame();
    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', 'Products']);
  });

  it('fits a narrow page', () => {
    const ui = renderTest(createComponent(CatalogueTrail, {}), { width: 340, height: 300 });
    expect(crumbsOf(ui, NAV)).toEqual(['Juniper', 'Products', 'Bowls']);
  });
});
