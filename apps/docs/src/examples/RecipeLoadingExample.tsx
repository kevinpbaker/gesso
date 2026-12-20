import { percent, type UiChild } from 'gesso-core';
import { Button, Select, SkeletonText, Switch, type SelectOption } from 'gesso-components';
import { computed, Show, type Inputs } from 'gesso-framework';

import type { ProductPage } from './RecipeLoadingStore';
import { findProduct, formatMoney } from './sample';

/** An id the shop no longer sells, as an old link or an old order still names it. */
export const RETIRED_ID = 'prd-retired';

/** The products the page offers to open: a mug, a bowl, a planter, and one taken off the shop. */
export const SHELF: readonly SelectOption[] = [
  ...['prd-01', 'prd-07', 'prd-16'].map(id => ({ value: id, label: findProduct(id)?.name ?? id })),
  { value: RETIRED_ID, label: 'Hare’s fur bowl (retired)' }
];

/**
 * Juniper's product page: a skeleton while a product loads, the product
 * when it arrives, the failure and a retry when it does not, a line for a
 * product the shop no longer sells, and a shop window toggle that saves
 * optimistically.
 */
export function ProductScreen(inputs: Inputs<{ page: ProductPage }>): UiChild {
  const page = inputs.page.value;

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)}>
      <Select
        label="Product"
        options={SHELF}
        value={computed(() => page.selected.value ?? '')}
        onChange={id => void page.open(id)}
      />
      <ProductBody page={page} />
    </column>
  );
}

// #region states
/** One `Show` per status: a skeleton, the failure with a retry, a product the shop no longer sells, and the product. */
function ProductBody(inputs: Inputs<{ page: ProductPage }>): UiChild {
  const { product } = inputs.page.value;

  return (
    <column gap={10}>
      <Show when={computed(() => product.status.value === 'loading')}>
        {() => <SkeletonText lines={3} label="Loading the product" />}
      </Show>
      <Show when={computed(() => product.status.value === 'failed')}>
        {() => (
          <column gap={10} x="start">
            <text text={computed(() => product.error.value ?? undefined)} textStyle="body" color="danger" />
            <Button label="Try again" variant="outlined" onClick={() => void product.retry()} />
          </column>
        )}
      </Show>
      <Show when={computed(() => product.status.value === 'missing')}>
        {() => <text text="Juniper no longer sells this product." textStyle="body" color="textMuted" />}
      </Show>
      <Show when={product.value}>{() => <ProductDetails page={inputs.page.value} />}</Show>
    </column>
  );
}
// #endregion states

/** The loaded product, and the toggle that saves it to the shop window. */
function ProductDetails(inputs: Inputs<{ page: ProductPage }>): UiChild {
  const product = inputs.page.value.product.value;
  const name = computed(() => product.value?.name);
  const glaze = computed(() => `${product.value?.glaze} glaze`);
  const price = computed(() => formatMoney(product.value?.priceCents ?? 0));
  const stock = computed(() => `${product.value?.stock} on the shelf`);

  return (
    <column gap={6}>
      <text text={name} textStyle="title" />
      <text text={glaze} textStyle="bodySmall" color="textMuted" />
      <row gap={12} y="baseline">
        <text text={price} textStyle="bodyLarge" />
        <text text={stock} textStyle="bodySmall" color="textMuted" />
      </row>
      <WindowToggle page={inputs.page.value} />
    </column>
  );
}

// #region toggle
/** Changes on the press; `pending` says a save is still in the air. */
function WindowToggle(inputs: Inputs<{ page: ProductPage }>): UiChild {
  const page = inputs.page.value;
  const saving = computed(() => page.feature.pending.value > 0);

  return (
    <row gap={10} y="center" paddingTop={8}>
      <Switch
        label="In the shop window"
        checked={page.inWindow}
        onChange={() => void page.feature.run(page.selected.value!)}
      />
      <Show when={saving}>{() => <text text="Saving…" textStyle="bodySmall" color="textMuted" />}</Show>
    </row>
  );
}
// #endregion toggle
