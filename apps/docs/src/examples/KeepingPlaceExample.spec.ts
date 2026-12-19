import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { juniper } from './sample';
import { OrderFeed, PAGE } from './KeepingPlaceExample';

function mount(): Rendered {
  const ui = renderTest(createComponent(OrderFeed, {}), { width: 400, height: 300 });
  ui.frame();
  return ui;
}

/** The oldest order on screen before the press. */
const FIRST = juniper.orders[juniper.orders.length - PAGE].id;

/**
 * The keeping-place page claims that `keepInPlace`, called before a
 * change, holds a node where it is seen: earlier orders arrive above
 * the one the reader was on, and that order does not move on screen.
 */
describe('the docs keeping place example', () => {
  it('adds earlier orders above without moving the one on screen', () => {
    const ui = mount();
    const before = ui.getVisibleBox(ui.getByRole('listitem', { name: FIRST }));

    ui.fireEvent.click(ui.getByRole('button', { name: 'Show earlier orders' }));
    ui.frame();
    ui.frame();

    expect(ui.getAllByRole('listitem')).toHaveLength(PAGE * 2);
    const after = ui.getVisibleBox(ui.getByRole('listitem', { name: FIRST }));
    expect(after.y).toBe(before.y);
    // It did move in the layout: the feed scrolled to make up for it.
    expect(ui.getLayout(ui.getByRole('listitem', { name: FIRST })).y).toBeGreaterThan(before.y);
  });
});
