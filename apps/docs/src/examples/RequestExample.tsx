import type { UiChild } from 'gesso-core';
import { Button, NumberInput, SkeletonText } from 'gesso-components';
import {
  computed,
  defineChannel,
  internalState,
  resource,
  Show,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import type { Product } from './sample';

// #region contract
export const Shop = defineChannel('docs-shop', {
  view: { lastSaved: '' },
  commands: {} as {
    /** Reads one product, or `null` when the shop sells no such thing. */
    product(id: string): Promise<Product | null>;
    /** Sets a product's price. Fails when the shop refuses it. */
    setPrice(id: string, cents: number): Promise<void>;
  }
});
// #endregion contract

/** One product's price, loaded and saved across the barrier. */
export function PriceScreen(inputs: Inputs<{ id: string }>, ctx: ComponentContext): UiChild {
  // #region load
  const shop = ctx.channel(Shop);
  const product = resource(inputs.id, id => shop.request.product(id));
  // #endregion load

  return (
    <column gap={12} padding={16}>
      <Show when={computed(() => product.status.value === 'loading')}>
        {() => <SkeletonText lines={2} label="Loading the product" />}
      </Show>
      <Show when={product.value}>{() => <PriceForm product={product.value.value!} />}</Show>
    </column>
  );
}

// #region save
function PriceForm(inputs: Inputs<{ product: Product }>, ctx: ComponentContext): UiChild {
  const shop = ctx.channel(Shop);
  const { id, name, priceCents } = inputs.product.value;
  const price = internalState(priceCents / 100);
  const saving = internalState(false);
  const problem = internalState('');

  const save = async (): Promise<void> => {
    saving.value = true;
    problem.value = '';
    try {
      await shop.request.setPrice(id, Math.round(price.value * 100));
    } catch (error) {
      problem.value = (error as Error).message;
    } finally {
      saving.value = false;
    }
  };

  return (
    <column gap={10} x="start">
      <NumberInput label={name} value={price} onChange={next => (price.value = next)} error={problem} />
      <Button label="Save price" disabled={saving} onClick={() => void save()} />
      <text text={shop.view.lastSaved} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion save
