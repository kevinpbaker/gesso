import { percent, type UiChild } from 'gesso-core';
import { RadioGroup, type RadioOption } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoney } from './sample';

// #region radiogroup
/** What each way of getting the order home costs, in cents. */
const SHIPPING_CENTS: Readonly<Record<string, number>> = { standard: 0, express: 1200, pickup: 0 };

const DELIVERY: readonly RadioOption[] = [
  { value: 'standard', label: 'Standard, 5 days, free' },
  { value: 'express', label: `Express, 2 days, ${formatMoney(1200)}` },
  { value: 'pickup', label: 'Pick up at the studio' },
  { value: 'courier', label: 'Same-day courier', disabled: true }
];

const GLAZES: readonly RadioOption[] = [
  { value: 'oat', label: 'Speckled oat' },
  { value: 'fog', label: 'Fog' },
  { value: 'moss', label: 'Moss' }
];

/**
 * Two choices at checkout. Delivery is controlled, so the shipping line
 * follows it; the courier is disabled, so the arrows step over it. The
 * glaze group owns its value and lays itself out across.
 */
export function CheckoutChoices(): UiChild {
  const delivery = internalState('standard');
  const shipping = computed(() => `Shipping ${formatMoney(SHIPPING_CENTS[delivery.value] ?? 0)}`);

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <column gap={6}>
        <text text="Delivery" textStyle="label" />
        <RadioGroup label="Delivery" options={DELIVERY} value={delivery} onChange={next => (delivery.value = next)} />
      </column>
      <column gap={6}>
        <text text="Glaze" textStyle="label" />
        <RadioGroup label="Glaze" options={GLAZES} defaultValue="oat" direction="row" />
      </column>
      <text text={shipping} color="textMuted" />
    </column>
  );
}
// #endregion radiogroup
