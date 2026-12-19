import { LazyColumn, percent, type UiChild } from 'gesso-core';
import { Button, SegmentedControl } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { formatMoney } from './sample';

/** The height every row is, and the estimate the window is given. */
export const ROW = 28;
export const STARTING_ROWS = 50000;

const STATUSES = ['Captured', 'Captured', 'Captured', 'Captured', 'Refunded', 'Declined'] as const;

/** Payment number `n` in the payments API's log, worked out from `n` alone, so no array of 50,000 exists. */
export function payment(n: number): { label: string; amount: string; status: string } {
  const cents = 1800 + ((n * 7919) % 160) * 50;
  return {
    label: `Payment ${(n + 1).toLocaleString('en-US')}`,
    amount: formatMoney(cents),
    status: STATUSES[(n * 31) % STATUSES.length]
  };
}

// #region lazy
/**
 * The payments API's log: fifty thousand rows, of which about a dozen
 * exist. `renderRow` is called once per mounted row, with its index.
 * `count` is bound, so loading more changes a cell and the list
 * follows. `revision` says that what an index means has changed: when
 * the order flips, the mounted rows are rendered again where they are.
 */
export function PaymentLog(): UiChild {
  const count = internalState(STARTING_ROWS);
  const order = internalState<'oldest' | 'newest'>('oldest');

  const renderRow = (index: number): UiChild => {
    const entry = payment(order.value === 'newest' ? count.value - 1 - index : index);
    return (
      <row height={ROW} paddingX={10} gap={8} y="center">
        <text text={entry.label} textStyle="bodySmall" flex={1} />
        <text text={entry.amount} textStyle="bodySmall" />
        <text text={entry.status} textStyle="bodySmall" color="textMuted" width={72} />
      </row>
    );
  };

  const list = LazyColumn(
    {
      role: 'list',
      label: 'Payments',
      width: percent(100),
      height: 220,
      count,
      revision: order,
      estimatedExtent: ROW,
      padding: 4,
      borderWidth: 1,
      borderColor: 'border',
      borderRadius: 8,
      backgroundColor: 'surface'
    },
    renderRow
  );

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      {list}
      <row gap={12} y="center" flexWrap="wrap">
        <SegmentedControl
          label="Order"
          size="small"
          options={[
            { value: 'oldest', label: 'Oldest first' },
            { value: 'newest', label: 'Newest first' }
          ]}
          value={order}
          onChange={next => (order.value = next as 'oldest' | 'newest')}
        />
        <Button label="Load 10,000 more" variant="outlined" size="small" onClick={() => (count.value += 10000)} />
      </row>
    </column>
  );
}
// #endregion lazy
