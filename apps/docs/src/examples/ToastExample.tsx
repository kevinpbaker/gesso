import { percent, type UiChild } from 'gesso-core';
import { Button, Toast } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type OrderStatus } from './sample';

/** Order #4999: paid, and waiting to be packed. */
export const ORDER = juniper.orders.find(order => order.id === '#4999')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;

// #region toast
/**
 * Two notices about one order. Packing it raises an ordinary toast,
 * with Undo, that closes itself after five seconds. A label the printer
 * refused raises an error, which stays until it is dismissed. Only one
 * is up at a time, because two would be drawn on top of each other.
 */
export function PackOrder(): UiChild {
  const status = internalState<OrderStatus>(ORDER.status);
  const packed = internalState(false);
  const failed = internalState(false);

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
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
          label="Mark as packed"
          variant="filled"
          tone="accent"
          disabled={computed(() => status.value === 'Packed')}
          onClick={() => {
            status.value = 'Packed';
            failed.value = false;
            packed.value = true;
          }}
        />
        <Button
          label="Print label"
          variant="outlined"
          onClick={() => {
            packed.value = false;
            failed.value = true;
          }}
        />
      </row>

      <Toast
        open={packed}
        message={`Order ${ORDER.id} marked as packed`}
        duration={5000}
        action="Undo"
        onAction={() => (status.value = ORDER.status)}
        onClose={() => (packed.value = false)}
      />
      <Toast
        open={failed}
        message="The label printer is offline"
        tone="error"
        duration={0}
        onClose={() => (failed.value = false)}
      />
    </column>
  );
}
// #endregion toast
