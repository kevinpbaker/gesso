import { percent, type UiChild } from 'gesso-core';
import { Each, Show, type Inputs } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/** Three mugs, two of them nearly sold out. */
export const MUGS: readonly Product[] = ['Speckled mug', 'Moss mug', 'Tall latte mug'].map(name =>
  juniper.products.find(product => product.name === name)!
);

/** At or below this, a card says the mug is running out. */
export const LOW = 5;

// #region badge
/**
 * A product card with a badge pinned to its corner. The card is
 * `position="relative"`, which makes it the containing block; the badge
 * is `position="absolute"` with `top` and `right`, so it is placed
 * against the card's corner and takes no room in the card's column.
 */
function ProductCard(inputs: Inputs<{ product: Product }>): UiChild {
  const product = inputs.product.value;
  return (
    <column
      role="group"
      label={product.name}
      position="relative"
      width={150}
      gap={4}
      padding={8}
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <box height={80} borderRadius={6} backgroundColor="controlBackground" />
      <text text={product.name} textStyle="label" />
      <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color="textMuted" />
      <Show when={product.stock <= LOW}>
        {() => (
          <text
            text={`${product.stock} left`}
            position="absolute"
            top={14}
            right={14}
            paddingX={6}
            paddingY={2}
            borderRadius={4}
            textStyle="label"
            color="background"
            backgroundColor="danger"
          />
        )}
      </Show>
    </column>
  );
}
// #endregion badge

/** The mugs shelf of the shop. */
export function MugShelf(): UiChild {
  return (
    <row flexWrap="wrap" gap={12} padding={16} width={percent(100)} height={percent(100)} y="start">
      <Each of={MUGS} by={product => product.id}>
        {product => <ProductCard product={product} />}
      </Each>
    </row>
  );
}
