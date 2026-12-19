import { fr, minmax, percent, type UiChild } from 'gesso-core';
import { Button, DataTable, type DataColumn, type DataTableSort } from 'gesso-components';
import { computed, internalState, Show } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/**
 * The columns, declared once: they are the table's track list, read when
 * the table is built. Category has no `compare`, so it does not sort.
 * Every cell binds the `color` it is handed, so it stays readable on a
 * chosen row.
 */
const COLUMNS: readonly DataColumn<Product>[] = [
  {
    key: 'name',
    header: 'Product',
    width: minmax(0, fr(2)),
    compare: (a, b) => a.name.localeCompare(b.name),
    cell: (product, _index, color) => (
      <text text={product.name} textStyle="bodySmall" color={color} maxLines={1} textOverflow="ellipsis" />
    )
  },
  {
    key: 'category',
    header: 'Category',
    width: minmax(0, fr(1)),
    cell: (product, _index, color) => <text text={product.category} textStyle="bodySmall" color={color} />
  },
  {
    key: 'price',
    header: 'Price',
    width: 64,
    align: 'end',
    compare: (a, b) => a.priceCents - b.priceCents,
    cell: (product, _index, color) => (
      <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color={color} />
    )
  },
  {
    key: 'stock',
    header: 'Stock',
    width: 52,
    align: 'end',
    compare: (a, b) => a.stock - b.stock,
    cell: (product, _index, color) => <text text={String(product.stock)} textStyle="bodySmall" color={color} />
  }
];

const LOWEST_STOCK: DataTableSort = { column: 'stock', direction: 'ascending' };

// #region table
/** Named once, because a JSX tag cannot carry a type argument. */
const ProductTable = DataTable<Product>;

/**
 * Juniper's products. The application owns the sort, so a button can
 * write the same value a header press asks for, and owns the chosen
 * row, which is an index into `rows` and so survives a sort.
 */
export function Inventory(): UiChild {
  const products = juniper.products;
  const sort = internalState<DataTableSort | null>(null);
  const chosen = internalState(-1);

  return (
    <column gap={12} padding={12} width={percent(100)} height={percent(100)}>
      <row>
        <Button
          label="Lowest stock first"
          variant="outlined"
          size="small"
          onClick={() => (sort.value = LOWEST_STOCK)}
        />
      </row>
      <ProductTable
        label="Products"
        columns={COLUMNS}
        rows={products}
        rowHeight={28}
        columnGap={8}
        flexGrow={1}
        minHeight={0}
        sort={sort}
        onSortChange={next => (sort.value = next)}
        selectedRow={chosen}
        onSelect={index => (chosen.value = index)}
      />
      <Show when={computed(() => chosen.value >= 0)}>
        {() => (
          <text
            text={computed(() => {
              const product = products[chosen.value];
              return `${product.name}: ${product.glaze} glaze, ${product.stock} in stock`;
            })}
            textStyle="body"
          />
        )}
      </Show>
    </column>
  );
}
// #endregion table
