import { percent, type UiChild, type UiTheme } from 'gesso-core';
import { Divider } from 'gesso-components';
import {
  computed,
  Each,
  ShellService,
  type ComponentContext,
  type FontFamilyDeclaration,
  type Inputs
} from 'gesso-framework';

import interLatin from 'vitepress/dist/client/theme-default/fonts/inter-roman-latin.woff2?url';
import { brandDarkTheme, brandLightTheme } from './brandTheme';
import { findCustomer, findProduct, formatMoney, juniper, type Order, type OrderLine } from './sample';

// #region declare
/**
 * The family the shop's screens are set in. One variable face covers
 * every weight; until it arrives, text draws in the fallback.
 */
export const SHOP_FONTS: readonly FontFamilyDeclaration[] = [
  {
    family: 'Inter',
    faces: [{ source: interLatin, weight: '100 900' }],
    fallback: ['system-ui', 'sans-serif']
  }
];
// #endregion declare

// #region scale
/** The same theme with every role of its type scale set in `family`. */
export function setIn(theme: UiTheme, family: string): UiTheme {
  const scale = theme.typography;
  return {
    ...theme,
    typography: {
      body: { ...scale.body, fontFamily: family },
      bodyLarge: { ...scale.bodyLarge, fontFamily: family },
      bodySmall: { ...scale.bodySmall, fontFamily: family },
      headline: { ...scale.headline, fontFamily: family },
      title: { ...scale.title, fontFamily: family },
      label: { ...scale.label, fontFamily: family }
    }
  };
}

export const INTER_LIGHT = setIn(brandLightTheme, 'Inter');
export const INTER_DARK = setIn(brandDarkTheme, 'Inter');
// #endregion scale

/** An order with several lines, so the prices have a column to line up in. */
export const ORDER: Order = juniper.orders.find(order => order.lines.length >= 3)!;

function lineLabel(line: OrderLine): string {
  return `${line.quantity} × ${findProduct(line.productId)?.name ?? 'Item'}`;
}

// #region summary
/**
 * An order summary under a theme whose scale names the declared family,
 * so every role on the card is set in it. Each price asks for tabular
 * figures, so the digits line up in a column.
 */
export function OrderSummary(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const scheme = ctx.inject(ShellService).colorScheme;
  const theme = computed(read => (read(scheme) === 'dark' ? INTER_DARK : INTER_LIGHT));

  return (
    <column theme={theme} textStyle="body" padding={16} width={percent(100)} height={percent(100)}>
      <column
        gap={10}
        padding={16}
        borderRadius="medium"
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface">
        <row y="center">
          <text text={`Order ${ORDER.id}`} textStyle="title" flexGrow={1} />
          <text text={ORDER.status} textStyle="label" color="textMuted" />
        </row>
        <text text={findCustomer(ORDER.customerId)?.name ?? ''} textStyle="bodySmall" color="textMuted" />
        <Divider />
        <column gap={6}>
          <Each of={ORDER.lines} by={line => line.productId}>
            {line => (
              <row gap={12}>
                <text text={lineLabel(line)} flexGrow={1} flexShrink={1} maxLines={1} textOverflow="ellipsis" />
                <text text={formatMoney(line.unitPriceCents * line.quantity)} fontVariantNumeric="tabular-nums" />
              </row>
            )}
          </Each>
          <Divider />
          <row gap={12}>
            <text text="Total" textStyle="label" flexGrow={1} />
            <text text={formatMoney(ORDER.totalCents)} textStyle="label" fontVariantNumeric="tabular-nums" />
          </row>
        </column>
      </column>
    </column>
  );
}
// #endregion summary
