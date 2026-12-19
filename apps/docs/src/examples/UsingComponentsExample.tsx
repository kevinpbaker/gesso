import { percent, type UiChild } from 'gesso-core';
import { Button, Checkbox, NumberInput, Select, Switch, TextInput } from 'gesso-components';
import { bind, computed, internalState } from 'gesso-framework';

import { juniper, type ProductCategory } from './sample';

const CATEGORIES: readonly { value: ProductCategory; label: string }[] = [
  { value: 'Mugs', label: 'Mugs' },
  { value: 'Bowls', label: 'Bowls' },
  { value: 'Plates', label: 'Plates' },
  { value: 'Planters', label: 'Planters' },
  { value: 'Glazes', label: 'Glazes' }
];

/** The product the editor opens on: the shop's first, the Speckled mug. */
export const EDITED = juniper.products[0];

// #region editor
/**
 * Editing one product in Juniper's shop admin, from five library
 * components. Each control is bound to a cell with `bind`, and the
 * screen adds only what is its own: Save is enabled once something
 * has changed.
 */
export function ProductEditor(): UiChild {
  const name = internalState(EDITED.name);
  const category = internalState<string>(EDITED.category);
  const stock = internalState(EDITED.stock);
  const listed = internalState(true);
  const featured = internalState(false);
  const saved = internalState({ name: EDITED.name, category: EDITED.category as string, stock: EDITED.stock });
  const unchanged = computed(
    () =>
      name.value === saved.value.name && category.value === saved.value.category && stock.value === saved.value.stock
  );

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <TextInput label="Name" {...bind(name)} />
      <row gap={12} flexWrap="wrap">
        <column flexGrow={1} flexBasis={160}>
          <Select label="Category" options={CATEGORIES} {...bind(category)} />
        </column>
        <column flexGrow={1} flexBasis={120}>
          <NumberInput label="In stock" min={0} {...bind(stock)} />
        </column>
      </row>
      <Switch label="Show in the shop" {...bind(listed, 'checked')} />
      <Checkbox label="Feature on the home page" {...bind(featured, 'checked')} />
      <row gap={8}>
        <Button
          label="Save"
          variant="filled"
          tone="accent"
          disabled={unchanged}
          onClick={() => (saved.value = { name: name.value, category: category.value, stock: stock.value })}
        />
        <Button
          label="Discard"
          variant="plain"
          disabled={unchanged}
          onClick={() => {
            name.value = saved.value.name;
            category.value = saved.value.category;
            stock.value = saved.value.stock;
          }}
        />
      </row>
    </column>
  );
}
// #endregion editor
