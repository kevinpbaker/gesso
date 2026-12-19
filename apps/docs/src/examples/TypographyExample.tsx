import {
  percent,
  type UiChild,
  type UiFontWeight,
  type UiTextStyle,
  type UiTheme,
  type UiTypography
} from 'gesso-core';
import { Button, SegmentedControl } from 'gesso-components';
import { computed, internalState, ShellService, type ComponentContext, type Inputs } from 'gesso-framework';

import { brandDarkTheme, brandLightTheme } from './brandTheme';
import { formatMoney, juniper, type Product } from './sample';

// #region scale
/**
 * The shop's serif scale: the same six roles in another face and other
 * steps. Each role is built from the shipped one, so it keeps every
 * field it does not restate, the colour above all.
 */
export function serifScale(base: UiTypography): UiTypography {
  const step = (style: UiTextStyle, fontSize: number, lineHeight: number, fontWeight: UiFontWeight): UiTextStyle => ({
    ...style,
    fontFamily: 'Georgia, serif',
    fontSize,
    lineHeight,
    fontWeight
  });
  return {
    headline: step(base.headline, 28, 36, '700'),
    title: step(base.title, 21, 28, '600'),
    bodyLarge: step(base.bodyLarge, 17, 26, 'normal'),
    body: step(base.body, 15, 22, 'normal'),
    bodySmall: step(base.bodySmall, 13, 18, 'normal'),
    label: step(base.label, 12, 16, '600')
  };
}
// #endregion scale

export const MUG: Product = juniper.products.find(product => product.name === 'Speckled mug')!;

// #region roles
/** A product page that names roles and never a size, so the scale above it decides every line. */
function ProductPage(): UiChild {
  return (
    <column gap={6}>
      <text text={MUG.category.toUpperCase()} textStyle="label" color="primary" />
      <text text={MUG.name} textStyle="headline" />
      <text text={formatMoney(MUG.priceCents)} textStyle="bodyLarge" />
      <text
        text={`Wheel-thrown stoneware in our ${MUG.glaze.toLowerCase()} glaze. Holds 350 ml and is safe in the dishwasher.`}
        width={percent(100)}
      />
      <text text={`${MUG.stock} in stock, ready to ship in two days`} textStyle="bodySmall" color="textMuted" />
      <row paddingTop={6}>
        <Button label="Add to cart" variant="filled" tone="accent" />
      </row>
    </column>
  );
}
// #endregion roles

// #region provide
/**
 * A reading-font setting. The theme the page is under follows the
 * appearance; the setting swaps its type scale and nothing else.
 */
export function ReadingFont(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const scheme = ctx.inject(ShellService).colorScheme;
  const font = internalState('sans');
  const theme = computed((read): UiTheme => {
    const base = read(scheme) === 'dark' ? brandDarkTheme : brandLightTheme;
    return font.value === 'serif' ? { ...base, typography: serifScale(base.typography) } : base;
  });

  return (
    <column theme={theme} textStyle="body" width={percent(100)} height={percent(100)} gap={16} padding={20}>
      <SegmentedControl
        label="Reading font"
        options={[
          { value: 'sans', label: 'Sans' },
          { value: 'serif', label: 'Serif' }
        ]}
        value={font}
        onChange={value => (font.value = value)}
      />
      <ProductPage />
    </column>
  );
}
// #endregion provide
