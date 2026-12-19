import { percent, type UiChild } from 'gesso-core';
import { Button, RangeSlider } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** Declared once, not in the call: a new function on every render would be a new value to bind. */
const dollars = (amount: number) => `$${amount}`;
const hour = (value: number) => (value < 12 ? `${value} am` : value === 12 ? '12 pm' : `${value - 12} pm`);
/** The thumbs of the class times, named outright in place of "Minimum class time" and "Maximum class time". */
const TIME_THUMBS = ['Starts after', 'Starts before'] as const;

// #region range
/**
 * Two filters on the shop's pages. Price is controlled, because the
 * page counts the products inside it; its thumbs keep $10 apart. Class
 * time is uncontrolled, and its thumbs are named outright.
 */
export function ShopFilters(): UiChild {
  const price = internalState<readonly [number, number]>([20, 60]);
  const inside = computed(() => {
    const [low, high] = price.value;
    return juniper.products.filter(product => product.priceCents >= low * 100 && product.priceCents <= high * 100)
      .length;
  });

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <RangeSlider
        label="Price"
        min={0}
        max={100}
        step={2}
        minDistance={10}
        format={dollars}
        value={price}
        onChange={next => (price.value = next)}
      />
      <row gap={12} y="center">
        <Button label="Any price" size="small" variant="outlined" onClick={() => (price.value = [0, 100])} />
        <text
          text={computed(() => `${inside.value} of ${juniper.products.length} products`)}
          textStyle="bodySmall"
          color="textMuted"
        />
      </row>
      <RangeSlider
        label="Class time"
        thumbLabels={TIME_THUMBS}
        min={9}
        max={21}
        minDistance={1}
        defaultValue={[10, 17]}
        format={hour}
      />
    </column>
  );
}
// #endregion range
