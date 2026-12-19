import { percent, type UiChild, type UiNode } from 'gesso-core';
import { Button, Checkbox, Popover, TextInput } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** Fewer than this on the shelf is low stock. */
export const LOW = 10;

// #region popover
/**
 * A product list with two popovers. Filters is controlled: the
 * application owns `open` and closes it from Apply. Its trigger takes
 * `expanded` and `controls`, so a screen reader hears what it opens.
 * About stock owns its state.
 * Neither trigger has an `onClick`: a popover hears its anchor's presses.
 */
export function ProductFilters(): UiChild {
  const anchor = internalState<UiNode | null>(null);
  const panel = internalState<UiNode | null>(null);
  const field = internalState<UiNode | null>(null);
  const about = internalState<UiNode | null>(null);
  const open = internalState(false);
  const words = internalState('');
  const lowOnly = internalState(false);
  const applied = internalState({ words: '', lowOnly: false });

  const shown = computed(() =>
    juniper.products.filter(
      product =>
        product.name.toLowerCase().includes(applied.value.words.trim().toLowerCase()) &&
        (!applied.value.lowOnly || product.stock < LOW)
    )
  );

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center">
        <text text={computed(() => `${shown.value.length} products`)} textStyle="title" flexGrow={1} />
        <Button ref={node => (about.value = node)} label="About stock" variant="plain" size="small" />
        <Button
          ref={node => (anchor.value = node)}
          label="Filters"
          variant="outlined"
          size="small"
          expanded={open}
          controls={panel}
        />
      </row>
      <scrollview flexGrow={1} minHeight={0} width={percent(100)}>
        <column gap={6} width={percent(100)}>
          <Each of={shown} by="id">
            {product => (
              <row gap={8} width={percent(100)}>
                <text text={product.name} textStyle="body" flexGrow={1} />
                <text text={`${product.stock} in stock`} textStyle="bodySmall" color="textMuted" />
              </row>
            )}
          </Each>
        </column>
      </scrollview>

      <Popover
        open={open}
        onOpenChange={next => (open.value = next)}
        anchor={anchor}
        panelRef={node => (panel.value = node)}
        initialFocus={field}
        side="bottom"
        align="end"
        label="Filter products"
        width={240}
        content={
          <column gap={10} width={percent(100)}>
            <TextInput
              ref={node => (field.value = node)}
              label="Name contains"
              value={words}
              onChange={next => (words.value = next)}
            />
            <Checkbox label="Low stock only" checked={lowOnly} onChange={next => (lowOnly.value = next)} />
            <Button
              label="Apply"
              variant="filled"
              tone="accent"
              onClick={() => {
                applied.value = { words: words.value, lowOnly: lowOnly.value };
                open.value = false;
              }}
            />
          </column>
        }
      />

      <Popover
        anchor={about}
        side="bottom"
        align="center"
        label="About stock"
        width={220}
        content={
          <text
            text={`Stock is what is on the shelf now. Fewer than ${LOW} is low stock.`}
            textStyle="bodySmall"
            textWrap="word"
          />
        }
      />
    </column>
  );
}
// #endregion popover
