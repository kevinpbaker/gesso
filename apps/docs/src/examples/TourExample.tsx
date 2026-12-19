import { percent, type UiChild } from 'gesso-core';
import { Button, Tour, tourAnchor, tourTarget } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** Order #4999: paid, and waiting to be packed. */
export const ORDER = juniper.orders.find(order => order.id === '#4999')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;

// #region tour
/**
 * A first look at an order screen, in three steps. The summary is named
 * with `tourAnchor`, as a component deeper in the tree would name it;
 * the two buttons are this screen's own, so they take `tourTarget()`.
 */
export function OrderTour(): UiChild {
  const pack = tourTarget();
  const print = tourTarget();
  const step = internalState<number | null>(0);
  return (
    <column width={percent(100)} height={percent(100)} padding={24} gap={16}>
      <column gap={2} selfX="start" modifiers={[tourAnchor('order-summary')]}>
        <text text={`Order ${ORDER.id}`} textStyle="title" />
        <text
          text={`${CUSTOMER.name}, ${formatMoney(ORDER.totalCents)}, ${ORDER.status}`}
          textStyle="body"
          color="textMuted"
        />
      </column>
      <row gap={8}>
        <Button ref={pack.ref} label="Mark as packed" variant="filled" tone="accent" />
        <Button ref={print.ref} label="Print label" variant="outlined" />
      </row>
      <Button label="Take the tour" variant="plain" selfX="start" onClick={() => (step.value = 0)} />
      <Tour
        step={step}
        onStepChange={next => (step.value = next)}
        arrow
        steps={[
          {
            target: 'order-summary',
            title: 'The order at a glance',
            body: 'Who bought it, what they paid, and where it stands.'
          },
          {
            target: pack,
            title: 'Pack it',
            body: 'Mark the order as packed when the box is taped shut.'
          },
          {
            target: print,
            title: 'Print the label',
            body: 'The label goes to the studio printer. Then the order is ready to ship.'
          }
        ]}
      />
    </column>
  );
}
// #endregion tour
