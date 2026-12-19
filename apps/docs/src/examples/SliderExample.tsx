import { percent, type UiChild } from 'gesso-core';
import { Slider } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** Declared once, not in the call: a new function on every render would be a new value to bind. */
const unitsLeft = (units: number) => `${units} left`;
const dollars = (amount: number) => `$${amount}`;

// #region sliders
/**
 * Two of the shop's settings. The stock warning is controlled, because
 * the page counts the products it would flag as it moves. The free
 * shipping threshold is uncontrolled and draws a thumb to drag.
 */
export function ShopThresholds(): UiChild {
  const warnAt = internalState(5);
  const flagged = computed(() => juniper.products.filter(product => product.stock <= warnAt.value).length);

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Slider
        label="Warn when stock falls to"
        min={0}
        max={20}
        format={unitsLeft}
        value={warnAt}
        onChange={next => (warnAt.value = next)}
      />
      <text
        text={computed(() => `${flagged.value} of ${juniper.products.length} products would show as low`)}
        textStyle="bodySmall"
        color="textMuted"
      />
      <Slider label="Free shipping over" min={0} max={200} step={10} defaultValue={80} format={dollars} thumb />
    </column>
  );
}
// #endregion sliders
