import { percent, type UiChild } from 'gesso-core';
import { Chip } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { formatMoney, juniper, type ProductCategory } from './sample';

/** The products the studio should make more of soon. */
const LOW = new Set(juniper.stockLevels.filter(level => level.state !== 'In stock').map(level => level.productId));

const CATEGORIES: readonly ProductCategory[] = ['Mugs', 'Bowls', 'Plates', 'Planters', 'Glazes'];

/** How many rows of the result the example has room for. */
export const ROWS = 4;

// #region chip
/**
 * The shop's product list, narrowed by chips. The category row is
 * controlled: one cell holds the choice and each chip reads whether it
 * is the chosen one. The small outlined row holds a switch, a chip
 * that is never on, and one that is disabled.
 */
export function ProductFilters(): UiChild {
  const category = internalState<ProductCategory | null>(null);
  const lowOnly = internalState(false);
  const shown = computed(() =>
    juniper.products.filter(
      product =>
        (category.value === null || product.category === category.value) && (!lowOnly.value || LOW.has(product.id))
    )
  );

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={8} rowGap={8} flexWrap="wrap" role="group" label="Category">
        <Chip label="All" selected={computed(() => category.value === null)} onPress={() => (category.value = null)} />
        {CATEGORIES.map(name => (
          <Chip
            key={name}
            label={name}
            count={juniper.products.filter(product => product.category === name).length}
            selected={computed(() => category.value === name)}
            onPress={() => (category.value = category.value === name ? null : name)}
          />
        ))}
      </row>
      <row gap={6} rowGap={6} flexWrap="wrap">
        <Chip
          label="Low stock"
          variant="outlined"
          size="small"
          selected={lowOnly}
          onPress={next => (lowOnly.value = next)}
        />
        <Chip
          label="Clear filters"
          variant="outlined"
          size="small"
          onPress={() => {
            category.value = null;
            lowOnly.value = false;
          }}
        />
        <Chip label="On sale" description="Nothing is on sale this week" variant="outlined" size="small" disabled />
      </row>
      <column gap={4}>
        <Each of={computed(() => shown.value.slice(0, ROWS))} by="id">
          {product => (
            <row gap={8}>
              <text text={product.name} flexGrow={1} maxLines={1} />
              <text text={formatMoney(product.priceCents)} color="textMuted" />
            </row>
          )}
        </Each>
        <text text={computed(() => `${shown.value.length} products`)} textStyle="bodySmall" color="textMuted" />
      </column>
    </column>
  );
}
// #endregion chip
