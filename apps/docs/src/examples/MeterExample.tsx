import { percent, type UiChild } from 'gesso-core';
import { Button, Meter } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { findProduct, formatMoney } from './sample';

const MUG = findProduct('prd-01')!;
/** What the shelf holds, and the count where the studio throws more. */
const SHELF = 60;
const THROW_MORE_AT = 10;
/** This month's shipping budget, in cents. */
const BUDGET = 100000;

// #region meter
// `format` is compared by identity, so each is declared once, here.
const asLeft = (count: number) => `${count} left`;
const asSpent = (cents: number) => `${formatMoney(cents)} spent`;

/**
 * Two readings that point opposite ways. More mugs on the shelf is
 * good, so stock is `optimum="high"`. Less of the budget spent is good,
 * so shipping is `optimum="low"`. The bar's colour follows the band;
 * the example writes no colour logic.
 */
export function StockAndBudget(): UiChild {
  const stock = internalState(MUG.stock);
  const spent = internalState(64000);
  return (
    <column gap={18} padding={16} width={percent(100)} height={percent(100)}>
      <column gap={6}>
        <text text={`${MUG.name} stock`} textStyle="label" />
        <Meter
          label={`${MUG.name} stock`}
          value={stock}
          max={SHELF}
          low={THROW_MORE_AT}
          high={SHELF / 2}
          optimum="high"
          showValue
          format={asLeft}
          width={percent(100)}
        />
        <row gap={8}>
          <Button
            label="Wholesale order of 12"
            size="small"
            onClick={() => (stock.value = Math.max(0, stock.value - 12))}
          />
          <Button
            label="Restock 24"
            variant="outlined"
            size="small"
            onClick={() => (stock.value = Math.min(SHELF, stock.value + 24))}
          />
        </row>
      </column>
      <column gap={6}>
        <text text="Shipping budget this month" textStyle="label" />
        <Meter
          label="Shipping budget"
          value={spent}
          max={BUDGET}
          low={BUDGET * 0.7}
          high={BUDGET * 0.9}
          optimum="low"
          showValue
          format={asSpent}
          width={percent(100)}
        />
        <row>
          <Button
            label="Book a courier pickup"
            size="small"
            onClick={() => (spent.value = Math.min(BUDGET, spent.value + 12000))}
          />
        </row>
      </column>
    </column>
  );
}
// #endregion meter
