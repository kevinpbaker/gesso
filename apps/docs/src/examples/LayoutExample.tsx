import { percent, type UiAlignment, type UiChild } from 'gesso-core';
import { SegmentedControl, type SegmentedOption } from 'gesso-components';
import { internalState, type Inputs } from 'gesso-framework';

import { findProduct, formatMoney, type Product } from './sample';

const ALONG: readonly SegmentedOption[] = [
  { value: 'start', label: 'start' },
  { value: 'center', label: 'center' },
  { value: 'end', label: 'end' },
  { value: 'space-between', label: 'between' }
];

const ACROSS: readonly SegmentedOption[] = [
  { value: 'stretch', label: 'stretch' },
  { value: 'start', label: 'start' },
  { value: 'center', label: 'center' },
  { value: 'end', label: 'end' }
];

const SHELF: readonly Product[] = ['prd-02', 'prd-08', 'prd-13'].map(id => findProduct(id)!);

// #region row
/**
 * A shelf of three products, and the two props that place them.
 *
 * `x` places the children along the row; `y` places them across it.
 * None of the cards sets a height, which is what lets `y="stretch"` do
 * anything: stretch gives a child the row's height only when the child
 * has not chosen one.
 */
function Shelf(inputs: Inputs<{ x: UiAlignment; y: UiAlignment }>): UiChild {
  return (
    <row
      x={inputs.x}
      y={inputs.y}
      gap={8}
      padding={10}
      width={percent(100)}
      height={120}
      borderRadius={10}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <ProductCard product={SHELF[0]} />
      <ProductCard product={SHELF[1]} />
      <ProductCard product={SHELF[2]} />
    </row>
  );
}

/** Sized by what is in it across the row, so `stretch` has something to change. */
function ProductCard(inputs: Inputs<{ product: Product }>): UiChild {
  const product = inputs.product.value;
  return (
    <column width={88} gap={2} padding={8} borderRadius={6} backgroundColor="background">
      <text text={product.name} textStyle="label" maxLines={1} textOverflow="ellipsis" />
      <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion row

export function Layout(): UiChild {
  const x = internalState<UiAlignment>('start');
  const y = internalState<UiAlignment>('stretch');

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} y="center">
      <Shelf x={x} y={y} />
      <row gap={8} y="center">
        <text text="x" textStyle="label" color="textMuted" width={12} />
        <SegmentedControl
          label="x"
          size="small"
          options={ALONG}
          value={x}
          onChange={next => (x.value = next as UiAlignment)}
        />
      </row>
      <row gap={8} y="center">
        <text text="y" textStyle="label" color="textMuted" width={12} />
        <SegmentedControl
          label="y"
          size="small"
          options={ACROSS}
          value={y}
          onChange={next => (y.value = next as UiAlignment)}
        />
      </row>
    </column>
  );
}
