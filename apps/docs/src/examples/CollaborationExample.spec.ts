import { describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import {
  PACKERS,
  packingChannel,
  packingServer,
  packingSource,
  PackingTogether,
  TO_PACK
} from './CollaborationExample';

/** Both people's copies of the app, over one sync server in memory. */
function mount(): { ui: Rendered; dispose: () => void } {
  const server = packingServer();
  const tokens = PACKERS.map(packingChannel);
  const channels = createChannelRegistry(
    tokens.map((token, index) => ({ token, source: packingSource(server, PACKERS[index]) }))
  );
  const ui = renderTest(createComponent(PackingTogether, { tokens }), {
    width: 640,
    height: 400,
    channels: channels.registry
  });
  return { ui, dispose: () => channels.dispose() };
}

/** The checkbox for one order in one person's list, in the order the screens are drawn. */
function box(ui: Rendered, person: 0 | 1, order: number) {
  const customer = ui
    .getAllByRole('checkbox')
    .filter(node => ui.querySemantics(node)?.label?.startsWith(TO_PACK[order].id));
  return customer[person]!;
}

/** Lets the relay's frames, which arrive on later tasks, and the patches after them land. */
async function settle(ui: Rendered): Promise<void> {
  for (let round = 0; round < 5; round++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    ui.frame();
  }
}

describe('the docs collaboration example', () => {
  it('shows the server’s list on both screens, and each person sees the other', async () => {
    const { ui, dispose } = mount();
    await settle(ui);

    expect(ui.getAllByRole('checkbox')).toHaveLength(TO_PACK.length * 2);
    expect(ui.getByText(`Also here: ${PACKERS[1].name}`)).toBeDefined();
    expect(ui.getByText(`Also here: ${PACKERS[0].name}`)).toBeDefined();
    dispose();
  });

  it('reaches the other screen when one person packs an order', async () => {
    const { ui, dispose } = mount();
    await settle(ui);

    expect(box(ui, 1, 2)).toHaveSemantics({ states: [] });
    ui.fireEvent.click(box(ui, 0, 2));
    await settle(ui);

    expect(box(ui, 0, 2)).toHaveSemantics({ states: ['checked'] });
    expect(box(ui, 1, 2)).toHaveSemantics({ states: ['checked'] });
    dispose();
  });

  it('keeps offline edits, counts them, and merges both people’s work on reconnect', async () => {
    const { ui, dispose } = mount();
    await settle(ui);

    ui.fireEvent.click(ui.getAllByRole('switch', { name: 'Online' })[1]!);
    await settle(ui);
    ui.fireEvent.click(box(ui, 1, 3));
    ui.fireEvent.click(box(ui, 0, 2));
    await settle(ui);

    // Each edit applied where it was made, and only there.
    expect(ui.getByText('1 change waiting for the network')).toBeDefined();
    expect(box(ui, 1, 3)).toHaveSemantics({ states: ['checked'] });
    expect(box(ui, 0, 3)).toHaveSemantics({ states: [] });
    expect(box(ui, 1, 2)).toHaveSemantics({ states: [] });

    ui.fireEvent.click(ui.getAllByRole('switch', { name: 'Online' })[1]!);
    await settle(ui);

    // Back online, both edits are on both screens and nothing is waiting.
    for (const person of [0, 1] as const) {
      expect(box(ui, person, 2)).toHaveSemantics({ states: ['checked'] });
      expect(box(ui, person, 3)).toHaveSemantics({ states: ['checked'] });
    }
    expect(ui.queryByText('1 change waiting for the network')).toBeNull();
    dispose();
  });
});
