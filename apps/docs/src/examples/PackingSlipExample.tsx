import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import type { ExportPagesOptions } from 'gesso-framework/export';
import { computed, Each, internalState, NativeService, type ComponentContext, type Inputs } from 'gesso-framework';

import { brandLightTheme } from './brandTheme';
import { findCustomer, findProduct, formatMoney, juniper, type Order } from './sample';

/** The latest order with a few different things in it, so the slip has rows. */
export const SLIP_ORDER: Order = juniper.orders.filter(order => order.lines.length >= 3).at(-1)!;

// #region slip
/** What goes in the box with an order, on the screen and on paper. */
function PackingSlip(inputs: Inputs<{ order: Order }>): UiChild {
  const { order } = inputs;

  return (
    <column gap={12}>
      <row y="center" x="space-between">
        <text text={computed(() => `Order ${order.value.id}`)} textStyle="title" />
        <text text={computed(() => findCustomer(order.value.customerId)?.name ?? '')} color="textMuted" />
      </row>
      <Each of={computed(() => order.value.lines)} by="productId">
        {line => (
          <row gap={12} paddingX={12} paddingY={8} borderRadius={6} backgroundColor="surface">
            <text text={`${line.quantity} ×`} color="textMuted" />
            <text text={findProduct(line.productId)?.name} flexGrow={1} />
            <text text={formatMoney(line.quantity * line.unitPriceCents)} />
          </row>
        )}
      </Each>
      <row x="space-between" paddingX={12}>
        <text text="Total" fontWeight={600} />
        <text text={computed(() => formatMoney(order.value.totalCents))} fontWeight={600} />
      </row>
    </column>
  );
}
// #endregion slip

// #region out
const paper = {
  page: 'A5',
  title: `Packing slip ${SLIP_ORDER.id}`,
  theme: brandLightTheme,
  footer: ({ number, count }) => (
    <text text={`Juniper Ceramics, page ${number} of ${count}`} textStyle="bodySmall" color="textMuted" />
  )
} satisfies ExportPagesOptions;

/** An order's packing slip, with a button for each way out of the window. */
export function PackOrder(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const native = ctx.inject(NativeService);
  const problem = internalState('');
  const slip = <PackingSlip order={SLIP_ORDER} />;

  const save = async () => {
    const { exportPdf } = await import('gesso-framework/export');
    const { pdf } = await exportPdf(slip, paper);
    const saved = await native.saveFile({ name: 'packing-slip.pdf', contents: pdf });
    problem.value = saved.outcome === 'failed' ? 'Could not save the file' : '';
  };

  const print = async () => {
    const { exportPages } = await import('gesso-framework/export');
    const printed = await native.print(await exportPages(slip, paper));
    problem.value = printed.outcome === 'ok' ? '' : 'Cannot print from here. Save the PDF instead.';
  };

  return (
    <column gap={20} padding={20} width={percent(100)} height={percent(100)}>
      <PackingSlip order={SLIP_ORDER} />
      <row gap={12} y="center">
        <Button label="Print" variant="filled" tone="accent" onClick={() => void print()} />
        <Button label="Save as PDF" variant="outlined" onClick={() => void save()} />
        <text text={problem} color="textMuted" />
      </row>
    </column>
  );
}
// #endregion out
