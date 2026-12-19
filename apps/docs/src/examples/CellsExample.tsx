import { percent, type UiChild } from 'gesso-core';
import { NumberInput, SegmentedControl } from 'gesso-components';
import { computed, input, internalState, type Inputs } from 'gesso-framework';

import { findProduct, type Product } from './sample';

/** What a dollar buys in each currency the shop prices in. Sample rates, not live ones. */
const RATES = { USD: 1, EUR: 0.92, GBP: 0.79 } as const;

type Currency = keyof typeof RATES;

const CURRENCIES = (Object.keys(RATES) as Currency[]).map(code => ({ value: code, label: code }));

function money(cents: number, currency: Currency): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format((cents / 100) * RATES[currency]);
}

// #region line
/**
 * One order line, holding all three kinds of value at once.
 *
 *  - `currency` comes from the parent. `input()` reads the input cell
 *    and gives it a default, so the line follows a parent that changes
 *    its mind, without this body running a second time.
 *  - `quantity` is the line's own. `internalState` is for what
 *    originates here and dies with the component.
 *  - `total` is `computed` from the two above. It reads them as values
 *    and follows them as cells: nothing to keep in step, and no way for
 *    it to disagree with them.
 */
function OrderLine(inputs: Inputs<{ product: Product; currency?: Currency }>): UiChild {
  const product = inputs.product.value;
  const currency = input(inputs.currency, 'USD');
  const quantity = internalState(1);
  const total = computed(() => money(quantity.value * product.priceCents, currency.value));

  return (
    <row gap={12} y="center" width={percent(100)}>
      <column gap={2} flexGrow={1} flexShrink={1} minWidth={0}>
        <text text={product.name} textStyle="body" maxLines={1} textOverflow="ellipsis" />
        <text text={total} textStyle="title" />
      </column>
      <NumberInput
        label={`${product.name} quantity`}
        labelHidden
        min={1}
        max={9}
        value={quantity}
        onChange={next => (quantity.value = next)}
      />
    </row>
  );
}
// #endregion line

// #region order
export function Cells(): UiChild {
  const currency = internalState<Currency>('USD');

  return (
    <column gap={16} x="center" y="center" padding={16} width={percent(100)} height={percent(100)}>
      <column
        gap={12}
        padding={14}
        width={percent(100)}
        maxWidth={380}
        borderRadius={10}
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface">
        <OrderLine product={findProduct('prd-01')!} currency={currency} />
        <OrderLine product={findProduct('prd-07')!} currency={currency} />
      </column>
      <SegmentedControl
        label="Currency"
        options={CURRENCIES}
        value={currency}
        onChange={next => (currency.value = next as Currency)}
      />
    </column>
  );
}
// #endregion order
