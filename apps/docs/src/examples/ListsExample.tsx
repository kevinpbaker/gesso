import { percent, type UiChild } from 'gesso-core';
import { Badge, Button, Switch } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

import { juniper, type StockLevel } from './sample';

const MUGS: readonly StockLevel[] = juniper.stockLevels.filter(level => level.category === 'Mugs');

// #region list
/**
 * The mug shelf, with a switch that narrows it to what needs throwing
 * again.
 *
 * `Each` keys each row by its product, so a row that stays in the list
 * keeps its node while the rows around it come and go. `Show` adds the
 * reorder button while the switch is on, and takes it away again.
 */
export function MugShelf(): UiChild {
  const lowOnly = internalState(false);
  const shown = computed(() => (lowOnly.value ? MUGS.filter(mug => mug.state !== 'In stock') : MUGS));
  const reorder = computed(() => `Reorder ${shown.value.length} mugs`);

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={12} y="center" height={36}>
        <Switch label="Low stock only" checked={lowOnly} onChange={next => (lowOnly.value = next)} />
        <box flexGrow={1} />
        <Show when={lowOnly}>{() => <Button label={reorder} size="small" variant="tonal" tone="accent" />}</Show>
      </row>
      <column gap={6}>
        <Each of={shown} by="productId">
          {mug => (
            <row gap={10} y="center" height={24}>
              <text text={mug.name} textStyle="body" flexGrow={1} maxLines={1} />
              <text text={`${mug.onHand} on hand`} textStyle="bodySmall" color="textMuted" />
              {mug.state === 'Low' && <Badge label="Low" tone="accent" />}
            </row>
          )}
        </Each>
      </column>
    </column>
  );
}
// #endregion list
