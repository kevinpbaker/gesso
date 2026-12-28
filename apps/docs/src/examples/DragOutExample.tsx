import { dragOut, percent, type DragOutOptions, type UiChild } from 'gesso-core';
import { internalState } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

const ORDER = juniper.orders[0]!;
export const ORDER_LINE = `Order ${ORDER.id} for ${findCustomer(ORDER.customerId)?.name}, ${formatMoney(ORDER.totalCents)}`;
export const ORDER_URL = `https://desk.example/orders/${ORDER.number}`;
const LOW = juniper.products.filter(product => product.stock < 10);

/** What is running low, as a spreadsheet opens it. */
export function lowStock(): Blob {
  const lines = LOW.map(product => `${product.name},${product.stock}`);
  return new Blob([['Product,In stock', ...lines, ''].join('\n')], { type: 'text/csv' });
}

/** The shelf label, drawn here in the render worker. Under a spec there is no `OffscreenCanvas`, and no label. */
async function shelfLabel(): Promise<Blob | null> {
  if (typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  const canvas = new OffscreenCanvas(480, 240);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fffaf2';
  g.fillRect(0, 0, 480, 240);
  g.fillStyle = '#3b2f2a';
  g.font = '600 40px sans-serif';
  g.fillText(LOW[0]!.name, 32, 100, 416);
  g.font = '32px sans-serif';
  g.fillText(formatMoney(LOW[0]!.priceCents), 32, 164);
  return canvas.convertToBlob({ type: 'image/png' });
}

// #region out
/** Three things from the shipping desk to drag out of the page: into a mail, a document, or a folder. */
export function DragOut(): UiChild {
  const said = internalState('Drag one into another window');
  const card = (label: string, about: string, data: DragOutOptions['data']) => (
    <column
      gap={4}
      padding={12}
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface"
      cursor="grab"
      label={label}
      role="group"
      modifiers={[
        dragOut({
          data,
          dragging: { opacity: 0.6 },
          onStart: () => (said.value = `Carrying ${label}`),
          onEnd: ({ effect }) => (said.value = effect === 'none' ? `${label} was not taken` : `${label} was let go`)
        })
      ]}>
      <text text={label} textStyle="label" />
      <text text={about} textStyle="bodySmall" color="textMuted" />
    </column>
  );

  return (
    <column gap={8} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      {card(`Order ${ORDER.id}`, 'A link, or a line of text', { text: ORDER_LINE, url: ORDER_URL })}
      {card('Low stock', 'A file for a spreadsheet', () => ({
        files: [{ name: 'Low stock.csv', bytes: lowStock() }]
      }))}
      {card('Shelf label', 'A picture', async () => {
        const bytes = await shelfLabel();
        return bytes && { files: [{ name: 'Shelf label.png', bytes }] };
      })}
      <text role="status" text={said} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion out
