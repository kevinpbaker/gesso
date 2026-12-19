import { focusRing, percent, reorderable, type UiChild } from 'gesso-core';
import { Each, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

/** Paid orders waiting to be packed, oldest first, as the shipping desk sees them. */
export const TO_PACK: readonly Order[] = juniper.orders.filter(order => order.status === 'Paid').slice(0, 5);

const RING = focusRing();

/** The list with one entry moved from `from` to `to`. */
export function moveEntry<T>(list: readonly T[], from: number, to: number): readonly T[] {
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// #region queue
/**
 * The shipping desk's packing queue. Drag a row to change the order the
 * desk packs in, or focus a row and press Alt with an arrow key.
 */
export function PackingQueue(): UiChild {
  const queue = internalState(TO_PACK);
  const move = (from: number, to: number) => {
    if (to >= 0 && to < queue.value.length) {
      queue.value = moveEntry(queue.value, from, to);
    }
  };

  return (
    <column gap={6} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Each of={queue} by={order => order.id}>
        {(order, index) => (
          <row
            focusable
            label={`${order.id}, ${findCustomer(order.customerId)?.name}`}
            gap={10}
            padding={10}
            y="center"
            borderRadius={8}
            borderWidth={1}
            borderColor="border"
            backgroundColor="surface"
            cursor="grab"
            modifiers={[
              RING,
              reorderable({ list: 'packing', index, onMove: move, dragging: { borderColor: 'controlAccent' } })
            ]}
            onKeyDown={event => {
              if (event.modifiers.alt && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                event.preventDefault();
                move(index, event.key === 'ArrowUp' ? index - 1 : index + 1);
              }
            }}>
            <text text={order.id} textStyle="label" width={48} />
            <text text={findCustomer(order.customerId)?.name ?? ''} flexGrow={1} maxLines={1} />
            <text text={formatMoney(order.totalCents)} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion queue
