import { percent, type UiChild, type UiFlexWrap } from 'gesso-core';
import { SegmentedControl, Switch } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

import { formatMoney, juniper } from './sample';

const MUG = juniper.products.find(product => product.name === 'Speckled mug')!;

/** The widths the reader can give the cart line. */
export const WIDTHS = ['520', '360', '260'] as const;

// #region line
/**
 * One line of the shop's cart, with a different sizing rule on each of
 * its four items:
 *
 *  - The photo is `width={44}` with `flexShrink={0}`: 44 px at every width.
 *  - The name and the glaze are `flex={2}` and `flex={1}`: grow 2 and 1,
 *    basis 0, so they share what is left exactly two to one.
 *  - The price starts at `flexBasis={160}` and shrinks from there.
 */
function CartLine(inputs: Inputs<{ width: number; wrap: UiFlexWrap }>): UiChild {
  return (
    <row
      width={inputs.width}
      flexWrap={inputs.wrap}
      gap={10}
      rowGap={10}
      padding={10}
      y="center"
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <box label="Photo" width={44} height={44} flexShrink={0} borderRadius={6} backgroundColor="controlBackground" />
      <text text={MUG.name} flex={2} textStyle="body" />
      <text text={MUG.glaze} flex={1} textStyle="bodySmall" color="textMuted" />
      <text text={`${formatMoney(MUG.priceCents)} each`} flexBasis={160} textStyle="bodySmall" />
    </row>
  );
}
// #endregion line

/** The cart line, with a width to give it and wrapping to turn on. */
export function FlexCartLine(): UiChild {
  const width = internalState<string>(WIDTHS[0]);
  const wrap = internalState(false);
  return (
    <column gap={16} x="center" y="center" width={percent(100)} height={percent(100)} padding={16}>
      <CartLine width={computed(() => Number(width.value))} wrap={computed(() => (wrap.value ? 'wrap' : 'nowrap'))} />
      <row gap={16} y="center" flexWrap="wrap" x="center">
        <SegmentedControl
          label="Width"
          size="small"
          options={WIDTHS.map(value => ({ value, label: `${value} px` }))}
          value={width}
          onChange={next => (width.value = next)}
        />
        <Switch label="Wrap" checked={wrap} onChange={next => (wrap.value = next)} />
      </row>
    </column>
  );
}
