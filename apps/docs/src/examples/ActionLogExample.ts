import { BehaviorSubject } from 'rxjs';
import { defineChannel, provide, type ChannelPort } from 'gesso-framework';

import { findProduct } from './sample';

/** The mug the stock channel counts. */
const MUG = findProduct('prd-03')!;

// #region channel
/** Stock on hand for one product, owned by the data worker. */
export const Stock = defineChannel('docs-stock', {
  view: { onHand: 0, status: 'Loading stock' },
  commands: {} as {
    /** Adds a delivery to the shelf. */
    restock(count: number): void;
    /** Takes one off the shelf for an order. */
    sell(): void;
  }
});
// #endregion channel

/** The data worker's side: the authoritative count, served over `port`. */
export function serveStock(port: ChannelPort, start = 6): BehaviorSubject<number> {
  const onHand = new BehaviorSubject(start);
  const status = new BehaviorSubject(`${MUG.name}: ${start} on hand`);
  const publish = (count: number): void => {
    onHand.next(count);
    status.next(count === 0 ? `${MUG.name}: sold out` : `${MUG.name}: ${count} on hand`);
  };
  provide(
    Stock,
    {
      view: { onHand, status },
      commands: {
        restock: count => publish(onHand.value + count),
        sell: () => publish(Math.max(0, onHand.value - 1))
      }
    },
    port
  );
  return onHand;
}
