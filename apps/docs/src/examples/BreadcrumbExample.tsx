import { percent, type UiChild } from 'gesso-core';
import { Breadcrumb, Button, type BreadcrumbItem } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

import { findProduct, formatMoney, juniper, type ProductCategory } from './sample';

const CATEGORIES: readonly ProductCategory[] = ['Mugs', 'Bowls', 'Plates', 'Planters', 'Glazes'];

const ROOT: BreadcrumbItem = { value: 'shop', label: 'Juniper' };
const PRODUCTS: BreadcrumbItem = { value: 'products', label: 'Products' };

/** The places one level below a crumb: the shop's sections, a section's categories, a category's products. */
function below(place: string): readonly BreadcrumbItem[] {
  if (place === 'shop') {
    return [PRODUCTS];
  }
  if (place === 'products') {
    return CATEGORIES.map(category => ({ value: category, label: category }));
  }
  return juniper.products
    .filter(product => product.category === place)
    .map(product => ({ value: product.id, label: product.name }));
}

// #region breadcrumb
/**
 * Juniper's catalogue, walked down from the shop. The trail is the
 * application's: following a crumb cuts the trail back to it, and the
 * buttons under it go one level deeper. With `maxItems` at 3, a trail
 * four deep folds its middle into one crumb.
 */
export function CatalogueTrail(): UiChild {
  const trail = internalState<readonly BreadcrumbItem[]>([ROOT, PRODUCTS, { value: 'Bowls', label: 'Bowls' }]);
  const here = computed(() => trail.value[trail.value.length - 1].value);
  const product = computed(() => findProduct(here.value));
  const places = computed(() => below(here.value));

  const follow = (value: string) => {
    const at = trail.value.findIndex(item => item.value === value);
    trail.value = trail.value.slice(0, at + 1);
  };

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)}>
      <Breadcrumb label="Catalogue" items={trail} onSelect={follow} maxItems={3} />
      <Show when={product}>
        {() => (
          <text
            text={computed(() => `${formatMoney(product.value!.priceCents)}, ${product.value!.stock} in stock`)}
            textStyle="body"
          />
        )}
      </Show>
      <column gap={2} x="start">
        <Each of={places} by="value">
          {place => (
            <Button
              label={place.label}
              variant="plain"
              size="small"
              onClick={() => (trail.value = [...trail.value, place])}
            />
          )}
        </Each>
      </column>
    </column>
  );
}
// #endregion breadcrumb
