import { percent, type UiChild } from 'gesso-core';
import { Checkbox } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

/** A Fog bowl in the cart. */
export const BOWL = juniper.products.find(product => product.name === 'Fog bowl')!;

/** What gift wrap adds, in cents. */
export const GIFT_WRAP_CENTS = 400;

// #region checkbox
/**
 * The last step of checkout. Gift wrap is controlled and moves the
 * total; the care card is required, so it is `invalid` until ticked;
 * the receipt box keeps its own value; insurance is disabled for this
 * address.
 */
export function CheckoutOptions(): UiChild {
  const giftWrap = internalState(false);
  const care = internalState(false);
  const total = computed(() => formatMoney(BOWL.priceCents + (giftWrap.value ? GIFT_WRAP_CENTS : 0)));

  return (
    <column gap={10} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text={`${BOWL.name}, ${formatMoney(BOWL.priceCents)}`} textStyle="title" />
      <Checkbox
        label={`Gift wrap, ${formatMoney(GIFT_WRAP_CENTS)}`}
        checked={giftWrap}
        onChange={next => (giftWrap.value = next)}
      />
      <Checkbox label="Email me a receipt" defaultChecked />
      <Checkbox label="Insure the parcel" checked={false} disabled />
      <Checkbox
        label="I have read the care card"
        checked={care}
        onChange={next => (care.value = next)}
        required
        invalid={computed(() => !care.value)}
      />
      <text text={computed(() => `Total ${total.value}`)} textStyle="label" />
    </column>
  );
}
// #endregion checkbox
