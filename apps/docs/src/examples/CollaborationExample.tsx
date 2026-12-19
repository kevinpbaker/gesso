import { percent, type UiChild } from 'gesso-core';
import { Checkbox, Switch } from 'gesso-components';
import { channel, computed, Each, type ChannelToken, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, juniper, type Order, type TeamMember } from './sample';
import {
  createMemoryRelay,
  createRoom,
  Doc,
  snapshot,
  type ConnectionState,
  type MemoryRelay,
  YMap
} from './syncPackage';

/** The two people packing today: the shop's owner and its shipping lead. */
export const PACKERS: readonly TeamMember[] = [
  juniper.team.find(member => member.role === 'Owner')!,
  juniper.team.find(member => member.role === 'Shipping')!
];

/** The four most recent orders that are paid or packed and not yet shipped: today's packing list. */
export const TO_PACK: readonly Order[] = juniper.orders
  .filter(order => order.status === 'Paid' || order.status === 'Packed')
  .slice(-4);

/** The shared document's name on the sync server. */
export const PACKING_ROOM = 'packing-list';

// #region contract
/** One order on the packing list, as plain data. */
export interface PackingRow {
  readonly id: string;
  readonly customer: string;
  readonly packed: boolean;
}

export interface PackingView {
  rows: readonly PackingRow[];
  connection: ConnectionState;
  unsent: number;
  /** The names of everyone else with the list open. */
  others: readonly string[];
}

export interface PackingCommands {
  togglePacked(id: string): void;
  setOnline(online: boolean): void;
}

export type PackingToken = ChannelToken<PackingView, PackingCommands>;

/**
 * The packing list's channel. An application has one; this page runs
 * two people's copies of the application in one worker, so each copy
 * gets a channel of its own name.
 */
export function packingChannel(person: TeamMember): PackingToken {
  return channel<PackingView, PackingCommands>(`docs-packing-${person.id}`, {
    rows: [],
    connection: 'offline',
    unsent: 0,
    others: []
  });
}
// #endregion contract

/** A sync server in memory, already holding today's list, as a real server would. */
export function packingServer(): MemoryRelay {
  const relay = createMemoryRelay();
  const orders = relay.doc(PACKING_ROOM).getArray<YMap<unknown>>('orders');
  relay.doc(PACKING_ROOM).transact(() => {
    for (const order of TO_PACK) {
      const row = new YMap<unknown>();
      row.set('id', order.id);
      row.set('customer', findCustomer(order.customerId)?.name ?? '');
      row.set('packed', order.status === 'Packed');
      orders.push([row]);
    }
  });
  return relay;
}

// #region room
/**
 * One person's copy of the application's data: a room on the shared
 * document, served as a channel. In an application this is in the
 * application worker, and the transport is `websocketTransport`.
 */
export function packingSource(relay: MemoryRelay, person: TeamMember) {
  const room = createRoom(new Doc(), { transport: relay.transport(PACKING_ROOM), presence: { name: person.name } });
  const orders = room.doc.getArray<YMap<unknown>>('orders');

  return {
    view: {
      rows: snapshot(orders, type => type.toJSON() as PackingRow[]),
      connection: room.connection,
      unsent: room.unsent,
      others: computed(() => room.peers.value.map(peer => String((peer.presence as { name?: string }).name ?? '')))
    },
    commands: {
      togglePacked: (id: string) =>
        room.transact('Mark packed', () => {
          const row = orders.toArray().find(entry => entry.get('id') === id);
          row?.set('packed', row.get('packed') !== true);
        }),
      setOnline: (online: boolean) => (online ? room.reconnect() : room.disconnect())
    }
  };
}
// #endregion room

// #region screen
/**
 * The packing list as one person sees it. It reads plain data from a
 * channel and sends commands, and cannot tell that the data is shared.
 */
export function PackingList(
  inputs: Inputs<{ token: PackingToken; person: TeamMember }>,
  ctx: ComponentContext
): UiChild {
  const person = inputs.person.value;
  const packing = ctx.channel(inputs.token.value);
  const online = computed(() => packing.view.connection.value !== 'offline');
  const saved = computed(() => {
    const waiting = packing.view.unsent.value;
    if (waiting > 0) return `${waiting} ${waiting === 1 ? 'change' : 'changes'} waiting for the network`;
    return online.value ? 'All changes saved' : 'Offline';
  });
  const others = computed(() => {
    const names = packing.view.others.value;
    return names.length === 0 ? 'Nobody else is here' : `Also here: ${names.join(', ')}`;
  });

  return (
    <column gap={8} padding={14} flexGrow={1} flexBasis={260} borderRadius={10} backgroundColor="surface">
      <row gap={8} y="center">
        <column flexGrow={1} gap={2}>
          <text text={person.name} textStyle="label" />
          <text text={others} textStyle="bodySmall" color="textMuted" />
        </column>
        <Switch label="Online" checked={online} onChange={next => packing.send.setOnline(next)} />
      </row>
      <Each of={packing.view.rows} by="id">
        {row => (
          <Checkbox
            label={`${row.id} for ${row.customer}`}
            checked={row.packed}
            onChange={() => packing.send.togglePacked(row.id)}
          />
        )}
      </Each>
      <text text={saved} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion screen

/** Both people's screens, side by side where there is room. */
export function PackingTogether(inputs: Inputs<{ tokens: readonly PackingToken[] }>): UiChild {
  const tokens = inputs.tokens.value;
  return (
    <row gap={12} padding={12} flexWrap="wrap" y="start" width={percent(100)} height={percent(100)}>
      <PackingList token={tokens[0]} person={PACKERS[0]} />
      <PackingList token={tokens[1]} person={PACKERS[1]} />
    </row>
  );
}
