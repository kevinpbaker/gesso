import { animateLayout, percent, spring, type UiChild } from 'gesso-core';
import { Button, SegmentedControl } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type Order } from './sample';

/** The four newest orders still to ship, newest first, and the one the card shows. */
export const TO_SHIP: readonly Order[] = juniper.orders
  .filter(order => order.status === 'Paid' || order.status === 'Packed')
  .sort((a, b) => b.number - a.number)
  .slice(0, 4);
export const OPEN_ORDER: Order = TO_SHIP[0]!;

const CLOSED_HEIGHT = 58;
const OPEN_HEIGHT = 128;

// #region transition
/**
 * An order card that opens. `height` and the details' `opacity` are
 * ordinary bound props; `transition` says how each one travels to a
 * new value. Take it away and the card still works, and jumps.
 */
function OrderCard(): UiChild {
  const open = internalState(false);
  const customer = findCustomer(OPEN_ORDER.customerId);
  return (
    <column
      gap={8}
      padding={12}
      overflow="hidden"
      borderRadius="medium"
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface"
      height={computed(() => (open.value ? OPEN_HEIGHT : CLOSED_HEIGHT))}
      transition={{ height: spring('gentle') }}>
      <row gap={8} y="center">
        <column flexGrow={1}>
          <text text={`Order ${OPEN_ORDER.id}`} textStyle="label" />
          <text text={customer?.name ?? ''} textStyle="bodySmall" color="textMuted" />
        </column>
        <Button
          label={computed(() => (open.value ? 'Hide details' : 'Details'))}
          variant="plain"
          size="small"
          onClick={() => (open.value = !open.value)}
        />
      </row>
      <column gap={2} opacity={computed(() => (open.value ? 1 : 0))} transition={{ opacity: 'normal' }}>
        <text text={`Ships to ${customer?.city}, ${customer?.country}`} textStyle="bodySmall" />
        <text
          text={`${OPEN_ORDER.status}, ${OPEN_ORDER.lines.length} lines, ${formatMoney(OPEN_ORDER.totalCents)}`}
          textStyle="bodySmall"
        />
      </column>
    </column>
  );
}
// #endregion transition

// #region flip
/**
 * One modifier value, shared by every row. A row that changes places
 * is drawn back where it was and springs home; layout decides where
 * that is, so nothing else has to.
 */
const SETTLE = animateLayout({ spring: 'snappy' });

function ShippingQueue(): UiChild {
  const sort = internalState('newest');
  const rows = computed(() =>
    sort.value === 'largest' ? [...TO_SHIP].sort((a, b) => b.totalCents - a.totalCents) : TO_SHIP
  );
  return (
    <column gap={8}>
      <row y="center" gap={8}>
        <text text="To ship" textStyle="title" flexGrow={1} />
        <SegmentedControl
          label="Sort"
          size="small"
          options={[
            { value: 'newest', label: 'Newest' },
            { value: 'largest', label: 'Largest' }
          ]}
          value={sort}
          onChange={value => (sort.value = value)}
        />
      </row>
      <Each of={rows} by={order => order.id}>
        {order => (
          <row
            modifiers={[SETTLE]}
            gap={8}
            y="center"
            paddingX={12}
            paddingY={8}
            borderRadius="medium"
            backgroundColor="surface">
            <text text={order.id} textStyle="label" width={56} />
            <text
              text={findCustomer(order.customerId)?.name ?? ''}
              flexGrow={1}
              flexShrink={1}
              maxLines={1}
              textOverflow="ellipsis"
            />
            <text text={formatMoney(order.totalCents)} fontVariantNumeric="tabular-nums" />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion flip

/** The shop's shipping screen: the newest order, and the queue to ship. */
export function PackingScreen(): UiChild {
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)}>
      <OrderCard />
      <ShippingQueue />
    </column>
  );
}
