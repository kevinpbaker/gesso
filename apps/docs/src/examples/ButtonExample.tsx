import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper, type Order, type OrderStatus } from './sample';

/** The newest order in the shop: paid for, and waiting to be packed. */
export const ORDER: Order = juniper.orders.find(order => order.id === '#4999')!;

const CUSTOMER = findCustomer(ORDER.customerId)?.name ?? '';
const ITEMS = ORDER.lines.map(line => `${line.quantity} × ${findProduct(line.productId)?.name}`).join(', ');

// #region button
/**
 * One order and what the shop can do with it. Packing is the action
 * the screen is about, so it is the one filled button; printing a
 * label sits beside it as tonal, a refund is outlined in the danger
 * tone, and writing to the customer is plain.
 */
export function OrderActions(): UiChild {
  const status = internalState<OrderStatus>(ORDER.status);
  const packed = computed(() => status.value !== 'Paid');

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text={`Order ${ORDER.id}`} textStyle="title" />
      <text text={`${CUSTOMER} · ${ITEMS} · ${formatMoney(ORDER.totalCents)}`} color="textMuted" />
      <text text={computed(() => `Status: ${status.value}`)} textStyle="label" />
      <row gap={8} rowGap={8} flexWrap="wrap">
        <Button label="Mark as packed" tone="accent" disabled={packed} onClick={() => (status.value = 'Packed')} />
        <Button label="Print label" variant="tonal" />
        <Button label="Refund" variant="outlined" tone="danger" onClick={() => (status.value = 'Refunded')} />
        <Button label="Email customer" variant="plain" />
      </row>
    </column>
  );
}
// #endregion button
