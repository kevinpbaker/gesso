import { percent, type UiChild, type UiNode } from 'gesso-core';
import { Button, Menu, type MenuItem } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type OrderStatus } from './sample';

/** The order the menu acts on: the newest one, paid and not yet packed. */
export const ORDER = juniper.orders.find(order => order.id === '#4999')!;

// #region menu
/** The commands, declared once: a fresh array on every change would rebuild every row. */
const ACTIONS: readonly MenuItem[] = [
  { value: 'Packed', label: 'Mark as packed' },
  { value: 'Shipped', label: 'Mark as shipped' },
  { value: 'print', label: 'Print label' },
  { value: 'cancel', label: 'Cancel order', disabled: true, separator: true },
  { value: 'Refunded', label: 'Refund', danger: true }
];

/**
 * One order and the commands over it. The anchor is a cell, because
 * the button's `ref` fires after this body has run. The menu never
 * opens itself: the button writes `open`, and `onOpenChange` writes
 * it back when a choice, Escape or a press outside closes the menu.
 */
export function OrderMenu(): UiChild {
  const anchor = internalState<UiNode | null>(null);
  const open = internalState(false);
  const status = internalState<OrderStatus>(ORDER.status);

  return (
    <column gap={10} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={8} y="center">
        <text text={`Order ${ORDER.id}`} textStyle="title" flexGrow={1} />
        <Button
          ref={node => (anchor.value = node)}
          label="Actions"
          variant="outlined"
          expanded={open}
          onClick={() => (open.value = true)}
        />
      </row>
      <text text={`${findCustomer(ORDER.customerId)?.name} · ${formatMoney(ORDER.totalCents)}`} color="textMuted" />
      <text text={computed(() => `Status: ${status.value}`)} textStyle="label" />
      <Menu
        open={open}
        onOpenChange={next => (open.value = next)}
        anchor={anchor}
        placement="bottom-end"
        label={`Order ${ORDER.id} actions`}
        items={ACTIONS}
        onSelect={value => {
          if (value === 'Packed' || value === 'Shipped' || value === 'Refunded') {
            status.value = value;
          }
        }}
      />
    </column>
  );
}
// #endregion menu
