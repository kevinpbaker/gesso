import { afterEach, describe, expect, it } from 'vitest';

import { createComponent, MemoryStorage } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';

import { PackingDesk } from './DockLayoutExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

async function mount(storage = new MemoryStorage()) {
  ui = renderTest(createComponent(PackingDesk, { storage }), { width: 640, height: 420 });
  await ui.settle();
}
const middle = (name: string) => {
  const box = ui.getVisibleBox(ui.getByRole('tab', { name }));
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
async function drag(name: string, to: { x: number; y: number }) {
  const from = middle(name);
  ui.fireEvent.pointerDown(from.x, from.y);
  ui.fireEvent.pointerMove(from.x + 10, from.y);
  ui.fireEvent.pointerMove(to.x, to.y);
  ui.fireEvent.pointerUp(to.x, to.y);
  await ui.settle();
}
const boxOf = (name: string) => ui.getLayout(ui.getByRole('tabpanel', { name }));
const press = async (name: string) => {
  ui.fireEvent.click(ui.getByRole('button', { name }));
  await ui.settle();
};

/**
 * The DockLayout page claims a tab dropped at a side splits a group, one
 * dropped on tabs joins them, the note keeps its text wherever it goes,
 * the arrangement comes back after a restart, and the buttons open a
 * closed panel and put everything back.
 */
describe('the docs dock layout example', () => {
  it('splits a group at its side, and keeps what is in the panel that moved', async () => {
    await mount();
    const note = () => ui.getByRole('textbox', { name: 'For the packers' });
    ui.fireEvent.click(ui.getByRole('tab', { name: 'Note' }));
    await ui.settle();
    ui.fireEvent.focus(note());
    ui.fireEvent.type('Twice. ');
    await ui.settle();
    const written = ui.getSemantics(note()).valueText;
    const packing = middle('Packing');

    await drag('Note', { x: 610, y: packing.y + 90 });

    expect(boxOf('Note').x).toBeGreaterThan(boxOf('Packing').x);
    expect(ui.getSemantics(note()).valueText).toBe(written);
    expect(written).toContain('Twice.');
  });

  it('joins the tabs a tab is dropped on', async () => {
    await mount();
    await drag('Orders', middle('Packing'));
    expect(ui.getAllByRole('tablist')).toHaveLength(2);
    expect(boxOf('Orders').x).toBe(0);
  });

  it('comes back as it was left', async () => {
    const storage = new MemoryStorage();
    await mount(storage);
    await drag('Orders', middle('Packing'));
    ui.unmount();
    await mount(storage);
    expect(ui.getAllByRole('tablist')).toHaveLength(2);
  });

  it('opens a closed panel again, and puts everything back', async () => {
    await mount();
    ui.fireEvent.focus(ui.getAllByRole('tablist')[2]!);
    ui.fireEvent.press('Delete');
    await ui.settle();
    expect(ui.queryByRole('tab', { name: 'Low stock' })).toBeNull();
    await press('Low stock');
    expect(boxOf('Low stock').x).toBe(0);
    await press('Reset');
    expect(boxOf('Low stock').x).toBeGreaterThan(0);
  });
});
