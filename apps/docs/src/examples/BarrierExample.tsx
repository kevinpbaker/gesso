import { BehaviorSubject, type Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { percent, type UiChild } from 'gesso-core';
import { Button, Checkbox } from 'gesso-components';
import {
  defineChannel,
  Each,
  isChannelClientMessage,
  isChannelHostMessage,
  provide,
  type ChannelPort,
  type ChannelSource,
  type CommandsOf,
  type ComponentContext,
  type Inputs,
  type Patch,
  type ViewOf,
  type WorkerHandle
} from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** One order on the packing desk, already flat for the screen. */
export interface PackRow {
  readonly id: string;
  readonly customer: string;
  readonly items: number;
  readonly packed: boolean;
}

// #region contract
/**
 * The barrier, declared once. Both threads import this and nothing else
 * of each other's. The view's values are what the screen draws before
 * the first patch, so a channel still loading says so in its own shape.
 */
export const Packing = defineChannel('docs-packing', {
  view: { orders: [] as readonly PackRow[], summary: 'Loading the desk' },
  commands: {} as {
    /** Marks an order packed, or not. @param id The order, such as `#4999`. */
    setPacked(id: string, packed: boolean): void;
    /** Puts every order back on the desk unpacked. */
    reset(): void;
  }
});
// #endregion contract

export type PackingView = ViewOf<typeof Packing>;
export type PackingCommands = CommandsOf<typeof Packing>;

/** The four newest orders that are paid or packed: the desk's morning. */
export const DESK: readonly PackRow[] = juniper.orders
  .filter(order => order.status === 'Paid' || order.status === 'Packed')
  .slice(-4)
  .reverse()
  .map(order => ({
    id: order.id,
    customer: findCustomer(order.customerId)?.name ?? '',
    items: order.lines.reduce((sum, line) => sum + line.quantity, 0),
    packed: order.status === 'Packed'
  }));

// #region store
/**
 * The application: plain RxJS, no framework import, nothing here that
 * knows a screen exists. In a real project this is an api client and
 * the models above it, in the application worker.
 */
export function createPackingDesk(seed: readonly PackRow[] = DESK) {
  const orders = new BehaviorSubject<readonly PackRow[]>(seed);
  const summary: Observable<string> = orders.pipe(
    map(rows => {
      const left = rows.filter(row => !row.packed).length;
      return left === 0 ? 'Everything is packed' : `${left} of ${rows.length} to pack`;
    })
  );
  return {
    orders,
    summary,
    setPacked(id: string, packed: boolean): void {
      orders.next(orders.value.map(row => (row.id === id ? { ...row, packed } : row)));
    },
    reset(): void {
      orders.next(seed.map(row => ({ ...row, packed: false })));
    }
  };
}

export type PackingDesk = ReturnType<typeof createPackingDesk>;

/** One Observable per view key and one handler per command: the whole seam. */
export function packingSource(desk: PackingDesk): ChannelSource<PackingView, PackingCommands> {
  return {
    view: { orders: desk.orders, summary: desk.summary },
    commands: { setPacked: (id, packed) => desk.setPacked(id, packed), reset: () => desk.reset() }
  };
}
// #endregion store

/** How many lines of traffic the panel keeps. */
const LINES = 6;

export interface ChannelTap {
  /** Registered with `useChannel(Packing, { worker })`. */
  readonly handle: WorkerHandle;
  /** Every message that has crossed, newest last. */
  readonly traffic: BehaviorSubject<readonly string[]>;
}

// #region tap
/**
 * Stands on the wire between the replica and the provider. A port is
 * `postMessage` plus `onmessage`, so this relays both directions and
 * writes down what went past, as the devtools' action log does.
 */
export function tapChannel(source: ChannelSource<PackingView, PackingCommands>): ChannelTap {
  const traffic = new BehaviorSubject<readonly string[]>([]);
  const ports: MessagePort[] = [];
  const record = (line: string | null): void => {
    if (line !== null) {
      traffic.next([...traffic.value, line].slice(-LINES));
    }
  };
  const handle: WorkerHandle = {
    open(): MessagePort {
      const view = new MessageChannel();
      const data = new MessageChannel();
      view.port2.onmessage = event => {
        record(describe(event.data));
        data.port1.postMessage(event.data);
      };
      data.port1.onmessage = event => {
        record(describe(event.data));
        view.port2.postMessage(event.data);
      };
      provide(Packing, source, data.port2 as unknown as ChannelPort);
      ports.push(view.port1, view.port2, data.port1, data.port2);
      return view.port1;
    },
    spawned: true,
    terminate(): void {
      for (const port of ports) {
        port.close();
      }
      ports.length = 0;
    }
  };
  return { handle, traffic };
}

/** One message as a line: `↑` leaves the view, `↓` arrives at it. */
export function describe(data: unknown): string | null {
  if (isChannelClientMessage(data)) {
    if (data.type === 'channel:sync') {
      return '↑ sync';
    }
    const args = [data.payload, ...(data.rest ?? [])].map(arg => JSON.stringify(arg)).join(', ');
    return `↑ ${data.command}(${args})`;
  }
  if (isChannelHostMessage(data)) {
    if (data.type === 'channel:answer') {
      return data.error === undefined ? `↓ answer ${data.id}` : `! ${data.error.message}`;
    }
    return data.type === 'channel:error' ? `! ${data.message}` : `↓ ${data.patches.map(patchLine).join(', ')}`;
  }
  return null;
}

/** `set orders[1].packed`: the op, the key and the path inside it. */
function patchLine(patch: Patch): string {
  const path = patch.path.map(step => (typeof step === 'number' ? `[${step}]` : `.${step}`)).join('');
  return `${patch.op} ${patch.projection}${path}`;
}
// #endregion tap

// #region screen
/**
 * The packing desk. It runs none of the application's logic: it reads
 * the latest value of each key and sends commands.
 */
export function PackingScreen(inputs: Inputs<{ traffic: readonly string[] }>, ctx: ComponentContext): UiChild {
  const desk = ctx.channel(Packing);

  return (
    <row gap={16} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <column gap={10} width={240}>
        <text text={desk.view.summary} textStyle="title" />
        <Each of={desk.view.orders} by="id">
          {row => (
            <Checkbox
              label={`${row.id} ${row.customer}, ${row.items} ${row.items === 1 ? 'item' : 'items'}`}
              checked={row.packed}
              onChange={packed => desk.send.setPacked(row.id, packed)}
            />
          )}
        </Each>
        <row>
          <Button label="Unpack all" variant="outlined" size="small" onClick={() => desk.send.reset()} />
        </row>
      </column>
      <column gap={4} flexGrow={1} padding={10} borderRadius={8} backgroundColor="surface">
        <text text="On the wire" textStyle="label" color="textMuted" />
        <Each of={inputs.traffic} by={(_line, index) => index}>
          {line => <text text={line} textStyle="bodySmall" fontFamily="monospace" />}
        </Each>
      </column>
    </row>
  );
}
// #endregion screen
