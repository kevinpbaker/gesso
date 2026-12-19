import { auto, fr, percent, type UiChild } from 'gesso-core';
import { Switch } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

const MUG = juniper.products.find(product => product.name === 'Speckled mug')!;

/** The middle row's label, short and in full. */
export const PRICE_LABELS = { short: 'Price', full: 'Price before tax' } as const;
export const NOTE = 'Thrown by hand in the studio, so each one differs a little.';

// #region table
/**
 * A product's details: three rows of label and value, and a note across
 * the bottom. The first column is one `auto` track, as wide as the
 * widest label in the whole grid, so every value starts on the same
 * line. `fr(1)` gives the values what is left, and `columnSpan={2}`
 * puts the note across both tracks.
 */
function ProductDetails(inputs: Inputs<{ priceLabel: string }>): UiChild {
  return (
    <grid
      columns={[auto, fr(1)]}
      columnGap={16}
      rowGap={8}
      width={percent(100)}
      padding={16}
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text="Glaze" textStyle="label" color="textMuted" />
      <text text={MUG.glaze} textStyle="body" />

      <text text={inputs.priceLabel} textStyle="label" color="textMuted" />
      <text text={formatMoney(MUG.priceCents)} textStyle="body" />

      <text text="Stock" textStyle="label" color="textMuted" />
      <text text={`${MUG.stock} on the shelf`} textStyle="body" />

      <text text={NOTE} columnSpan={2} textStyle="bodySmall" color="textMuted" />
    </grid>
  );
}
// #endregion table

/** The details of the Speckled mug, with a choice of short or full labels. */
export function GridProduct(): UiChild {
  const full = internalState(false);
  return (
    <column gap={14} padding={16} width={percent(100)} height={percent(100)} y="center">
      <text text={MUG.name} textStyle="title" />
      <ProductDetails priceLabel={computed(() => (full.value ? PRICE_LABELS.full : PRICE_LABELS.short))} />
      <Switch label="Full labels" checked={full} onChange={next => (full.value = next)} />
    </column>
  );
}
