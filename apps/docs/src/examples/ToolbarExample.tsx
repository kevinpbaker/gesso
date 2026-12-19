import { percent, type UiChild } from 'gesso-core';
import { Button, Toolbar } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

/** The orders that are paid for and wait to be packed, newest first. */
export const TO_PACK: readonly Order[] = juniper.orders.filter(order => order.status === 'Paid').reverse();

// #region toolbar
/**
 * The packing queue, with the actions over it in one toolbar. The
 * buttons inside stay ordinary tab stops; the toolbar names the group
 * once, after what it acts on.
 */
export function PackingQueue(): UiChild {
  const packed = internalState<readonly string[]>([]);
  const waiting = computed(() => TO_PACK.filter(order => !packed.value.includes(order.id)));

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Toolbar label="Packing queue actions">
        <row gap={6} y="center" flexWrap="wrap">
          <Button
            label="Pack all"
            size="small"
            tone="accent"
            disabled={computed(() => waiting.value.length === 0)}
            onClick={() => (packed.value = TO_PACK.map(order => order.id))}
          />
          <Button label="Print labels" size="small" variant="tonal" />
          <Button label="Undo" size="small" variant="plain" onClick={() => (packed.value = [])} />
        </row>
      </Toolbar>
      <text text={computed(() => `${waiting.value.length} orders to pack`)} textStyle="label" />
      <column gap={4}>
        {TO_PACK.slice(0, 4).map(order => (
          <row key={order.id} gap={8}>
            <text text={order.id} />
            <text text={findCustomer(order.customerId)?.name ?? ''} flexGrow={1} maxLines={1} color="textMuted" />
            <text text={formatMoney(order.totalCents)} />
          </row>
        ))}
      </column>
    </column>
  );
}
// #endregion toolbar
