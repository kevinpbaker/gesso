import { describe, expect, it } from 'vitest';

import { ChannelReplica, type ChannelPort } from 'gesso-framework';
import { createActionLog } from 'gesso-devtools';

import { serveStock, Stock } from './ActionLogExample';

/** Two ends of a port that deliver at once, so each step is one line of the test. */
function portPair(): readonly [ChannelPort, ChannelPort] {
  const left: ChannelPort = { postMessage: message => right.onmessage?.({ data: message }), onmessage: null };
  const right: ChannelPort = { postMessage: message => left.onmessage?.({ data: message }), onmessage: null };
  return [left, right];
}

/** A provided channel sends what it published at the end of the turn. */
const endOfTurn = (): Promise<void> => Promise.resolve();

function setup() {
  const actions = createActionLog();
  const [dataEnd, screenEnd] = portPair();
  const onHand = serveStock(dataEnd);
  const stock = new ChannelReplica(Stock, actions.tapPort(screenEnd, Stock));
  return { actions, onHand, stock };
}

describe('the docs action log example', () => {
  it('records each command and the patch that answered it', async () => {
    const { actions, stock } = setup();
    stock.send.sell();
    await endOfTurn();
    stock.send.restock(12);
    await endOfTurn();

    expect(actions.entries.map(entry => entry.kind)).toEqual(['command', 'patch', 'command', 'patch']);
    const restock = actions.entries[2]!;
    expect(restock.kind === 'command' && [restock.command, restock.payload]).toEqual(['restock', 12]);
    const patch = actions.entries[3]!;
    expect(patch.kind === 'patch' && patch.keys).toEqual(['onHand', 'status']);
    expect(stock.view.status.value).toBe('Moss mug: 17 on hand');
  });

  // #region travel
  it('puts the view back, and leaves the data worker where it was', async () => {
    const { actions, onHand, stock } = setup();
    for (let order = 0; order < 3; order++) {
      stock.send.sell();
      await endOfTurn();
    }
    const firstSale = actions.entries.find(entry => entry.kind === 'patch')!;

    actions.jumpTo(firstSale.seq);
    expect(stock.view.onHand.value).toBe(5);
    expect(onHand.value).toBe(3);

    stock.send.sell();
    await endOfTurn();
    expect(onHand.value).toBe(2);
    expect(stock.view.onHand.value).toBe(5);

    actions.jumpTo(null);
    expect(stock.view.onHand.value).toBe(2);
  });
  // #endregion travel
});
