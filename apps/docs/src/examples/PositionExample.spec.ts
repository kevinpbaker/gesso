import { describe, expect, it } from 'vitest';

import type { LayoutBox } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDERS, RecentOrders } from './PositionExample';

const SIZE = { width: 420, height: 320 };

function mount(): Rendered {
  return renderTest(createComponent(RecentOrders, {}), SIZE);
}

/** Opens the panel for one order and returns where its button and its panel are seen. */
function open(ui: Rendered, index: number): { button: LayoutBox; panel: LayoutBox } {
  const row = ui.getByRole('listitem', { name: ORDERS[index].id });
  const button = ui.getAllByRole('button', { name: 'Details' }).find(each => isUnder(each, row))!;
  ui.fireEvent.click(button);
  ui.frame();
  ui.frame();
  return { button: ui.getVisibleBox(button), panel: ui.getVisibleBox(panelOf(ui, index)) };
}

function panelOf(ui: Rendered, index: number) {
  return ui.getByRole('group', { name: `Order ${ORDERS[index].id}` });
}

function isUnder(node: { parent: unknown }, ancestor: unknown): boolean {
  for (let at = node.parent; at !== null && at !== undefined; at = (at as { parent: unknown }).parent) {
    if (at === ancestor) {
      return true;
    }
  }
  return false;
}

/**
 * The overlays page claims: the panel opens beside its anchor, on the
 * side it asked for when there is room; it flips to the other side when
 * there is not; it is shifted to stay inside the viewport; and it
 * follows its anchor when the list scrolls.
 */
describe('the docs anchored overlay example', () => {
  it('opens under the button, its end edge on the button’s', () => {
    const ui = mount();
    const { button, panel } = open(ui, 0);

    expect(panel.y).toBe(button.y + button.height + 6);
    expect(panel.x + panel.width).toBeCloseTo(button.x + button.width, 6);
  });

  it('flips above a button with no room below it', () => {
    const ui = mount();
    const { button, panel } = open(ui, 5);

    expect(panel.y + panel.height).toBe(button.y - 6);
  });

  it('follows the button when the list scrolls', () => {
    const ui = mount();
    const before = open(ui, 1);
    const list = ui.getLayout(ui.getByRole('list', { name: 'Recent orders' }));

    ui.fireEvent.wheel({ x: list.x + 40, y: list.y + list.height / 2, deltaY: 30 });
    ui.frame();
    ui.frame();

    const button = ui.getVisibleBox(ui.getAllByRole('button', { name: 'Details' })[1]);
    const panel = ui.getVisibleBox(panelOf(ui, 1));
    expect(button.y).toBeLessThan(before.button.y);
    expect(panel.y - button.y).toBeCloseTo(before.panel.y - before.button.y, 6);
  });
});
