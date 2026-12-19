import { percent, type UiChild } from 'gesso-core';
import { DatePicker } from 'gesso-components';
import { internalState } from 'gesso-framework';

// #region date-picker
/**
 * The studio's holiday closure. Each date bounds the other: the
 * closure cannot start after the shop reopens, and the shop cannot
 * reopen before it closes. The values are `YYYY-MM-DD` strings.
 */
export function HolidayClosure(): UiChild {
  const closes = internalState('2026-12-23');
  const reopens = internalState('2027-01-04');

  return (
    <column gap={14} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <DatePicker label="Closed from" value={closes} max={reopens} onChange={next => (closes.value = next)} />
      <DatePicker
        label="Reopens on"
        description="Orders placed while the shop is closed ship from this date."
        value={reopens}
        min={closes}
        onChange={next => (reopens.value = next)}
      />
    </column>
  );
}
// #endregion date-picker
