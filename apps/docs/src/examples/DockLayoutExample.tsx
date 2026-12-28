import { percent, type UiChild } from 'gesso-core';
import {
  Button,
  dockColumn,
  DockLayout,
  dockRow,
  dockTabs,
  openDockPanels,
  reviveDock,
  showDockPanel,
  TextInput,
  type DockNode,
  type DockPanel
} from 'gesso-components';
import {
  computed,
  Each,
  IndexedDbStorage,
  MemoryStorage,
  persisted,
  type ComponentContext,
  type Inputs,
  type StorageAdapter
} from 'gesso-framework';

import { isStill } from '../still';
import { findProduct, juniper } from './sample';

const RECENT = juniper.orders.slice(-6).reverse();
const ORDER = RECENT[0];

function Orders(): UiChild {
  return (
    <column gap={6} padding={12}>
      <Each of={RECENT} by={order => order.id}>
        {order => <text text={`${order.id}  ${order.status}`} textStyle="bodySmall" maxLines={1} />}
      </Each>
    </column>
  );
}

function Packing(): UiChild {
  return (
    <column gap={6} padding={12}>
      <text text={`Order ${ORDER.id}`} textStyle="label" />
      <Each of={ORDER.lines} by={line => line.productId}>
        {line => (
          <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="bodySmall" maxLines={1} />
        )}
      </Each>
    </column>
  );
}

function Note(): UiChild {
  return (
    <column padding={12}>
      <TextInput label="For the packers" defaultValue="Wrap the lids apart." />
    </column>
  );
}

function LowStock(): UiChild {
  const low = [...juniper.products].sort((a, b) => a.stock - b.stock).slice(0, 4);
  return (
    <column gap={6} padding={12}>
      <Each of={low} by={product => product.id}>
        {product => <text text={`${product.name}, ${product.stock} left`} textStyle="bodySmall" maxLines={1} />}
      </Each>
    </column>
  );
}

/** This site's own database, or memory while a screenshot is taken so every shot starts the same. */
const deskStore = (): StorageAdapter =>
  isStill() ? new MemoryStorage() : new IndexedDbStorage({ database: 'gesso-docs' });

// #region dock
const PANELS: readonly DockPanel[] = [
  { key: 'orders', title: 'Orders', content: <Orders /> },
  { key: 'packing', title: 'Packing', content: <Packing /> },
  { key: 'note', title: 'Note', content: <Note /> },
  { key: 'stock', title: 'Low stock', content: <LowStock />, closable: true }
];

/** The orders down the left, and packing and the note as tabs over the stock. */
const START = dockRow(['orders', dockColumn([dockTabs(['packing', 'note']), 'stock'], [3, 2])], [2, 3]);

/** The packing desk. How it is arranged is kept on this device. */
export function PackingDesk(inputs: Inputs<{ storage?: StorageAdapter }>, ctx: ComponentContext): UiChild {
  const desk = persisted<DockNode | null>(inputs.storage.value ?? deskStore(), 'packing-desk', {
    initial: START,
    revive: reviveDock
  });
  ctx.onUnmount(() => {
    void desk.save();
    desk.dispose();
  });
  const stockOpen = computed(() => openDockPanels(desk.value.value).includes('stock'));

  return (
    <column width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={8} padding={8}>
        <Button
          label="Low stock"
          size="small"
          variant="outlined"
          disabled={stockOpen}
          onClick={() => desk.set(showDockPanel(desk.current, 'stock', { kind: 'edge', side: 'bottom' }))}
        />
        <Button label="Reset" size="small" variant="plain" onClick={() => desk.set(START)} />
      </row>
      <DockLayout
        label="Desk"
        panels={PANELS}
        layout={desk.value}
        onLayoutChange={next => desk.set(next)}
        flexGrow={1}
        minHeight={0}
      />
    </column>
  );
}
// #endregion dock
