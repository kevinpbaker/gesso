import { percent, scrollPosition, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

import { juniper } from './sample';

/** Every product's stock, which is more rows than the list is tall. */
export const STOCK = juniper.stockLevels;
/** The height of one row, so the arithmetic in the spec is checkable. */
export const ROW_HEIGHT = 36;

// #region list
/**
 * The studio's stock list, and a button that takes it back to the top.
 *
 * `scrollY` is bound to a cell, so writing the cell scrolls the list.
 * `scrollPosition` is the other direction: a wheel, a scrollbar, a
 * finger and a focus reveal all move the list from inside the runtime,
 * and `onChange` reports the offset the list settled on. The button
 * shows only while the list is away from its top.
 */
export function StockList(): UiChild {
  const offset = internalState(0);
  return (
    <column gap={8} padding={16} width={percent(100)} height={percent(100)}>
      <row height={32} x="space-between" y="center">
        <text text="Stock" textStyle="title" />
        <Show when={computed(() => offset.value > 0)}>
          {() => <Button label="Back to top" variant="plain" size="small" onClick={() => (offset.value = 0)} />}
        </Show>
      </row>
      <scrollview
        flexGrow={1}
        width={percent(100)}
        padding={4}
        scrollY={offset}
        modifiers={[scrollPosition({ onChange: at => (offset.value = at.y) })]}
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface"
        role="list"
        label="Stock">
        <Each of={STOCK} by={level => level.productId}>
          {level => (
            <row role="listitem" height={ROW_HEIGHT} paddingX={10} gap={8} x="space-between" y="center">
              <text text={level.name} textStyle="body" maxLines={1} textOverflow="ellipsis" />
              <text text={`${level.onHand} on hand`} textStyle="bodySmall" color="textMuted" />
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}
// #endregion list
