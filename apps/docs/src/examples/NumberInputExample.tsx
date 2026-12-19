import { percent, type UiChild } from 'gesso-core';
import { Button, NumberInput } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

const FOG_BOWL = juniper.products.find(product => product.name === 'Fog bowl')!;

// #region numbers
/**
 * A wholesale order line. Quantity is controlled, because the line
 * total is worked out from it. Parcel weight is uncontrolled and steps
 * by half a kilo.
 */
export function WholesaleLine(): UiChild {
  const quantity = internalState(2);
  const total = computed(
    () =>
      `${quantity.value} × ${formatMoney(FOG_BOWL.priceCents)} = ${formatMoney(quantity.value * FOG_BOWL.priceCents)}`
  );

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text={FOG_BOWL.name} textStyle="title" color="text" />
      <NumberInput
        label="Quantity"
        min={1}
        max={24}
        required
        value={quantity}
        onChange={next => (quantity.value = next)}
      />
      <row gap={12} y="center">
        <Button label="Case of 6" size="small" variant="outlined" onClick={() => (quantity.value = 6)} />
        <text text={total} textStyle="bodySmall" color="textMuted" />
      </row>
      <NumberInput label="Parcel weight (kg)" min={0} max={20} step={0.5} defaultValue={2.5} />
    </column>
  );
}
// #endregion numbers
