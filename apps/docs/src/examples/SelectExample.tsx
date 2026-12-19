import { percent, type UiChild } from 'gesso-core';
import { Select, type SelectOption } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

// #region select
/** The options, declared once: a fresh array per frame rebuilds every row. */
const SHIPPING: readonly SelectOption[] = [
  { value: 'standard', label: 'Standard post', group: 'Post' },
  { value: 'tracked', label: 'Tracked post', group: 'Post' },
  { value: 'courier', label: 'Next-day courier', group: 'Courier' },
  { value: 'same-day', label: 'Same-day courier', group: 'Courier', disabled: true }
];

const DELIVERY: Readonly<Record<string, string>> = {
  standard: '5 to 7 days, $6.00',
  tracked: '3 to 5 days, $9.50',
  courier: 'Tomorrow, $18.00'
};

const PACKERS: readonly SelectOption[] = juniper.team.map(person => ({ value: person.id, label: person.name }));

/**
 * Fulfilling order #4999. Ship with is controlled, and the line under
 * it reads the delivery time and cost from the value. Packed by owns
 * its value, starts empty, and is invalid until someone is chosen.
 */
export function FulfilOrder(): UiChild {
  const shipping = internalState('tracked');
  const packer = internalState('');

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text="Order #4999" textStyle="title" color="text" />
      <Select label="Ship with" options={SHIPPING} value={shipping} onChange={next => (shipping.value = next)} />
      <text text={computed(() => DELIVERY[shipping.value])} textStyle="bodySmall" color="textMuted" />
      <Select
        label="Packed by"
        options={PACKERS}
        placeholder="Choose someone"
        required
        invalid={computed(() => packer.value === '')}
        onChange={next => (packer.value = next)}
      />
    </column>
  );
}
// #endregion select
