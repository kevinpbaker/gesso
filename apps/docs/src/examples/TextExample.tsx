import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

/** The widths the reader can give the card. */
export const WIDTHS = { wide: 420, medium: 320, narrow: 240 } as const;

const PRODUCT = juniper.products.find(product => product.name === 'Serving bowl')!;

/** The listing's title, long enough to need two lines on a narrow card. */
export const TITLE = `${PRODUCT.name}, wheel-thrown stoneware in a ${PRODUCT.glaze.toLowerCase()} glaze`;

/** The listing's description, which wraps as far as it needs to. */
export const DESCRIPTION =
  'Thrown on the wheel in our studio and fired twice. The glaze pools darker where the wall turns, so no two bowls are quite the same. Safe in the dishwasher and the oven.';

// #region card
/**
 * A product listing whose width the reader chooses. The title clamps
 * to two lines, the description wraps, and the price sits on one
 * baseline with its stock note.
 */
function ListingCard(inputs: Inputs<{ width: number }>): UiChild {
  return (
    <column
      width={inputs.width}
      maxWidth={percent(100)}
      gap={10}
      padding={16}
      borderRadius={10}
      borderWidth={1}
      borderColor="borderSubtle"
      backgroundColor="surface">
      <text text={TITLE} textStyle="title" maxLines={2} textOverflow="ellipsis" />
      <text text={DESCRIPTION} textStyle="body" color="textMuted" />
      <row gap={8} y="baseline">
        <text text={formatMoney(PRODUCT.priceCents)} textStyle="headline" />
        <text text={`${PRODUCT.stock} in stock`} textStyle="bodySmall" color="textMuted" />
      </row>
    </column>
  );
}
// #endregion card

export function TextLayout(): UiChild {
  const size = internalState<keyof typeof WIDTHS>('wide');
  const width = computed(() => WIDTHS[size.value]);

  return (
    <column gap={14} x="center" width={percent(100)} height={percent(100)} padding={16}>
      <SegmentedControl
        label="Card width"
        options={[
          { value: 'wide', label: 'Wide' },
          { value: 'medium', label: 'Medium' },
          { value: 'narrow', label: 'Narrow' }
        ]}
        value={size}
        onChange={next => (size.value = next as keyof typeof WIDTHS)}
      />
      <ListingCard width={width} />
    </column>
  );
}
