import { percent, type UiChild } from 'gesso-core';
import { Button, DataGrid, SegmentedControl, type DataGridColumn } from 'gesso-components';
import { computed, pagesOf, rowSource } from 'gesso-framework';

import { formatMoney, integerBetween, juniper, pick, seeded } from './sample';

// #region data
export interface Sale {
  readonly id: number;
  readonly product: string;
  readonly category: string;
  /** The day it was sold, as `2026-03-14`. */
  readonly sold: string;
  readonly cents: number;
}

/** A year of sales over the counter, the same on every load. */
export const SALES: readonly Sale[] = (() => {
  const random = seeded(0x5a1e);
  return Array.from({ length: 5000 }, (_, index) => {
    const product = pick(random, juniper.products);
    const month = String(integerBetween(random, 1, 12)).padStart(2, '0');
    const day = String(integerBetween(random, 1, 28)).padStart(2, '0');
    return {
      id: index + 1,
      product: product.name,
      category: product.category,
      sold: `2026-${month}-${day}`,
      cents: product.priceCents
    };
  });
})();
// #endregion data

const COLUMNS: readonly DataGridColumn[] = [
  { key: 'product', header: 'Product', width: 150, sortable: true },
  { key: 'category', header: 'Category', width: 96, sortable: true },
  { key: 'sold', header: 'Sold', width: 92, sortable: true },
  {
    key: 'cents',
    header: 'Price',
    width: 72,
    align: 'end',
    sortable: true,
    format: cents => formatMoney(Number(cents))
  }
];

/** `2026-03` as `March 2026`. */
const monthName = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// #region screen
/** What the sales can be grouped by. `month` is not a column: `groupValue` makes it. */
const GROUPINGS = [
  { value: 'none', label: 'None' },
  { value: 'category', label: 'Category' },
  { value: 'month', label: 'Month' }
];

/** The sales, in groups that open and close. */
export function SalesByGroup(): UiChild {
  const sales = rowSource<Sale>({
    load: pagesOf(SALES, { groupValue: { month: sale => sale.sold.slice(0, 7) } }),
    by: sale => sale.id,
    group: 'category',
    groupsOpen: false
  });

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center" x="space-between">
        <SegmentedControl
          label="Group by"
          size="small"
          options={GROUPINGS}
          value={computed(() => sales.group.value ?? 'none')}
          onChange={by => sales.groupBy(by === 'none' ? null : by)}
        />
        <row gap={6}>
          <Button label="Open all" size="small" variant="outlined" onClick={() => sales.setAllOpen(true)} />
          <Button label="Close all" size="small" variant="outlined" onClick={() => sales.setAllOpen(false)} />
        </row>
      </row>
      <DataGrid
        label="Sales"
        columns={COLUMNS}
        source={sales}
        groupLabel={({ by, value }) => (by === 'month' ? monthName.format(new Date(`${value}-01`)) : String(value))}
        flexGrow={1}
        minHeight={0}
      />
      <text
        text={computed(() => `${sales.total.value.toLocaleString('en-US')} sales`)}
        role="status"
        textStyle="bodySmall"
        color="textMuted"
      />
    </column>
  );
}
// #endregion screen
