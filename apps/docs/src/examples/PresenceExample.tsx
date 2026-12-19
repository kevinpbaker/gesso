import { fade, percent, scaleFrom, slideUp, type UiChild } from 'gesso-core';
import { Alert, Button } from 'gesso-components';
import { computed, internalState, Presence, type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

export const ORDER: Order = juniper.orders.find(order => order.status === 'Packed')!;
const CUSTOMER = findCustomer(ORDER.customerId);

/** The two notices the order screen can show, by key. */
export const NOTICES = {
  shipped: {
    title: `Order ${ORDER.id} shipped`,
    message: `${CUSTOMER?.name} gets the tracking link by email.`,
    tone: 'accent'
  },
  refunded: {
    title: `${formatMoney(ORDER.totalCents)} refunded`,
    message: `The refund for ${ORDER.id} reaches ${CUSTOMER?.name}'s card in 3 to 5 days.`,
    tone: 'neutral'
  }
} as const;

export type NoticeId = keyof typeof NOTICES;

// #region presence
/**
 * The slot the order screen's notices appear in. `Presence` renders
 * the keyed children it is given, and goes on rendering one it is no
 * longer given until that child's exit has finished. A new key is one
 * notice leaving and another arriving, so both are on screen while
 * they cross.
 */
function NoticeSlot(inputs: Inputs<{ shown: NoticeId | null }>): UiChild {
  const notice = computed(() => {
    const id = inputs.shown.value;
    return id === null ? [] : [<Alert key={id} {...NOTICES[id]} />];
  });
  return (
    <box width={percent(100)} height={84}>
      <Presence enter={[fade, slideUp(12)]} exit={[fade, scaleFrom(0.96)]} timing={{ duration: 'normal' }}>
        {notice}
      </Presence>
    </box>
  );
}
// #endregion presence

/** One packed order, its actions, and the notice each action leaves. */
export function OrderNotices(): UiChild {
  const shown = internalState<NoticeId | null>('shipped');
  return (
    <column gap={14} padding={16} width={percent(100)} height={percent(100)}>
      <row y="center" gap={8}>
        <text text={`Order ${ORDER.id}`} textStyle="title" flexGrow={1} />
        <text text={formatMoney(ORDER.totalCents)} textStyle="label" color="textMuted" />
      </row>
      <NoticeSlot shown={shown} />
      <row gap={8} flexWrap="wrap">
        <Button label="Mark as shipped" variant="filled" tone="accent" onClick={() => (shown.value = 'shipped')} />
        <Button label="Refund" variant="outlined" onClick={() => (shown.value = 'refunded')} />
        <Button label="Dismiss" variant="plain" onClick={() => (shown.value = null)} />
      </row>
    </column>
  );
}
