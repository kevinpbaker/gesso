import { percent, type UiChild } from 'gesso-core';
import { Combobox, type ComboboxOption } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { juniper } from './sample';

// #region combobox
/** Declared once: a fresh array per frame rebuilds every row. */
const CUSTOMERS: readonly ComboboxOption[] = juniper.customers.map(customer => ({
  value: customer.id,
  label: customer.name,
  detail: customer.country,
  keywords: [customer.city, customer.country]
}));

const TAGS: readonly ComboboxOption[] = [
  { value: 'gift', label: 'Gift idea', keywords: ['present'] },
  { value: 'seconds', label: 'Seconds', keywords: ['flaw', 'imperfect'] },
  { value: 'made-to-order', label: 'Made to order' },
  { value: 'wholesale', label: 'Wholesale', keywords: ['trade', 'stockist'] },
  { value: 'limited', label: 'Limited run' },
  { value: 'archived', label: 'Archived', detail: 'set by the shop', disabled: true }
];

const RAFAEL = juniper.customers.find(customer => customer.name === 'Rafael Ortega')!.id;

/**
 * A new order's customer and the product's tags: two lists someone
 * searches rather than reads. Customer is one value, found by name or
 * by city and country. Tags are several, and each Enter toggles one.
 */
export function NewOrder(): UiChild {
  const customer = internalState(RAFAEL);
  const tags = internalState<readonly string[]>(['gift']);

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Combobox
        label="Customer"
        placeholder={`Search ${CUSTOMERS.length} customers`}
        options={CUSTOMERS}
        value={customer}
        onChange={next => (customer.value = next)}
      />
      <Combobox
        label="Tags"
        placeholder="Add a tag"
        multiple
        options={TAGS}
        values={tags}
        onValuesChange={next => (tags.value = next)}
      />
    </column>
  );
}
// #endregion combobox
