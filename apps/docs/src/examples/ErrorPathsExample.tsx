import { Observable } from 'rxjs';

import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, formatTime, juniper, type Order } from './sample';

/** The three most recent orders, as the payments API reports them paid. */
export const TODAYS_PAYMENTS: readonly Order[] = juniper.orders.slice(-3);

// #region listener
/**
 * One order in the packing queue. Pressing the row selects it; the
 * button inside prints its slip, and the label printer is not
 * connected, so that handler throws.
 *
 * The dispatcher catches the throw and reports it as `listener`. The
 * click goes on to the row's own handler, so the order is selected
 * even though printing failed.
 */
export function PackingRow(inputs: Inputs<{ order: Order }>): UiChild {
  const order = inputs.order.value;
  const selected = internalState(false);

  return (
    <row
      role="row"
      label={`Order ${order.id}`}
      states={computed(() => (selected.value ? ['selected'] : []))}
      gap={12}
      y="center"
      padding={12}
      borderRadius={8}
      backgroundColor={computed(() => (selected.value ? 'highlight' : 'surface'))}
      onClick={() => (selected.value = true)}>
      <column gap={2} flexGrow={1}>
        <text text={order.id} textStyle="label" />
        <text text={findCustomer(order.customerId)?.name ?? ''} textStyle="bodySmall" color="textMuted" />
      </column>
      <Button
        label="Print slip"
        variant="outlined"
        onClick={() => {
          throw new Error('No label printer is connected.');
        }}
      />
    </row>
  );
}
// #endregion listener

// #region binding
/**
 * A property bound straight to a feed that fails. The failure ends the
 * subscription, the graph unbinds the property, and the text keeps the
 * last value: a screen that looks finished while nothing behind it is
 * moving. `onError` hears of it, with the source `build`.
 */
export function RawPaymentsTotal(inputs: Inputs<{ feed: { totals: Observable<string> } }>): UiChild {
  return <text text={inputs.feed.value.totals} textStyle="title" />;
}
// #endregion binding

// #region guarded
/** Today's payments so far, and why the feed stopped if it did. */
export interface PaymentsToday {
  readonly totalCents: number;
  readonly count: number;
  readonly lastAt: number | null;
  readonly stopped: string | null;
}

/**
 * Folds the payments API's stream into a summary, and turns the
 * stream's failure into a value. Nothing errors past this point, so a
 * binding on the result is never unbound and the screen can say what
 * happened.
 */
export function paymentsToday(payments: Observable<Order>): Observable<PaymentsToday> {
  return new Observable(subscriber => {
    let state: PaymentsToday = { totalCents: 0, count: 0, lastAt: null, stopped: null };
    subscriber.next(state);
    return payments.subscribe({
      next: order => {
        state = {
          ...state,
          totalCents: state.totalCents + order.totalCents,
          count: state.count + 1,
          lastAt: order.placedAt
        };
        subscriber.next(state);
      },
      error: (error: unknown) => {
        state = { ...state, stopped: error instanceof Error ? error.message : String(error) };
        subscriber.next(state);
      }
    });
  });
}

/** Where the tile's payments come from: the payments API's stream, one paid order at a time. */
export interface PaymentsFeed {
  readonly payments: Observable<Order>;
}

/** The dashboard tile: the total, how many payments, and a warning once the feed has stopped. */
export function PaymentsTile(inputs: Inputs<{ feed: PaymentsFeed }>): UiChild {
  const today = paymentsToday(inputs.feed.value.payments);
  const total = computed(read => formatMoney(read(today)?.totalCents ?? 0));
  const detail = computed(read => {
    const state = read(today);
    return state?.lastAt == null
      ? 'No payments yet'
      : `${state.count} payments, the last at ${formatTime(state.lastAt)}`;
  });
  const stopped = computed(read => {
    const reason = read(today)?.stopped;
    return reason == null ? '' : `Payments stopped arriving: ${reason} The total may be behind.`;
  });

  return (
    <column
      gap={6}
      padding={16}
      width={percent(100)}
      maxWidth={360}
      borderRadius={10}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text="Payments today" textStyle="label" color="textMuted" />
      <text text={total} textStyle="headline" />
      <text text={detail} textStyle="bodySmall" color="textMuted" />
      <text text={stopped} textStyle="bodySmall" color="danger" />
    </column>
  );
}
// #endregion guarded

/** The live example: the tile, over the payments feed the worker hands it. */
export function PaymentsDashboard(inputs: Inputs<{ feed: PaymentsFeed }>): UiChild {
  return (
    <column x="center" y="center" padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <PaymentsTile feed={inputs.feed.value} />
    </column>
  );
}
