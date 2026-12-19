import { percent, type UiChild } from 'gesso-core';
import { Divider } from 'gesso-components';

import { formatMoney, juniper, type Product } from './sample';

function product(name: string): Product {
  const found = juniper.products.find(candidate => candidate.name === name);
  if (found === undefined) {
    throw new Error(`No product named ${name}.`);
  }
  return found;
}

/** The product the panel describes. */
export const MUG = product('Speckled mug');

/** One fact about the product, as a label over a value. */
function Fact(label: string, value: string): UiChild {
  return (
    <column gap={2} flexGrow={1} flexBasis={0}>
      <text text={label} textStyle="bodySmall" color="textMuted" />
      <text text={value} textStyle="label" />
    </column>
  );
}

// #region divider
/**
 * A product's summary: a horizontal rule under the name, and vertical
 * rules between the facts in the row below it.
 */
export function ProductSummary(): UiChild {
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <column gap={4}>
        <text text={MUG.name} textStyle="title" />
        <text text={`${MUG.glaze} glaze, thrown and glazed in the studio`} textStyle="body" color="textMuted" />
      </column>
      <Divider />
      <row gap={12}>
        {Fact('Price', formatMoney(MUG.priceCents))}
        <Divider direction="column" />
        {Fact('In stock', String(MUG.stock))}
        <Divider direction="column" />
        {Fact('Category', MUG.category)}
      </row>
    </column>
  );
}
// #endregion divider
