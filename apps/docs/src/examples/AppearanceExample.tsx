import { percent, type UiChild } from 'gesso-core';
import { Badge, Divider } from 'gesso-components';
import { computed, Each, ShellService, type ComponentContext, type Inputs } from 'gesso-framework';

import { brandDarkTheme, brandLightTheme } from './brandTheme';
import { findCustomer, findProduct, formatDate, formatMoney, juniper } from './sample';

/** The newest order in the shop, as the admin's order page shows it. */
export const ORDER = juniper.orders[juniper.orders.length - 1];

// #region theme
/**
 * The root of an application that follows light and dark.
 *
 * `colorScheme` is a cell the shell keeps current, so the theme is a
 * `computed` over it. Bound to `theme`, it repaints every node below
 * when the appearance changes, and rebuilds none of them.
 */
export function ThemedRoot(inputs: Inputs<{ content: UiChild }>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const theme = computed(() => (shell.colorScheme.value === 'dark' ? brandDarkTheme : brandLightTheme));

  return (
    <box
      theme={theme}
      textStyle={computed(() => theme.value.typography.body)}
      backgroundColor="background"
      width={percent(100)}
      height={percent(100)}>
      {inputs.content}
    </box>
  );
}
// #endregion theme

/** One order, in theme tokens only, so it reads in either appearance. */
function OrderCard(): UiChild {
  const customer = findCustomer(ORDER.customerId);
  return (
    <column
      gap={10}
      padding={16}
      width={percent(100)}
      maxWidth={420}
      borderRadius={10}
      borderWidth={1}
      borderColor="borderSubtle"
      backgroundColor="surface">
      <row gap={8} y="center">
        <text text={`Order ${ORDER.id}`} textStyle="title" flexGrow={1} />
        <Badge label={ORDER.status} tone="accent" />
      </row>
      <text
        text={`${customer?.name}, ${customer?.city} · ${formatDate(ORDER.placedAt)}`}
        textStyle="bodySmall"
        color="textMuted"
      />
      <Divider />
      <Each of={ORDER.lines} by="productId">
        {line => (
          <row gap={8}>
            <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="body" flexGrow={1} />
            <text text={formatMoney(line.quantity * line.unitPriceCents)} textStyle="body" />
          </row>
        )}
      </Each>
      <Divider />
      <row gap={8}>
        <text text="Total" textStyle="body" fontWeight={600} flexGrow={1} />
        <text text={formatMoney(ORDER.totalCents)} textStyle="body" fontWeight={600} />
      </row>
    </column>
  );
}

export function Appearance(): UiChild {
  return (
    <ThemedRoot
      content={
        <column width={percent(100)} height={percent(100)} padding={16} x="center" y="center">
          <OrderCard />
        </column>
      }
    />
  );
}
