import { percent, type UiChild } from 'gesso-core';
import { DataGrid, type DataGridColumn } from 'gesso-components';

import { formatMoney, juniper } from './sample';

/** One row per product, and a total row under them. */
export const PRODUCT_ROWS = juniper.products.length;
export const ROWS = PRODUCT_ROWS + 1;

/** A stored number of dollars as "$1,056.00". A formula's error code is drawn as it is. */
function money(value: string): string {
  const dollars = Number(value);
  return value === '' || Number.isNaN(dollars) ? value : formatMoney(Math.round(dollars * 100));
}

// #region grid
/**
 * The columns, and so the sheet's geometry: read once, when the grid is
 * built. Value is a formula over Price and Stock, so it is not editable.
 */
const COLUMNS: readonly DataGridColumn[] = [
  { key: 'name', header: 'Product', width: 150, editable: true },
  { key: 'glaze', header: 'Glaze', width: 100, editable: true },
  { key: 'price', header: 'Price', width: 80, editable: true, align: 'end', format: money },
  { key: 'stock', header: 'Stock', width: 64, editable: true, align: 'end' },
  { key: 'value', header: 'Value', width: 100, align: 'end', format: money }
];

/** What every cell holds before anyone edits it. Row numbers in a formula count from 1. */
function stored(row: number, column: string): string {
  if (row === PRODUCT_ROWS) {
    const total: Record<string, string> = {
      name: 'Total',
      stock: `=SUM(D1:D${PRODUCT_ROWS})`,
      value: `=SUM(E1:E${PRODUCT_ROWS})`
    };
    return total[column] ?? '';
  }
  const product = juniper.products[row];
  const values: Record<string, string> = {
    name: product.name,
    glaze: product.glaze,
    price: String(product.priceCents / 100),
    stock: String(product.stock),
    value: `=C${row + 1}*D${row + 1}`
  };
  return values[column];
}

/**
 * Juniper's stock sheet. The grid holds no values: it asks `getValue`
 * for the cells in view and reports each change through `onCellChange`.
 * The formulas follow an edit on their own.
 */
export function StockSheet(): UiChild {
  const edits = new Map<string, string>();
  return (
    <column padding={8} width={percent(100)} height={percent(100)} backgroundColor="background">
      <DataGrid
        label="Stock"
        columns={COLUMNS}
        rowCount={ROWS}
        getValue={(row, column) => edits.get(`${row}:${column}`) ?? stored(row, column)}
        onCellChange={(row, column, value) => edits.set(`${row}:${column}`, value)}
        frozenColumns={1}
        rowHeader
        formulas
        flexGrow={1}
        minHeight={0}
      />
    </column>
  );
}
// #endregion grid
