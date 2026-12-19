import { afterEach, describe, expect, it } from 'vitest';

import { createChannelRegistry, createComponent, diffProjection } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import {
  createPackingDesk,
  DESK,
  Packing,
  packingSource,
  PackingScreen,
  tapChannel,
  type PackingDesk
} from './BarrierExample';

interface Mounted {
  ui: Rendered;
  desk: PackingDesk;
  /** Every message that has crossed the barrier, newest last. */
  wire: () => readonly string[];
}

let dispose: (() => void) | null = null;

function mount(): Mounted {
  const desk = createPackingDesk();
  const tap = tapChannel(packingSource(desk));
  const channels = createChannelRegistry([{ token: Packing, worker: tap.handle }]);
  const ui = renderTest(createComponent(PackingScreen, { traffic: tap.traffic }), {
    width: 640,
    height: 340,
    channels: channels.registry
  });
  ui.runtime.deferPatchesFrom(channels.registry.all());
  dispose = () => channels.dispose();
  return { ui, desk, wire: () => tap.traffic.value };
}

afterEach(() => {
  dispose?.();
  dispose = null;
});

const unpacked = DESK.filter(row => !row.packed);
const first = unpacked[0]!;

/**
 * The page claims an asymmetry: typed commands go one way, patches come
 * back the other, and nothing else crosses. The tap is a real port
 * between the two ends, so the spec reads the traffic.
 */
describe('the docs barrier example', () => {
  it("draws the token's initial value before any patch has arrived", () => {
    const { ui } = mount();
    expect(ui.getByText('Loading the desk')).toBeDefined();
  });

  it('sends a typed command one way and receives patches the other', async () => {
    const { ui, desk, wire } = mount();
    await ui.findByText(`${unpacked.length} of ${DESK.length} to pack`);

    ui.fireEvent.click(ui.getByRole('checkbox', { name: new RegExp(`^${first.id} `) }));

    await ui.findByText(`${unpacked.length - 1} of ${DESK.length} to pack`);
    expect(desk.orders.value.find(row => row.id === first.id)!.packed).toBe(true);

    const traffic = wire();
    // The first answer: both keys, published in one task, in one message.
    expect(traffic.slice(0, 2)).toEqual(['↑ sync', '↓ splice orders, set summary']);
    // A command carries all of its arguments.
    expect(traffic).toContain(`↑ setPacked("${first.id}", true)`);
    // What comes back is a patch at the path that changed, with the
    // derived summary in the same message.
    const at = DESK.indexOf(first);
    expect(traffic).toContain(`↓ set orders[${at}].packed, set summary`);
    expect(traffic.every(line => line.startsWith('↑') || line.startsWith('↓'))).toBe(true);
  });

  it('follows a change the view never asked for', async () => {
    const { ui, desk } = mount();
    await ui.findByText(`${unpacked.length} of ${DESK.length} to pack`);

    for (const row of unpacked) {
      desk.setPacked(row.id, true);
    }

    await ui.findByText('Everything is packed');
  });

  it('describes a change to one row as a patch to one row', () => {
    const before = DESK.map(row => ({ ...row, packed: false }));
    const after = before.map((row, index) => (index === 1 ? { ...row, packed: true } : row));

    expect(diffProjection('orders', before, after)).toEqual([
      { op: 'set', projection: 'orders', path: [1, 'packed'], value: true }
    ]);
  });
});
