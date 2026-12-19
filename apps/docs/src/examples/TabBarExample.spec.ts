import { afterEach, describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { StudioNotes } from './TabBarExample';

let ui: Rendered;
afterEach(() => ui?.unmount());

const names = () => ui.getAllByRole('tab').map(node => ui.getSemantics(node).label);

async function press(key: string, modifiers: { meta?: boolean; shift?: boolean } = {}) {
  ui.fireEvent.press(key, modifiers);
  await ui.settle();
}

async function mount() {
  ui = renderTest(createComponent(StudioNotes, {}), { width: 640, height: 300 });
  await ui.settle();
  ui.fireEvent.focus(ui.getByRole('tablist', { name: 'Open notes' }));
  await ui.settle();
}

/**
 * The TabBar page claims the arrows select, Delete closes and hands over to the
 * neighbour, Mod+Shift and an arrow move, F2 renames, and + opens a new
 * note. Each is a test.
 */
describe('the docs tab bar example', () => {
  it('names each tab with its folder and says which is unsaved', async () => {
    await mount();
    expect(ui.getSemantics(ui.getByRole('tab', { name: 'glazes.md' })).description).toMatch(/studio.*unsaved/);
  });

  it('selects with the arrows', async () => {
    await mount();
    await press('ArrowRight');
    expect(ui.getByText('Celadon: two dips, fired to cone 10.')).toBeDefined();
  });

  it('closes with Delete and selects the neighbour', async () => {
    await mount();
    await press('Delete');
    expect(names()).toEqual(['glazes.md', 'classes.md', 'returns.md']);
    expect(ui.getByText('Celadon: two dips, fired to cone 10.')).toBeDefined();
  });

  it('moves the selected tab with Mod+Shift and an arrow', async () => {
    await mount();
    await press('ArrowRight', { meta: true, shift: true });
    expect(names()).toEqual(['glazes.md', 'shipping.md', 'classes.md', 'returns.md']);
  });

  it('renames with F2', async () => {
    await mount();
    await press('F2');
    ui.fireEvent.type('delivery.md');
    await ui.settle();
    await press('Enter');
    expect(names()[0]).toBe('delivery.md');
    expect(ui.getAllByText('delivery.md').length).toBeGreaterThan(0);
  });

  it('opens a new note from +', async () => {
    await mount();
    ui.fireEvent.click(ui.getByRole('button', { name: 'New note' }));
    await ui.settle();
    expect(names().at(-1)).toBe('Untitled-1');
    expect(ui.getAllByText('Untitled-1').length).toBeGreaterThan(0);
  });
});
