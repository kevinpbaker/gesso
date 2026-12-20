import { percent, type UiChild } from 'gesso-core';
import { Select, type SelectOption } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

// #region type-ahead
/** The glazes the page walks through, in the order the list shows them. */
const GLAZES: readonly SelectOption[] = ['Ash white', 'Celadon', 'Fog', 'Moss', 'Shino', 'Speckled oat', 'Tenmoku'].map(
  name => ({ value: name, label: name })
);

/** Every product on the shelf, so `tall p` has two Talls to tell apart. */
const PRODUCTS: readonly SelectOption[] = juniper.products.map(product => ({ value: product.id, label: product.name }));

/**
 * Two selects to type into. Glaze starts on Celadon, so `s` lands on
 * Shino and `s` again walks on to Speckled oat. Product starts empty,
 * so `tall p` reaches Tall planter past Tall latte mug.
 */
export function TypeAhead(): UiChild {
  const glaze = internalState('Celadon');
  const product = internalState('');
  const summary = computed(() => {
    const chosen = PRODUCTS.find(option => option.value === product.value);
    return chosen ? `${chosen.label} in ${glaze.value}` : `No product chosen, glazed ${glaze.value}`;
  });

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Select label="Glaze" options={GLAZES} value={glaze} onChange={next => (glaze.value = next)} />
      <Select
        label="Product"
        options={PRODUCTS}
        placeholder="Choose a product"
        value={product}
        onChange={next => (product.value = next)}
      />
      <text text={summary} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion type-ahead
