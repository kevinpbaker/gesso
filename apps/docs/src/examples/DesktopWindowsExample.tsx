import { BehaviorSubject } from 'rxjs';

import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { channel, computed, Each, Show, type ChannelToken, type ComponentContext, type Inputs } from 'gesso-framework';

import { juniper } from './sample';

// #region contract
/** One product's stock, as a window lists it. */
export interface StockRow {
  readonly id: string;
  readonly name: string;
  readonly onHand: number;
}

export interface StockView {
  products: readonly StockRow[];
  /** This window's selection. Each window has its own. */
  selectedId: string | null;
}

export interface StockCommands {
  select(id: string): void;
  sellOne(id: string): void;
}

export type StockToken = ChannelToken<StockView, StockCommands>;

/**
 * The stock channel. A desktop application declares one token and
 * every window replicates it. This page runs two windows in one worker,
 * so each gets a token of its own name; the source behind them is the
 * same either way.
 */
export function stockChannel(windowId: number): StockToken {
  return channel<StockView, StockCommands>(`docs-stock-window-${windowId}`, { products: [], selectedId: null });
}
// #endregion contract

/** The shop's stock, held once, in the process that owns the windows. */
export function createStockStore() {
  const products = new BehaviorSubject<readonly StockRow[]>(
    juniper.stockLevels.slice(0, 4).map(level => ({ id: level.productId, name: level.name, onHand: level.onHand }))
  );
  return {
    products,
    sellOne(id: string): void {
      products.next(
        products.value.map(row => (row.id === id && row.onHand > 0 ? { ...row, onHand: row.onHand - 1 } : row))
      );
    }
  };
}

export type StockStore = ReturnType<typeof createStockStore>;

// #region source
/**
 * What one window is served. `createDesktopApp` calls the `channels`
 * function once per window, so anything made in here, such as the
 * selection, belongs to that window, and anything passed in, such as
 * the store, is shared by all of them.
 */
export function stockSource(store: StockStore) {
  const selectedId = new BehaviorSubject<string | null>(null);
  return {
    view: { products: store.products, selectedId },
    commands: {
      select: (id: string) => selectedId.next(id),
      sellOne: (id: string) => store.sellOne(id)
    }
  };
}
// #endregion source

// #region screen
/** One window's screen: the stock list, and the product this window has selected. */
export function StockWindow(inputs: Inputs<{ token: StockToken; title: string }>, ctx: ComponentContext): UiChild {
  const stock = ctx.channel(inputs.token.value);
  const selected = computed(() =>
    stock.view.products.value.find(product => product.id === stock.view.selectedId.value)
  );

  return (
    <column
      flexGrow={1}
      flexBasis={240}
      borderRadius={10}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <row padding={10} backgroundColor="surfaceSunken" borderRadius={10}>
        <text text={inputs.title.value} textStyle="label" color="textMuted" />
      </row>
      <column gap={4} padding={10}>
        <Each of={stock.view.products} by="id">
          {product => (
            <Button
              label={`${product.name}, ${product.onHand} on hand`}
              variant="plain"
              onClick={() => stock.send.select(product.id)}
            />
          )}
        </Each>
      </column>
      <Show when={selected}>
        {() => (
          <row gap={8} y="center" padding={10}>
            <text text={computed(() => selected.value?.name ?? '')} textStyle="body" flexGrow={1} />
            <Button label="Sold one" variant="outlined" onClick={() => stock.send.sellOne(selected.value!.id)} />
          </row>
        )}
      </Show>
    </column>
  );
}
// #endregion screen

/** Two windows of the same application, side by side where there is room. */
export function TwoWindows(inputs: Inputs<{ tokens: readonly StockToken[] }>): UiChild {
  const tokens = inputs.tokens.value;
  return (
    <row gap={12} padding={12} flexWrap="wrap" y="start" width={percent(100)} height={percent(100)}>
      <StockWindow token={tokens[0]} title="Juniper Stock, window 1" />
      <StockWindow token={tokens[1]} title="Juniper Stock, window 2" />
    </row>
  );
}
