import { afterEach, describe, expect, it } from 'vitest';

import type { UiNode } from 'gesso-core';
import { createComponent, serve, type RowQuery } from 'gesso-framework';
import { renderTest, serveForTest, type Rendered, type ServedForTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { Stockroom, StockroomScreen, type StockroomCommands } from './RecipeServerRowsExample';
import { shelves, stockroom } from './RecipeServerRowsStore';

let served: ServedForTest | undefined;
afterEach(() => served?.dispose());

const PIECES = shelves(20_000);

/** The screen over the stockroom, served as an application worker would, with every range it asked for. */
async function mount(pieces = PIECES) {
  const asked: RowQuery<string>[] = [];
  const store = stockroom(pieces);
  const page: StockroomCommands['page'] = query => {
    asked.push(query);
    return store.commands.page(query);
  };
  served = serveForTest([serve(Stockroom, { ...store, commands: { ...store.commands, page } })]);
  const ui = renderTest(createComponent(StockroomScreen, {}), {
    width: 420,
    height: 420,
    channels: served.registry
  });
  await ui.findByText(`${pieces.length.toLocaleString('en-US')} pieces`);
  ui.frame();
  return { ui, asked };
}

const cells = (ui: Rendered): (string | undefined)[] =>
  ui.getAllByRole('gridcell').map(node => ui.getSemantics(node).label);
/** Runs frames until nothing in the grid is loading. */
async function loaded(ui: Rendered): Promise<void> {
  const busy = (): boolean => ui.getSemantics(ui.getByRole('grid')).states?.includes('busy') ?? false;
  await served!.settle(() => {
    ui.frame();
    return !busy();
  });
  ui.frame();
}
const press = (ui: Rendered, key: string, modifiers?: { ctrl?: boolean; alt?: boolean; shift?: boolean }): void => {
  ui.fireEvent.press(key, modifiers);
  ui.frame();
};
const header = (ui: Rendered, name: string): UiNode => ui.getByRole('columnheader', { name });

/**
 * What the page claims: a screenful is asked for and not the data, the
 * stockroom does the sorting and the filtering, and a count is drawn as
 * it is typed and put back when the stockroom refuses it.
 */
describe('the server rows recipe', () => {
  it('asks for a page, not the data, and for the last page when the person goes there', async () => {
    const { ui, asked } = await mount();
    expect(asked).toEqual([{ start: 0, limit: 100, sort: null, filter: '' }]);
    expect(cells(ui).slice(0, 4)).toEqual(['1', PIECES[0].product, PIECES[0].shelf, String(PIECES[0].count)]);

    ui.fireEvent.focus(ui.getByRole('grid'));
    press(ui, 'End', { ctrl: true });
    await loaded(ui);
    expect(cells(ui)).toContain('20000');
    expect(asked.length).toBeLessThan(5);
  });

  it('has the stockroom sort and filter', async () => {
    const { ui, asked } = await mount();
    ui.fireEvent.click(header(ui, 'Count'));
    ui.fireEvent.click(header(ui, 'Count'));
    await loaded(ui);
    expect(asked.at(-1)!.sort).toEqual({ column: 'count', direction: 'descending' });
    expect(cells(ui)[3]).toBe('60');

    ui.fireEvent.focus(ui.getByRole('textbox', { name: 'Find a product' }));
    ui.fireEvent.type('bowl');
    // The question waits until the typing has stopped.
    await served!.settle(() => asked.at(-1)!.filter === 'bowl');
    const bowls = PIECES.filter(piece => piece.product.toLowerCase().includes('bowl'));
    await ui.findByText(`${bowls.length.toLocaleString('en-US')} pieces`);
    ui.frame();
    // One question for the word, not one for each letter.
    expect([...new Set(asked.map(query => query.filter))]).toEqual(['', 'bowl']);
    expect(cells(ui)[1]!.toLowerCase()).toContain('bowl');
    expect(cells(ui)[3]).toBe('60');
  });

  it('draws a new count at once, and puts back one the stockroom refuses', async () => {
    const { ui } = await mount();
    ui.fireEvent.focus(ui.getByRole('grid'));
    press(ui, 'End');
    press(ui, '7');
    press(ui, 'Enter');
    expect(cells(ui)[3]).toBe('7');
    await served!.settle(() => served!.get(Stockroom).view.saves.value === 1);
    ui.frame();
    expect(cells(ui)[3]).toBe('7');

    press(ui, '1');
    ui.fireEvent.type('00');
    press(ui, 'Enter');
    expect(cells(ui)[7]).toBe('100');
    await ui.findByText('A shelf holds 99 pieces, so 100 was not saved.');
    ui.frame();
    expect(cells(ui)[7]).toBe(String(PIECES[1].count));
    // The screen says it, so it is not in the error log as well.
    expect(served!.errors).toEqual([]);

    press(ui, 'x');
    press(ui, 'Enter');
    await ui.findByText('"x" is not a count.');
    expect(cells(ui)[11]).toBe(String(PIECES[2].count));
  });

  it('sorts, filters and edits a million rows', async () => {
    const { ui, asked } = await mount(shelves(1_000_000));
    ui.fireEvent.focus(ui.getByRole('grid'));
    press(ui, 'End');
    press(ui, 'ArrowDown', { alt: true, shift: true });
    await loaded(ui);
    expect(cells(ui)[3]).toBe('60');
    press(ui, '3');
    press(ui, 'Enter');
    await served!.settle(() => served!.get(Stockroom).view.saves.value === 1);
    press(ui, 'End', { ctrl: true });
    await loaded(ui);
    expect(cells(ui).at(-1)).toBe('0');
    expect(asked.length).toBeLessThan(10);
  });
});
