import { percent, type UiChild } from 'gesso-core';
import { Divider, ScrollArea, StatusBar, type StatusBarItem } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** The products at or below the point where the studio makes more. */
export const LOW = juniper.products.filter(product =>
  juniper.stockLevels.some(level => level.productId === product.id && level.state === 'Low')
);

// #region status-bar
/**
 * The shop's product library, with its status bar. The low-stock count
 * filters the grid, Sync syncs stock with the shop, and the
 * zoom sets how large each tile is.
 */
export function ProductLibrary(): UiChild {
  const zoom = internalState(1);
  const lowOnly = internalState(false);
  const syncing = internalState(false);
  const shown = computed(() => (lowOnly.value ? LOW : juniper.products));
  const tile = computed(() => Math.round(88 * zoom.value));
  const sync = () => {
    syncing.value = true;
    setTimeout(() => (syncing.value = false), 900);
  };
  // Declared once: the text that changes is a cell, so the items do not.
  const items: readonly StatusBarItem[] = [
    { key: 'count', text: computed(() => `${shown.value.length} products`) },
    {
      key: 'low',
      text: computed(() => (lowOnly.value ? 'Show all' : `${LOW.length} low on stock`)),
      tone: computed(() => (lowOnly.value ? 'default' : 'danger')),
      onClick: () => (lowOnly.value = !lowOnly.value)
    },
    {
      key: 'stock',
      text: computed(() => (syncing.value ? 'Syncing stock…' : 'Stock up to date')),
      busy: syncing,
      live: true,
      side: 'end'
    },
    { key: 'sync', text: 'Sync', label: 'Sync stock', side: 'end', tooltip: 'Sync stock with the shop', onClick: sync }
  ];
  return (
    <column width={percent(100)} height={percent(100)}>
      <ScrollArea flexGrow={1} minHeight={0} padding={16}>
        <row flexWrap="wrap" gap={8} rowGap={8}>
          <Each of={shown} by={product => product.id}>
            {product => (
              <column
                width={tile}
                height={tile}
                padding={8}
                y="end"
                borderRadius={8}
                borderWidth={1}
                borderColor="border"
                backgroundColor="surface">
                <text text={product.name} textStyle="bodySmall" maxLines={2} />
              </column>
            )}
          </Each>
        </row>
      </ScrollArea>
      <Divider />
      <StatusBar items={items} zoom={zoom} onZoomChange={next => (zoom.value = next)} />
    </column>
  );
}
// #endregion status-bar
