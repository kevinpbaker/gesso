import { percent, type UiChild } from 'gesso-core';
import { Button, Checkbox } from 'gesso-components';
import { bind, computed, internalState } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

const MUG = juniper.products.find(product => product.name === 'Speckled mug')!;

// #region row
/** The width the count sits in, so the row does not move when 9 becomes 10. */
const COUNT_WIDTH = 36;

/** The most of one product a single order may hold. */
const MAX_PER_ORDER = 6;

/**
 * One line of a Juniper order: two steppers, a checkbox, and a summary
 * worked out from both.
 *
 * Nothing here is written for a test. The steppers carry a `label`
 * because "−" and "+" are not names a person can act on, and the
 * checkbox is a real control with a keyboard of its own. Those are also
 * what keep the spec beside this file short.
 */
export function OrderLine(): UiChild {
  const quantity = internalState(1);
  const wrapped = internalState(false);
  const summary = computed(
    () =>
      `${quantity.value} × ${MUG.name} · ${formatMoney(quantity.value * MUG.priceCents)}` +
      (wrapped.value ? ', gift wrapped' : '')
  );
  const step = (by: number) => () => {
    quantity.value = Math.min(MAX_PER_ORDER, Math.max(0, quantity.value + by));
  };

  return (
    <column gap={12} padding={16} width={percent(100)}>
      <row gap={8} y="center">
        <text text={MUG.name} textStyle="body" flexGrow={1} />
        <Button
          label="One fewer mug"
          size="small"
          variant="outlined"
          disabled={computed(() => quantity.value === 0)}
          onClick={step(-1)}>
          <text text="−" textStyle="label" />
        </Button>
        <text text={computed(() => String(quantity.value))} textStyle="body" width={COUNT_WIDTH} textAlign="center" />
        <Button
          label="One more mug"
          size="small"
          variant="outlined"
          disabled={computed(() => quantity.value === MAX_PER_ORDER)}
          onClick={step(1)}>
          <text text="+" textStyle="label" />
        </Button>
      </row>
      <Checkbox label="Gift wrap this order" {...bind(wrapped, 'checked')} />
      <text text={summary} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion row
