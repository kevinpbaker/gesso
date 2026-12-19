import { percent, type UiChild } from 'gesso-core';
import { Badge, Button, type BadgeTone } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { juniper, type StockLevel, type StockState } from './sample';

const TONES: Readonly<Record<StockState, BadgeTone>> = {
  'In stock': 'neutral',
  Low: 'accent',
  'Out of stock': 'danger'
};

function stockState(onHand: number, reorderAt: number): StockState {
  return onHand === 0 ? 'Out of stock' : onHand <= reorderAt ? 'Low' : 'In stock';
}

/** Three shelves: one well stocked, one low, one a sale away from empty. */
const SHELF: readonly StockLevel[] = ['prd-01', 'prd-03', 'prd-10'].map(id =>
  juniper.stockLevels.find(level => level.productId === id)!
);

// #region row
/**
 * One product's stock. The body runs once, when the row is mounted.
 * `onHand` is a cell, so a sale writes a new number and a new badge
 * into the nodes that are already on screen.
 */
function StockRow(inputs: Inputs<{ name: string; onHand: number; reorderAt: number }>): UiChild {
  // Runs once, when the row is mounted.
  const units = new Intl.NumberFormat('en-GB');
  // Run again on every change, because they are inside a computed.
  const count = computed(() => `${units.format(inputs.onHand.value)} on hand`);
  const state = computed(() => stockState(inputs.onHand.value, inputs.reorderAt.value));

  return (
    <row gap={10} y="center" width={percent(100)}>
      <text text={inputs.name} textStyle="body" flexGrow={1} maxLines={1} />
      <text text={count} textStyle="bodySmall" color="textMuted" />
      <Badge label={state} tone={computed(() => TONES[state.value])} />
    </row>
  );
}
// #endregion row

// #region root
export function StockCheck(): UiChild {
  const sold = internalState(0);
  const left = (level: StockLevel) => computed(() => Math.max(0, level.onHand - sold.value));

  return (
    <column gap={14} x="center" y="center" padding={16} width={percent(100)} height={percent(100)}>
      <column
        gap={10}
        padding={14}
        width={percent(100)}
        maxWidth={360}
        borderRadius={10}
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface">
        <StockRow name={SHELF[0].name} onHand={left(SHELF[0])} reorderAt={SHELF[0].reorderAt} />
        <StockRow name={SHELF[1].name} onHand={left(SHELF[1])} reorderAt={SHELF[1].reorderAt} />
        <StockRow name={SHELF[2].name} onHand={left(SHELF[2])} reorderAt={SHELF[2].reorderAt} />
      </column>
      <Button label="Sell one of each" onClick={() => sold.value++} />
    </column>
  );
}
// #endregion root
