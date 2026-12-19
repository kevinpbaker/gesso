import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import {
  createI18n,
  defineMessages,
  i18nFrom,
  provideI18n,
  type ComponentContext,
  type Inputs,
  type Translations
} from 'gesso-framework';

import { juniper } from './sample';

/** The order the summary shows: the shop's newest. */
export const ORDER = juniper.orders[juniper.orders.length - 1];
const ITEMS = ORDER.lines.reduce((sum, line) => sum + line.quantity, 0);
/** A calendar day, so it reads as the same day wherever the reader is. */
const PLACED = new Date(ORDER.placedAt).toISOString().slice(0, 10);

// #region catalogs
export const en = defineMessages({
  'order.title': 'Order {id}',
  'order.items': '{count, plural, one {# item} other {# items}}',
  'order.total': 'Total: {total, number, ::currency/USD}',
  'order.placed': 'Placed on {when, date, long}'
});

export const fr = {
  'order.title': 'Commande {id}',
  'order.items': '{count, plural, one {# article} other {# articles}}',
  'order.total': 'Total : {total, number, ::currency/USD}',
  'order.placed': 'Passée le {when, date, long}'
} satisfies Translations<typeof en>;

export const es = {
  'order.title': 'Pedido {id}',
  'order.items': '{count, plural, one {# artículo} other {# artículos}}',
  'order.total': 'Total: {total, number, ::currency/USD}',
  'order.placed': 'Realizado el {when, date, long}'
} satisfies Translations<typeof en>;
// #endregion catalogs

// #region summary
/** An order summary that knows nothing about which language is on screen. */
function OrderSummary(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const t = i18nFrom(ctx);
  return (
    <column gap={6} padding={16} borderRadius={10} borderWidth={1} borderColor="borderSubtle" backgroundColor="surface">
      <text text={t.message('order.title', { id: ORDER.id })} textStyle="title" />
      <text text={t.message('order.placed', { when: PLACED })} textStyle="bodySmall" color="textMuted" />
      <text text={t.message('order.items', { count: ITEMS })} textStyle="body" />
      <text text={t.message('order.total', { total: ORDER.totalCents / 100 })} textStyle="label" />
    </column>
  );
}

/** The root: one `I18n`, provided to everything below, and a picker that switches it. */
export function Translating(): UiChild {
  const i18n = createI18n({ source: en, locales: { fr, es }, locale: 'en' });
  return (
    <column provide={[provideI18n(i18n)]} gap={14} padding={16} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Language"
        options={[
          { value: 'en', label: 'English' },
          { value: 'fr', label: 'Français' },
          { value: 'es', label: 'Español' }
        ]}
        value={i18n.locale}
        onChange={locale => void i18n.setLocale(locale)}
      />
      <OrderSummary />
    </column>
  );
}
// #endregion summary
