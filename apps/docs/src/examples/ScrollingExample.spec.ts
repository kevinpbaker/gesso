import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ROW_HEIGHT, STOCK, StockList } from './ScrollingExample';

function mount(): Rendered {
  return renderTest(createComponent(StockList, {}), { width: 400, height: 300 });
}

/** The list's own scroll offset, as the engine settled it. */
function offset(ui: Rendered): number {
  return ui.explain(ui.getByRole('list', { name: 'Stock' })).scroll?.scrollY ?? 0;
}

function wheel(ui: Rendered, deltaY: number): void {
  const box = ui.getLayout(ui.getByRole('list', { name: 'Stock' }));
  ui.fireEvent.wheel({ x: box.x + box.width / 2, y: box.y + box.height / 2, deltaY });
  ui.frame();
  ui.frame();
}

/**
 * The Overflow and scrolling page claims: a scroll view gives every row
 * the height it asked for, though they do not fit; a wheel moves the
 * offset, which `scrollPosition` reports; writing the bound cell scrolls
 * the list; and an offset past the end is clamped to the content.
 */
describe('the docs scrolling example', () => {
  it('keeps every row at its own height, more than the list can show', () => {
    const ui = mount();
    const rows = ui.getAllByRole('listitem');
    const list = ui.getLayout(ui.getByRole('list', { name: 'Stock' }));

    expect(rows).toHaveLength(STOCK.length);
    expect(rows.every(row => ui.getLayout(row).height === ROW_HEIGHT)).toBe(true);
    expect(STOCK.length * ROW_HEIGHT).toBeGreaterThan(list.height);
  });

  it('shows the button once a wheel moves the list, and the button takes it back', () => {
    const ui = mount();
    expect(ui.queryByRole('button', { name: 'Back to top' })).toBeNull();

    wheel(ui, 120);
    expect(offset(ui)).toBeGreaterThan(0);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Back to top' }));
    ui.frame();
    ui.frame();

    expect(offset(ui)).toBe(0);
    expect(ui.queryByRole('button', { name: 'Back to top' })).toBeNull();
  });

  it('clamps a wheel past the end to the content that is there', () => {
    const ui = mount();
    wheel(ui, 100_000);

    const list = ui.getByRole('list', { name: 'Stock' });
    const scroll = ui.explain(list).scroll!;
    // The list stops where its content ends, not a wheel's worth of
    // empty space below it.
    expect(scroll.scrollY).toBe(scroll.contentHeight - ui.getLayout(list).height);
  });
});
