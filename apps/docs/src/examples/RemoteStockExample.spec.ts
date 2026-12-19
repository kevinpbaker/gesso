import { afterEach, describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { createStudioServer, linkOverSocket, LowStock, StudioStock } from './RemoteStockExample';

let dispose: (() => void) | null = null;

function mount() {
  const server = createStudioServer();
  const link = linkOverSocket(server);
  const channels = createChannelRegistry([{ token: StudioStock, worker: link.handle }]);
  const ui: Rendered = renderTest(createComponent(LowStock, {}), {
    width: 640,
    height: 360,
    channels: channels.registry
  });
  dispose = () => channels.dispose();
  return { ui, server, link };
}

afterEach(() => {
  dispose?.();
  dispose = null;
});

/**
 * The page claims a channel served from another process works as one
 * served from a worker, over a transport that carries only strings.
 */
describe('the docs remote channel example', () => {
  it('draws the server’s rows, which reached the page as text frames', async () => {
    const { ui, server, link } = mount();
    const first = server.levels.value[0]!;

    await ui.findByText(first.name);
    expect(link.received.value).toBeGreaterThan(0);
  });

  it('sends a command across and gets the change back as a patch', async () => {
    const { ui, server } = mount();
    const first = server.levels.value[0]!;
    await ui.findByText(first.name);

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Add 12' })[0]!);

    await ui.findByText(`${first.onHand + 12} on hand, reorder at ${first.reorderAt}`);
    expect(server.levels.value[0]!.onHand).toBe(first.onHand + 12);
  });
});
