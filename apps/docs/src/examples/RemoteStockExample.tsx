import { BehaviorSubject } from 'rxjs';

import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import {
  defineChannel,
  Each,
  portHandle,
  serve,
  type ComponentContext,
  type Inputs,
  type WorkerHandle
} from 'gesso-framework';
import { createRemoteBridge, serveRemoteChannels, type GessoFrame } from 'gesso-framework/remote';

import { juniper } from './sample';

/** One product that is running low, as the studio's server reports it. */
export interface LowStockRow {
  readonly productId: string;
  readonly name: string;
  readonly onHand: number;
  readonly reorderAt: number;
}

/** The contract both processes import. */
export const StudioStock = defineChannel('docs-studio-stock', {
  view: { low: [] as readonly LowStockRow[] },
  commands: {} as {
    /** Records a delivery from the kiln room. @param productId The product. @param count How many arrived. */
    restock(productId: string, count: number): void;
  }
});

/** What the studio's server knows: the products at or under their reorder point. */
export function createStudioServer() {
  const levels = new BehaviorSubject<readonly LowStockRow[]>(
    juniper.stockLevels
      .filter(level => level.onHand <= level.reorderAt)
      .slice(0, 4)
      .map(level => ({
        productId: level.productId,
        name: level.name,
        onHand: level.onHand,
        reorderAt: level.reorderAt
      }))
  );
  return {
    channels: [
      serve(StudioStock, {
        view: { low: levels },
        commands: {
          restock: (productId: string, count: number) =>
            levels.next(
              levels.value.map(row => (row.productId === productId ? { ...row, onHand: row.onHand + count } : row))
            )
        }
      })
    ],
    levels
  };
}

export interface SocketLink {
  /** Registered with `useChannel(StudioStock, { worker })`, as the shell registers a bridge. */
  readonly handle: WorkerHandle;
  /** How many text frames the page has received. */
  readonly received: BehaviorSubject<number>;
}

// #region link
/**
 * The two halves of a remote channel, joined by something that carries
 * only strings, as a WebSocket does. In an application the page holds
 * the bridge and the server holds the host; here both are in this
 * worker, so the page can show it running.
 */
export function linkOverSocket(server: ReturnType<typeof createStudioServer>): SocketLink {
  const received = new BehaviorSubject(0);
  const toServer = (text: string) => queueMicrotask(() => host.receive(JSON.parse(text) as GessoFrame));
  const toPage = (text: string) =>
    queueMicrotask(() => {
      received.next(received.value + 1);
      bridge.receive(JSON.parse(text) as GessoFrame);
    });

  // The page's half: accepts the render worker's port handshakes.
  const bridge = createRemoteBridge({ send: frame => toServer(JSON.stringify(frame)) });
  // The server's half: one host per connection.
  const host = serveRemoteChannels(server.channels, { send: frame => toPage(JSON.stringify(frame)) });

  // What the shell does with an `appLogicWorker`: hands the bridge one
  // end of a hub, and gives the render worker the other to open ports on.
  const hub = new MessageChannel();
  bridge.endpoint.postMessage({ type: 'gesso:hub' }, [hub.port2]);
  return { handle: portHandle(hub.port1), received };
}
// #endregion link

/** The shop's low-stock screen, whose data lives on the studio's server. */
export function LowStock(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const stock = ctx.channel(StudioStock);
  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text="Stock to watch" textStyle="title" />
      <Each of={stock.view.low} by="productId">
        {row => (
          <row gap={10} y="center" padding={8} borderRadius={8} backgroundColor="surface">
            <column flexGrow={1}>
              <text text={row.name} />
              <text
                text={`${row.onHand} on hand, reorder at ${row.reorderAt}`}
                textStyle="bodySmall"
                color="textMuted"
              />
            </column>
            <Button
              label="Add 12"
              description={`Record 12 more ${row.name} from the kiln room`}
              variant="tonal"
              size="small"
              onClick={() => stock.send.restock(row.productId, 12)}
            />
          </row>
        )}
      </Each>
      <box flexGrow={1} />
      <text text="Live from the studio server" textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
