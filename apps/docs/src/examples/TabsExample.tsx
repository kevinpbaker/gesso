import { percent, type UiChild } from 'gesso-core';
import { Tabs, type TabDefinition } from 'gesso-components';
import { computed, input, internalState, Show, type Inputs } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper } from './sample';

/** Order #4995: packed, and not yet shipped. */
export const ORDER = juniper.orders.find(order => order.id === '#4995')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;

/** One line of the Items panel: what was bought, and what it cost. */
function Line(inputs: Inputs<{ name: string; amount: string; total?: boolean }>): UiChild {
  const style = input(inputs.total, false).value ? 'label' : 'body';
  return (
    <row gap={12} width={percent(100)}>
      <text text={inputs.name} textStyle={style} flexGrow={1} minWidth={0} />
      <text text={inputs.amount} textStyle={style} />
    </row>
  );
}

function ItemsPanel(): UiChild {
  return (
    <column gap={6} width={percent(100)}>
      {ORDER.lines.map(line => (
        <Line
          name={`${findProduct(line.productId)?.name} × ${line.quantity}`}
          amount={formatMoney(line.unitPriceCents * line.quantity)}
        />
      ))}
      <Line name="Total" amount={formatMoney(ORDER.totalCents)} total />
    </column>
  );
}

function CustomerPanel(): UiChild {
  return (
    <column gap={4}>
      <text text={CUSTOMER.name} textStyle="label" />
      <text text={CUSTOMER.email} textStyle="body" color="textMuted" />
      <text text={`${CUSTOMER.city}, ${CUSTOMER.country}`} textStyle="body" color="textMuted" />
    </column>
  );
}

// #region tabs
/**
 * Declared once: a new array is a new set of tabs. Tracking is disabled
 * because the order is packed and not yet shipped.
 */
const VIEWS: readonly TabDefinition[] = [
  { value: 'items', label: 'Items' },
  { value: 'customer', label: 'Customer' },
  { value: 'tracking', label: 'Tracking', disabled: true }
];

/**
 * One order, in three views. The application owns the selection, and
 * the panel is the strip's one child: a box whose content follows it.
 */
export function OrderDetail(): UiChild {
  const view = internalState('items');
  const showing = (value: string) => computed(() => view.value === value);

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <text text={`Order ${ORDER.id}`} textStyle="title" />
      <Tabs label={`Order ${ORDER.id}`} tabs={VIEWS} value={view} onChange={next => (view.value = next)}>
        <box padding={12} borderRadius={6} backgroundColor="surface" width={percent(100)}>
          <Show when={showing('items')}>{() => <ItemsPanel />}</Show>
          <Show when={showing('customer')}>{() => <CustomerPanel />}</Show>
        </box>
      </Tabs>
    </column>
  );
}
// #endregion tabs
