import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper } from './sample';

/** An order that is packed and waiting for the courier. */
const ORDER = juniper.orders.find(order => order.id === '#4995')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;
const CONTENTS = ORDER.lines.map(line => `${line.quantity} ${findProduct(line.productId)?.name}`).join(', ');

const STAGES = ['Paid', 'Packed', 'Shipped', 'Delivered'];
const NEXT_ACTION = ['Mark as packed', 'Mark as shipped', 'Mark as delivered', 'Delivered'];

// #region order
/**
 * One order in the shop's admin, with a delivery tracker built from
 * elements. Each node that means something says what it is:
 *
 *  - The column is a `region` named for the order, so everything in it
 *    hangs off one record.
 *  - The tracker is a `progressbar` with a value and a spoken value.
 *    Its four steps say nothing: a progress bar's children are
 *    presentational.
 *  - The contents line has no role and is a record anyway, because a
 *    screen reader has to read a page, not only operate it.
 *  - `Button` declares its own role; its name follows its label.
 *  - The confirmation is a `status`, and `visible` keeps it out of the
 *    tree until there is something to say.
 */
export function OrderPanel(): UiChild {
  const stage = internalState(1);
  const emailed = internalState(false);
  const advance = () => {
    stage.value = Math.min(STAGES.length - 1, stage.value + 1);
    emailed.value = true;
  };

  return (
    <column role="region" label={`Order ${ORDER.id}`} gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <text role="heading" text={`Order ${ORDER.id} for ${CUSTOMER.name}`} textStyle="title" />
      <text text={`${CONTENTS}. ${formatMoney(ORDER.totalCents)}`} textStyle="bodySmall" color="textMuted" />
      <row
        role="progressbar"
        label="Delivery"
        valueNow={computed(() => stage.value + 1)}
        valueMin={1}
        valueMax={STAGES.length}
        valueText={computed(() => `${STAGES[stage.value]}, step ${stage.value + 1} of ${STAGES.length}`)}
        gap={6}>
        <Each of={STAGES} by={name => name}>
          {(name, index) => (
            <column gap={4} width={64}>
              <box
                height={4}
                borderRadius={2}
                backgroundColor={computed(() => (index <= stage.value ? 'primary' : 'border'))}
              />
              <text
                text={name}
                textStyle="label"
                color={computed(() => (index <= stage.value ? 'text' : 'textMuted'))}
              />
            </column>
          )}
        </Each>
      </row>
      <row gap={12} y="center">
        <Button
          label={computed(() => NEXT_ACTION[stage.value])}
          description="Emails the customer when the order moves on"
          disabled={computed(() => stage.value === STAGES.length - 1)}
          variant="filled"
          tone="accent"
          onClick={advance}
        />
        <text
          role="status"
          text={`Emailed ${CUSTOMER.name}`}
          visible={emailed}
          textStyle="bodySmall"
          color="textMuted"
        />
      </row>
    </column>
  );
}
// #endregion order
