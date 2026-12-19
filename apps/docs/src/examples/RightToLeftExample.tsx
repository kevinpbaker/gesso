import { percent, type UiChild } from 'gesso-core';
import { SegmentedControl } from 'gesso-components';
import { computed, Each, internalState, type Inputs } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper } from './sample';

/** The order the card shows: the shop's most recent. */
export const ORDER = juniper.orders[juniper.orders.length - 1];

/** The card's words in each language. Product names stay as the shop writes them. */
export const WORDS = {
  en: { order: `Order ${ORDER.id}`, status: 'Paid', total: 'Total' },
  ar: { order: `الطلب ${ORDER.id}`, status: 'مدفوع', total: 'المجموع' }
} as const;

type Language = keyof typeof WORDS;

// #region card
/**
 * An order card written once. Its padding is `paddingStart` and
 * `paddingEnd`, and its rows put things at the start and the end, so
 * `textDirection="rtl"` mirrors all of it: the swatch moves to the
 * right, the status to the left, and the prices line up on the left.
 */
function OrderCard(inputs: Inputs<{ language: Language }>): UiChild {
  const words = computed(() => WORDS[inputs.language.value]);
  return (
    <column
      role="group"
      label="Order"
      textDirection={computed(() => (inputs.language.value === 'ar' ? 'rtl' : 'ltr'))}
      width={percent(100)}
      gap={10}
      paddingStart={16}
      paddingEnd={12}
      paddingY={12}
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <row gap={10} y="center">
        <box label="Swatch" width={32} height={32} borderRadius={16} backgroundColor="primary" />
        <column flex={1} minWidth={0}>
          <text text={computed(() => words.value.order)} textStyle="label" />
          <text text={findCustomer(ORDER.customerId)?.name ?? ''} textStyle="bodySmall" color="textMuted" />
        </column>
        <text label="Status" text={computed(() => words.value.status)} textStyle="label" color="textMuted" />
      </row>
      <Each of={ORDER.lines} by={line => line.productId}>
        {line => (
          <row gap={8} x="space-between">
            <text text={`${line.quantity} × ${findProduct(line.productId)?.name}`} textStyle="bodySmall" />
            <text text={formatMoney(line.unitPriceCents * line.quantity)} textStyle="bodySmall" />
          </row>
        )}
      </Each>
      <row x="space-between">
        <text text={computed(() => words.value.total)} textStyle="label" />
        <text text={formatMoney(ORDER.totalCents)} textStyle="label" />
      </row>
    </column>
  );
}
// #endregion card

/** The card, with the language the shop's admin reads in. */
export function MirroredOrder(): UiChild {
  const language = internalState<Language>('en');
  return (
    <column gap={14} padding={16} width={percent(100)} height={percent(100)} y="center">
      <OrderCard language={language} />
      <SegmentedControl
        label="Language"
        size="small"
        options={[
          { value: 'en', label: 'English' },
          { value: 'ar', label: 'العربية' }
        ]}
        value={language}
        onChange={next => (language.value = next as Language)}
      />
    </column>
  );
}
