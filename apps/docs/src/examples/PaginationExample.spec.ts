import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ORDERS, OrderPages, PAGE_COUNT } from './PaginationExample';

const mount = () => renderTest(createComponent(OrderPages, {}), { width: 720, height: 360 });

/**
 * The Pagination page claims five things about `Pagination`: that the strip is a
 * named landmark, that each numbered control is named as a sentence
 * while the screen shows a numeral, that the current page is
 * `current` rather than only painted, that the ends are disabled
 * rather than absent, and that an ellipsis is never drawn where a
 * single page would do. Each is a test here, reached the way an
 * assistive technology reaches it.
 */
describe('the docs pagination example', () => {
  it('fits a narrow page', () => {
    const ui = renderTest(createComponent(OrderPages, {}), { width: 340, height: 360 });
    expect(ui.getByRole('button', { name: 'Next page' })).toBeTruthy();
  });

  it('is a landmark with a name of its own', () => {
    const ui = mount();

    expect(ui.getByRole('navigation')).toHaveSemantics({ role: 'navigation', name: 'Order pages' });
  });

  it('names each numbered control as a sentence and draws it as a numeral', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'Page 4' })).toBeTruthy();
    expect(ui.getByText('4')).toBeTruthy();
    // Never "…" where one page would have done: on page 1, page 2 is
    // drawn, and the pages before the last are behind the elision.
    expect(ui.getByRole('button', { name: 'Page 2' })).toBeTruthy();
    expect(ui.queryByRole('button', { name: `Page ${PAGE_COUNT - 1}` })).toBeNull();
  });

  it('marks the page you are on as current', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'Page 1' })).toHaveSemantics({ states: ['current'] });
    expect(ui.getSemantics(ui.getByRole('button', { name: 'Page 2' })).states ?? []).toEqual([]);
  });

  it('disables the ends rather than removing them', () => {
    const ui = mount();

    expect(ui.getByRole('button', { name: 'Previous page', disabled: true })).toBeTruthy();
    expect(ui.getByRole('button', { name: 'Next page', disabled: false })).toBeTruthy();
  });

  it('moves the rows and the strip together', () => {
    const ui = mount();

    expect(ui.getByText(`Showing 1 to 8 of ${ORDERS.length} orders`)).toBeTruthy();
    expect(ui.getByText(ORDERS[0].id)).toBeTruthy();
    expect(ui.queryByText(ORDERS[8].id)).toBeNull();

    ui.fireEvent.click(ui.getByRole('button', { name: 'Next page' }));
    ui.frame();

    expect(ui.getByText(`Showing 9 to 16 of ${ORDERS.length} orders`)).toBeTruthy();
    expect(ui.getByText(ORDERS[8].id)).toBeTruthy();
    expect(ui.getByRole('button', { name: 'Page 2' })).toHaveSemantics({ states: ['current'] });
    // Previous is reachable now, and it was not before.
    expect(ui.getByRole('button', { name: 'Previous page', disabled: false })).toBeTruthy();
  });

  it('reaches the far end by name, and stops there', () => {
    const ui = mount();

    // From page 1 the last page is drawn, so it is one press away.
    ui.fireEvent.click(ui.getByRole('button', { name: `Page ${PAGE_COUNT}` }));
    ui.frame();

    const first = (PAGE_COUNT - 1) * 8 + 1;
    expect(ui.getByText(`Showing ${first} to ${ORDERS.length} of ${ORDERS.length} orders`)).toBeTruthy();
    expect(ui.getByRole('button', { name: 'Next page', disabled: true })).toBeTruthy();
    // The mirror of the first page: the page before the last is drawn
    // rather than elided, because an ellipsis there would stand for it alone.
    expect(ui.getByRole('button', { name: `Page ${PAGE_COUNT - 1}` })).toBeTruthy();
    expect(ui.queryByRole('button', { name: 'Page 2' })).toBeNull();
  });
});
