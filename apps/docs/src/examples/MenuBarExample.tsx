import { percent, type UiChild } from 'gesso-core';
import { MENU_SEPARATOR, MenuBar, type MenuBarMenu } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, juniper, type Order, type OrderStatus } from './sample';

/** The newest orders, which the bar's commands act on: the first is the one chosen. */
export const RECENT: readonly Order[] = juniper.orders.slice(-5).reverse();

// #region menu-bar
type Command = 'pack' | 'ship' | 'refund' | 'refunded' | 'customer';

const LABELS: Record<Command, string> = {
  pack: 'Mark as packed',
  ship: 'Mark as shipped',
  refund: 'Refund',
  refunded: 'Show refunded orders',
  customer: 'Show customer names'
};

const MENUS: readonly MenuBarMenu<Command>[] = [
  { label: 'Order', mnemonic: 'o', entries: ['pack', 'ship', MENU_SEPARATOR, 'refund'] },
  { label: 'View', mnemonic: 'v', entries: ['refunded', 'customer'] }
];

/** Written once, so the command type reaches every callback. */
const OrderBar = MenuBar<Command>;

/**
 * The shop admin's menu bar over its newest orders. The Order menu acts
 * on the first order; the View menu holds two settings, which draw a
 * tick while they are on.
 */
export function ShopMenuBar(): UiChild {
  const statuses = internalState<Readonly<Record<string, OrderStatus>>>({});
  const showRefunded = internalState(true);
  const showCustomer = internalState(true);
  const statusOf = (order: Order): OrderStatus => statuses.value[order.id] ?? order.status;
  const first = RECENT[0];
  const setFirst = (status: OrderStatus): void => {
    statuses.value = { ...statuses.value, [first.id]: status };
  };
  const shown = computed(() => RECENT.filter(order => showRefunded.value || statusOf(order) !== 'Refunded'));

  return (
    <column gap={12} padding={12} width={percent(100)} height={percent(100)} backgroundColor="background">
      <OrderBar
        menus={MENUS}
        labelOf={command => LABELS[command]}
        enabled={command => command !== 'pack' || statusOf(first) === 'Paid'}
        checkedOf={command =>
          command === 'refunded' ? showRefunded.value : command === 'customer' ? showCustomer.value : undefined
        }
        onChoose={command => {
          if (command === 'pack') setFirst('Packed');
          if (command === 'ship') setFirst('Shipped');
          if (command === 'refund') setFirst('Refunded');
          if (command === 'refunded') showRefunded.value = !showRefunded.value;
          if (command === 'customer') showCustomer.value = !showCustomer.value;
        }}
      />
      <column gap={4} paddingX={6}>
        <Each of={shown} by="id">
          {order => (
            <row gap={8}>
              <text text={order.id} />
              <text
                text={computed(() => (showCustomer.value ? (findCustomer(order.customerId)?.name ?? '') : ''))}
                color="textMuted"
                flexGrow={1}
                maxLines={1}
              />
              <text text={computed(() => statusOf(order))} />
            </row>
          )}
        </Each>
      </column>
    </column>
  );
}
// #endregion menu-bar
