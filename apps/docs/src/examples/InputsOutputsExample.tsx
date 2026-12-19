import { Subject } from 'rxjs';

import { percent, type UiChild } from 'gesso-core';
import { Button, Divider } from 'gesso-components';
import { computed, Each, input, internalState, into, type ComponentContext, type Inputs } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/** Four things from Juniper's shelf. */
export const SHELF: readonly Product[] = ['Speckled mug', 'Fog bowl', 'Side plate', 'Moss planter'].map(name =>
  juniper.products.find(product => product.name === name)!
);

// #region declare
interface ProductRowInputs {
  /** Required: the parent passes it, as a value or an Observable. */
  product: Product;
  /** Optional: arrives as a cell that may hold undefined. */
  inBasket?: number;
  /** An output: the parent passes a handler, or `into(subject)`. */
  onAdd: (product: Product) => void;
}

export function ProductRow(inputs: Inputs<ProductRowInputs>): UiChild {
  const inBasket = input(inputs.inBasket, 0);
  const name = computed(() => inputs.product.value.name);
  const price = computed(() => formatMoney(inputs.product.value.priceCents));
  const note = computed(() => (inBasket.value === 0 ? price.value : `${price.value} · ${inBasket.value} in basket`));
  // #endregion declare
  // #region emit
  return (
    <row gap={12} y="center" paddingTop={8} paddingBottom={8}>
      <column flexGrow={1} flexShrink={1} minWidth={0} gap={2}>
        <text text={name} textStyle="body" maxLines={1} textOverflow="ellipsis" />
        <text text={note} textStyle="bodySmall" color="textMuted" />
      </column>
      <Button
        label={computed(() => `Add ${name.value}`)}
        size="small"
        variant="tonal"
        onClick={() => inputs.onAdd.emit(inputs.product.value)}>
        <text text="Add" textStyle="label" />
      </Button>
    </row>
  );
  // #endregion emit
}

// #region receive
export function Shelf(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const added = new Subject<Product>();
  const basket = internalState<readonly Product[]>([]);
  // Every row's output arrives on one stream.
  ctx.effect(added, product => (basket.value = [...basket.value, product]));
  const summary = computed(() => {
    const total = basket.value.reduce((sum, product) => sum + product.priceCents, 0);
    return basket.value.length === 0 ? 'Your basket is empty' : `${basket.value.length} items · ${formatMoney(total)}`;
  });

  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <Each of={SHELF} by="id">
        {product => (
          <ProductRow
            product={product}
            inBasket={computed(() => basket.value.filter(item => item.id === product.id).length)}
            onAdd={into(added)}
          />
        )}
      </Each>
      <Divider />
      <text text={summary} textStyle="body" fontWeight={600} paddingTop={12} />
    </column>
  );
}
// #endregion receive
