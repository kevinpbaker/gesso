import { percent, type UiChild } from 'gesso-core';
import { Button, Dialog } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type OrderStatus } from './sample';

/** Order #4999: paid, and not yet packed. */
export const ORDER = juniper.orders.find(order => order.id === '#4999')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;

// #region dialog
/**
 * An order with two dialogs. Refund is dismissible, the default: Escape
 * and a press on the backdrop close it. Printing labels sets
 * `dismissible={false}`, so only its own button closes it. Both trap the
 * keyboard and hand it back to the button that opened them.
 */
export function OrderRefund(): UiChild {
  const status = internalState<OrderStatus>(ORDER.status);
  const refunding = internalState(false);
  const printing = internalState(false);

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} y="center">
      <column gap={2}>
        <text text={`Order ${ORDER.id}`} textStyle="title" />
        <text
          text={computed(() => `${CUSTOMER.name}, ${formatMoney(ORDER.totalCents)}, ${status.value}`)}
          textStyle="body"
          color="textMuted"
        />
      </column>
      <row gap={8}>
        <Button
          label="Refund"
          variant="outlined"
          tone="danger"
          disabled={computed(() => status.value === 'Refunded')}
          onClick={() => (refunding.value = true)}
        />
        <Button label="Print labels" variant="outlined" onClick={() => (printing.value = true)} />
      </row>

      <Dialog
        open={refunding}
        title={`Refund order ${ORDER.id}?`}
        description={`${CUSTOMER.name} gets ${formatMoney(ORDER.totalCents)} back. You can't undo a refund.`}
        onClose={() => (refunding.value = false)}
        footer={
          <row gap={8} x="end" width={percent(100)}>
            <Button label="Cancel" variant="plain" onClick={() => (refunding.value = false)} />
            <Button
              label="Refund"
              variant="filled"
              tone="danger"
              onClick={() => {
                status.value = 'Refunded';
                refunding.value = false;
              }}
            />
          </row>
        }
      />

      <Dialog
        open={printing}
        dismissible={false}
        width={300}
        title="Printing labels"
        description="Sending the shipping label to the studio printer."
        onClose={() => (printing.value = false)}
        footer={<Button label="Stop printing" variant="outlined" onClick={() => (printing.value = false)} />}
      />
    </column>
  );
}
// #endregion dialog
