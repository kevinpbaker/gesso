import { insetPadding, percent, publishInset, UiInsetRegistry, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, Each, internalState, Show } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/** What the cart starts with, so the bar is there when the page opens. */
const STARTING_CART = ['Speckled mug', 'Fog bowl'].map(name => juniper.products.find(p => p.name === name)!);

// #region bar
// Held still at module scope: a modifier's arguments are compared by
// identity, so an inline list would detach and attach on every render.
const PUBLISHES_ITS_ROOM = [publishInset({ edge: 'bottom' })];
const KEEPS_CLEAR = [insetPadding({ bottom: 16 })];

/**
 * The shop's catalogue, with a cart bar floating over its bottom edge.
 * The bar publishes the room it takes, and the list keeps 16 px plus
 * that room clear at its end, so the last product is never under the
 * bar. Empty the cart, the bar leaves, and the list gives the room back.
 */
export function Catalogue(): UiChild {
  const insets = new UiInsetRegistry();
  const cart = internalState<readonly Product[]>(STARTING_CART);
  const total = computed(() => cart.value.reduce((sum, product) => sum + product.priceCents, 0));

  return (
    <box position="relative" width={percent(100)} height={percent(100)} insets={insets}>
      <scrollview
        role="list"
        label="Catalogue"
        width={percent(100)}
        height={percent(100)}
        padding={12}
        gap={4}
        modifiers={KEEPS_CLEAR}>
        <Each of={juniper.products} by={product => product.id}>
          {product => (
            <row role="listitem" label={product.name} height={36} flexShrink={0} paddingX={8} gap={8} y="center">
              <text text={product.name} textStyle="body" flex={1} />
              <text text={formatMoney(product.priceCents)} textStyle="bodySmall" color="textMuted" />
              <Button
                label="Add"
                variant="plain"
                size="small"
                onClick={() => (cart.value = [...cart.value, product])}
              />
            </row>
          )}
        </Each>
      </scrollview>
      <Show when={computed(() => cart.value.length > 0)}>
        {() => (
          <row
            role="region"
            label="Cart"
            position="absolute"
            left={0}
            right={0}
            bottom={0}
            height={56}
            paddingX={16}
            gap={12}
            y="center"
            backgroundColor="surface"
            modifiers={PUBLISHES_ITS_ROOM}>
            <text
              text={computed(() => `${cart.value.length} in the cart · ${formatMoney(total.value)}`)}
              textStyle="label"
              flex={1}
            />
            <Button label="Empty cart" variant="outlined" size="small" onClick={() => (cart.value = [])} />
          </row>
        )}
      </Show>
    </box>
  );
}
// #endregion bar
