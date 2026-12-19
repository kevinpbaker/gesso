import { percent, type UiChild } from 'gesso-core';
import { Each, type Inputs } from 'gesso-framework';

import { formatMoney, juniper, type Product, type ProductCategory } from './sample';

/** The shop's products, grouped by category in shelf order. */
export const SHELVES: readonly { category: ProductCategory; products: readonly Product[] }[] = (
  ['Mugs', 'Bowls', 'Plates', 'Planters', 'Glazes'] as const
).map(category => ({ category, products: juniper.products.filter(product => product.category === category) }));

/** One product row, at a fixed height so the spec's arithmetic is checkable. */
export const ROW_HEIGHT = 36;
export const HEADER_HEIGHT = 28;

// #region section
/**
 * One category under a header that stays with it. `position="sticky"`
 * and `top={0}` hold the header at the top of the nearest scroll
 * container, the list. The header lives inside this `column`, and a
 * sticky node never leaves its parent's box, so when the category
 * scrolls away its header goes with it and the next one takes the edge.
 */
function Shelf(inputs: Inputs<{ category: ProductCategory; products: readonly Product[] }>): UiChild {
  return (
    <column>
      <row
        position="sticky"
        top={0}
        height={HEADER_HEIGHT}
        paddingX={10}
        x="space-between"
        y="center"
        backgroundColor="surface"
        role="heading"
        level={2}
        label={inputs.category}>
        <text text={inputs.category} textStyle="label" />
        <text text={`${inputs.products.value.length} items`} textStyle="bodySmall" color="textMuted" />
      </row>
      <Each of={inputs.products} by={product => product.id}>
        {product => (
          <row role="listitem" label={product.name} height={ROW_HEIGHT} paddingX={10} x="space-between" y="center">
            <text text={product.name} textStyle="body" />
            <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion section

/** The shop's catalogue, a category at a time. */
export function Catalogue(): UiChild {
  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <scrollview
        flexGrow={1}
        width={percent(100)}
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        backgroundColor="background"
        role="list"
        label="Catalogue">
        <Each of={SHELVES} by={shelf => shelf.category}>
          {shelf => <Shelf category={shelf.category} products={shelf.products} />}
        </Each>
      </scrollview>
    </column>
  );
}
