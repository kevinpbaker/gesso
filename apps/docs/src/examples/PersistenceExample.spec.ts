import { describe, expect, it } from 'vitest';

import { createComponent, MemoryStorage } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { PackingSlipSettings, SLIP_DEFAULTS } from './PersistenceExample';

function mount(storage: MemoryStorage): Rendered {
  return renderTest(createComponent(PackingSlipSettings, { storage }), { width: 460, height: 300 });
}

/**
 * The page claims the settings survive a reload: a fresh mount on the
 * same store reads back what the last one wrote, and shows the defaults
 * until it has.
 */
describe('the docs persistence example', () => {
  it('shows the defaults while the stored record is read', async () => {
    const ui = mount(new MemoryStorage());
    expect(ui.getByText('Restoring your settings')).toBeDefined();
    expect(ui.getByRole('switch', { name: 'Include a glaze care card' })).toHaveSemantics({ states: ['checked'] });

    await ui.findByText('Saved on this device');
  });

  it('comes back after a reload with what was changed', async () => {
    const storage = new MemoryStorage();
    const first = mount(storage);
    await first.findByText('Saved on this device');

    first.fireEvent.click(first.getByRole('switch', { name: 'Include a glaze care card' }));
    first.frame();
    first.unmount();
    await Promise.resolve();

    // A new mount on the same store is what a reload is.
    const second = mount(storage);
    await second.findByText('Saved on this device');

    expect(second.getByRole('switch', { name: 'Include a glaze care card' })).toHaveSemantics({ states: [] });
    expect(JSON.parse((await storage.read('packing-slip')).value!)).toEqual({ ...SLIP_DEFAULTS, careCard: false });
  });

  it('starts from the defaults when the stored record is from another version', async () => {
    const storage = new MemoryStorage();
    await storage.write('packing-slip', JSON.stringify({ note: 'old shape' }));

    const ui = mount(storage);
    await ui.findByText('Saved on this device');

    expect(ui.getByRole('switch', { name: 'Include a glaze care card' })).toHaveSemantics({ states: ['checked'] });
  });
});
