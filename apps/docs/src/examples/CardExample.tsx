import { percent, type UiChild } from 'gesso-core';
import { Badge, Button, Card } from 'gesso-components';
import { Each } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper, type Order } from './sample';

function order(id: string): Order {
  const found = juniper.orders.find(candidate => candidate.id === id);
  if (found === undefined) {
    throw new Error(`No order ${id}.`);
  }
  return found;
}

/** An order waiting to ship, with three things on it. */
export const ORDER = order('#4995');
const CUSTOMER = findCustomer(ORDER.customerId);

/** The products at or below their reorder point. */
export const LOW_STOCK = juniper.stockLevels.filter(level => level.state === 'Low').slice(0, 3);

// #region card
/**
 * Two cards from the shop's admin. The first takes its heading from
 * `title`. The second draws its own heading, a word and a count, so it
 * names itself with `label` instead.
 */
export function OrderCards(): UiChild {
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <Card title={`Order ${ORDER.id}`} width={percent(100)}>
        <column gap={8}>
          <text text={`${CUSTOMER?.name}, ${CUSTOMER?.city}`} textStyle="bodySmall" color="textMuted" />
          <Each of={ORDER.lines} by={line => line.productId}>
            {line => (
              <row gap={8}>
                <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="body" flexGrow={1} />
                <text text={formatMoney(line.unitPriceCents * line.quantity)} textStyle="body" />
              </row>
            )}
          </Each>
          <row gap={8}>
            <text text="Total" textStyle="label" flexGrow={1} />
            <text text={formatMoney(ORDER.totalCents)} textStyle="label" />
          </row>
          <row gap={8}>
            <Button label="Mark as shipped" variant="filled" tone="accent" />
            <Button label="Print packing slip" variant="outlined" />
          </row>
        </column>
      </Card>
      <Card label="Low stock" padding={12} width={percent(100)}>
        <column gap={6}>
          <row gap={8} y="center">
            <text text="Low stock" textStyle="label" />
            <Badge count={LOW_STOCK.length} tone="danger" />
          </row>
          <Each of={LOW_STOCK} by={level => level.productId}>
            {level => <text text={`${level.name}: ${level.onHand} left`} textStyle="bodySmall" color="textMuted" />}
          </Each>
        </column>
      </Card>
    </column>
  );
}
// #endregion card
