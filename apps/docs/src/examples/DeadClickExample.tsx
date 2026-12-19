import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findProduct, formatMoney } from './sample';

/** The mug the card sells. */
const MUG = findProduct('prd-03')!;

// #region card
/**
 * A product card with a dead button. The whole card was made to open
 * the product by laying a box over it, and that box comes after the
 * button in the tree, so it covers the button and takes every press
 * meant for it. "Add to cart" never runs; the product opens instead.
 */
export function ProductCard(): UiChild {
  const inCart = internalState(0);
  const opened = internalState(0);
  return (
    <column gap={8} padding={16} width={percent(100)} position="relative" backgroundColor="surface" borderRadius={8}>
      <text text={MUG.name} textStyle="title" />
      <text text={`${formatMoney(MUG.priceCents)}, ${MUG.glaze} glaze`} textStyle="bodySmall" color="textMuted" />
      <row>
        <Button label="Add to cart" variant="filled" tone="accent" onClick={() => inCart.value++} />
      </row>
      <text text={computed(() => `${inCart.value} in cart`)} textStyle="bodySmall" color="textMuted" />
      <box position="absolute" left={0} top={0} right={0} bottom={0} cursor="pointer" onClick={() => opened.value++} />
    </column>
  );
}
// #endregion card
