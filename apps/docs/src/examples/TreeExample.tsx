import { percent, type UiChild } from 'gesso-core';
import { Button, Tree, type TreeNode } from 'gesso-components';
import { computed, internalState, Show } from 'gesso-framework';

import { findProduct, formatMoney, juniper, type ProductCategory } from './sample';

const CATEGORIES: readonly ProductCategory[] = ['Mugs', 'Bowls', 'Plates', 'Planters', 'Glazes'];

/**
 * The catalogue, nested: a branch per category, a leaf per product. A
 * key is unique across the whole tree, so the categories use their
 * names and the products their ids.
 */
export const CATALOGUE: readonly TreeNode[] = CATEGORIES.map(category => ({
  key: category,
  label: category,
  children: juniper.products
    .filter(product => product.category === category)
    .map(product => ({ key: product.id, label: product.name }))
}));

/** What the line under the tree says about the chosen row. */
function describe(key: string): string {
  const product = findProduct(key);
  if (product === undefined) {
    const count = CATALOGUE.find(node => node.key === key)?.children?.length ?? 0;
    return `${key}: ${count} products`;
  }
  return `${product.name}: ${formatMoney(product.priceCents)}, ${product.stock} in stock`;
}

// #region tree
/**
 * Juniper's catalogue. The application owns the open set, so Expand all
 * and Collapse all write the same value a press on a branch asks for.
 * The chosen row is a key, so opening a branch above it does not move it.
 */
export function Catalogue(): UiChild {
  const expanded = internalState<readonly string[]>(['Mugs']);
  const selected = internalState<string | null>(null);

  return (
    <column gap={10} padding={12} width={percent(100)} height={percent(100)}>
      <row gap={8}>
        <Button label="Expand all" variant="outlined" size="small" onClick={() => (expanded.value = CATEGORIES)} />
        <Button label="Collapse all" variant="outlined" size="small" onClick={() => (expanded.value = [])} />
      </row>
      <Tree
        label="Catalogue"
        nodes={CATALOGUE}
        flexGrow={1}
        minHeight={0}
        expanded={expanded}
        onExpandedChange={next => (expanded.value = next)}
        selectedKey={selected}
        onSelect={key => (selected.value = key)}
      />
      <Show when={selected}>{() => <text text={computed(() => describe(selected.value!))} textStyle="body" />}</Show>
    </column>
  );
}
// #endregion tree
