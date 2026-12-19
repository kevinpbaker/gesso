import { BehaviorSubject } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { Box, Text, type UiSemanticsRecord } from 'gesso-core';
import { LazyList } from 'gesso-components';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ALL_ORDERS, OrderList, TO_PACK } from './LazyListExample';

const SIZE = { width: 460, height: 330 };

function list(): Rendered {
  return renderTest(createComponent(OrderList, {}), SIZE);
}

/** The rows that exist right now. */
function rows(ui: Rendered): UiSemanticsRecord[] {
  return ui.getAllByRole('listitem').map(node => ui.getSemantics(node));
}

/** The order number at the start of each row that exists right now, top to bottom. */
function ids(ui: Rendered): string[] {
  return ui.getAllByRole('listitem').map(node => ui.textOf(node)[0]);
}

function chosen(ui: Rendered): number | undefined {
  ui.frame();
  return rows(ui).find(record => record.states?.includes('selected'))?.posInSet;
}

/**
 * What the LazyList page claims of its example: the list mounts a window
 * of its rows; every mounted row reports its real place and the real
 * count; a new view changes the count and redraws the mounted rows in
 * place; the keyboard walks the whole list and scrolls to a row that is
 * not mounted; and a choice the application writes does not scroll.
 */
describe('the docs lazy list example', () => {
  it('mounts a window of the orders, and each row says where it really sits', () => {
    const ui = list();

    const mounted = rows(ui);
    expect(mounted.length).toBeGreaterThan(0);
    expect(mounted.length).toBeLessThan(20);
    expect(ids(ui)[0]).toBe(ALL_ORDERS[0].id);
    expect(mounted[0].posInSet).toBe(1);
    expect(mounted[0].setSize).toBe(ALL_ORDERS.length);
    expect(ui.getByRole('list')).toHaveSemantics({ role: 'list', name: 'Orders' });
  });

  it('follows a new count, and redraws the mounted rows for a new revision', () => {
    const ui = list();

    ui.fireEvent.click(ui.getByRole('radio', { name: 'To pack' }));
    ui.frame();

    expect(rows(ui)[0].setSize).toBe(TO_PACK.length);
    expect(ids(ui)[0]).toBe(TO_PACK[0].id);
    expect(ui.getByRole('list').properties.get('scrollY') ?? 0).toBe(0);
  });

  it('walks the whole list from the keyboard and scrolls to a row that is not mounted', () => {
    const ui = list();
    const node = ui.getByRole('list');
    ui.fireEvent.focus(node);
    ui.frame();

    ui.fireEvent.press('ArrowDown');
    expect(chosen(ui)).toBe(1);
    ui.fireEvent.press('ArrowDown');
    expect(chosen(ui)).toBe(2);
    ui.fireEvent.press('ArrowUp');
    expect(chosen(ui)).toBe(1);
    // A page is ten rows.
    ui.fireEvent.press('PageDown');
    expect(chosen(ui)).toBe(11);

    ui.fireEvent.press('End');
    expect(chosen(ui)).toBe(ALL_ORDERS.length);
    expect(node.properties.get('scrollY')).toBeGreaterThan(0);
    expect(ids(ui)).toContain(ALL_ORDERS.at(-1)!.id);
    expect(rows(ui).length).toBeLessThan(20);

    ui.fireEvent.press('Home');
    expect(chosen(ui)).toBe(1);
    expect(node.properties.get('scrollY')).toBe(0);
  });

  it('does not scroll for a choice the application wrote itself', () => {
    const index = new BehaviorSubject(0);
    const ui = renderTest(
      createComponent(LazyList, {
        label: 'Orders',
        count: ALL_ORDERS.length,
        height: 168,
        estimatedItemExtent: 28,
        selectedIndex: index,
        item: (row: number) => Box({ height: 28 }, Text({ text: ALL_ORDERS[row].id }))
      }),
      SIZE
    );

    index.next(150);
    ui.frame();
    expect(ui.getByRole('list').properties.get('scrollY') ?? 0).toBe(0);
    expect(ui.textOf()).not.toContain(ALL_ORDERS[150].id);
  });
});
