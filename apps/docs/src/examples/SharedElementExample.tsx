import { fade, percent, sharedElement, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState, Presence, type Inputs } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

export const MUG: Product = juniper.products.find(product => product.name === 'Speckled mug')!;

/** The name both photos answer to. It names the product, so it carries the product's id. */
export const PHOTO = `product-photo-${MUG.id}`;

export const THUMB_SIZE = 64;
export const HERO_HEIGHT = 132;

// #region list
/**
 * The shop's list of mugs. The photo claims a name; nothing else on
 * this screen knows that a transition exists.
 */
function MugList(inputs: Inputs<{ onOpen: () => void }>): UiChild {
  return (
    <column gap={12} padding={16} width={percent(100)}>
      <text text="Mugs" textStyle="title" />
      <row gap={12} y="center" padding={10} borderRadius="medium" backgroundColor="surface">
        <box
          width={THUMB_SIZE}
          height={THUMB_SIZE}
          borderRadius="small"
          backgroundColor="primary"
          role="image"
          label={`${MUG.name} photo`}
          flexShrink={0}
          modifiers={[sharedElement({ name: PHOTO })]}
        />
        <column gap={2} flexGrow={1} flexShrink={1}>
          <text text={MUG.name} textStyle="label" />
          <text text={formatMoney(MUG.priceCents)} textStyle="bodySmall" color="textMuted" />
        </column>
        <Button label="View" variant="outlined" size="small" onClick={() => inputs.onOpen.value()} />
      </row>
    </column>
  );
}
// #endregion list

// #region detail
/** The product page. The same name on a bigger box is the whole declaration. */
function MugPage(inputs: Inputs<{ onBack: () => void }>): UiChild {
  return (
    <column gap={10} padding={16} width={percent(100)}>
      <box
        width={percent(100)}
        height={HERO_HEIGHT}
        borderRadius="medium"
        backgroundColor="primary"
        role="image"
        label={`${MUG.name} photo`}
        modifiers={[sharedElement({ name: PHOTO })]}
      />
      <row y="center" gap={8}>
        <text text={MUG.name} textStyle="title" flexGrow={1} />
        <text text={formatMoney(MUG.priceCents)} textStyle="bodyLarge" />
      </row>
      <text text={`Wheel-thrown in our ${MUG.glaze.toLowerCase()} glaze.`} color="textMuted" />
      <row>
        <Button label="Back to mugs" variant="plain" size="small" onClick={() => inputs.onBack.value()} />
      </row>
    </column>
  );
}
// #endregion detail

// #region swap
/**
 * The screen change. `exit` and no `enter`: the photo is inside the
 * arriving screen, so fading that screen in would fade the photo with
 * it. The departing screen may fade, because nothing morphs out of it.
 */
export function MugScreens(): UiChild {
  const screen = internalState<'list' | 'product'>('list');
  const shown = computed(() =>
    screen.value === 'list'
      ? [<MugList key="list" onOpen={() => (screen.value = 'product')} />]
      : [<MugPage key="product" onBack={() => (screen.value = 'list')} />]
  );
  return (
    <box width={percent(100)} height={percent(100)} backgroundColor="background">
      <Presence exit={fade} timing={{ duration: 'normal' }}>
        {shown}
      </Presence>
    </box>
  );
}
// #endregion swap
