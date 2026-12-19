import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, input, internalState, type Inputs } from 'gesso-framework';

/**
 * The first component on the docs site: one input, one cell of its own
 * state, one value computed from it, and one click.
 *
 * It sets no colour and no size. `textStyle` names a role in the
 * theme's type scale and `Button` reads the theme's control tokens, so
 * the example follows the site's light and dark toggle without knowing
 * that either exists.
 */
export function BasketCount(inputs: Inputs<{ product?: string }>): UiChild {
  const product = input(inputs.product, 'Mug'); // an input is a cell; this one has a default
  const count = internalState(0);
  const caption = computed(() => `${count.value} in your basket`);

  return (
    <row gap={16} x="center" y="center" width={percent(100)} height={percent(100)}>
      <column gap={2}>
        <text text={product} textStyle="title" />
        <text text={caption} textStyle="bodySmall" color="textMuted" />
      </column>
      <Button label="Add one" onClick={() => count.value++} />
    </row>
  );
}
