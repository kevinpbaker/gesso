import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, internalState, type Inputs } from 'gesso-framework';

import { findCustomer, juniper, type Order } from './sample';

/** The forty newest orders: the day's review queue. */
export const QUEUE: readonly Order[] = juniper.orders.slice(-40);

// #region list
/** One order in the queue. Whether it is checked is its own state, so checking it changes only this row. */
function QueueRow(inputs: Inputs<{ order: Order }>): UiChild {
  const order = inputs.order.value;
  const checked = internalState(false);
  const customer = findCustomer(order.customerId)?.name ?? 'Unknown customer';
  return (
    <row gap={12} height={40} y="center" width={percent(100)}>
      <text text={order.id} textStyle="label" width={64} />
      <text text={customer} textStyle="body" flexGrow={1} />
      <text text={computed(() => (checked.value ? 'Checked' : order.status))} textStyle="bodySmall" color="textMuted" />
      <Button
        label="Mark checked"
        description={`Order ${order.id}`}
        variant="outlined"
        disabled={computed(() => checked.value)}
        onClick={() => (checked.value = true)}
      />
    </row>
  );
}

/** The review queue: forty rows, each a few nodes deep. */
export function ReviewQueue(): UiChild {
  return (
    <column gap={4} padding={16} width={percent(100)}>
      <Each of={QUEUE} by="id">
        {order => <QueueRow order={order} />}
      </Each>
    </column>
  );
}
// #endregion list
