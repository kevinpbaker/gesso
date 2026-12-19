import { percent, type UiChild } from 'gesso-core';
import { internalState } from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** The order the shipping desk is labelling. */
export const ORDER = juniper.orders.find(order => order.status === 'Packed') ?? juniper.orders[0];

/** Who it goes to. */
export const CUSTOMER = findCustomer(ORDER.customerId)!;

/**
 * The recipient line of a shipping label, typed into a bare
 * `<editabletext>`, with the label drawn from it as it changes.
 */
export function ShippingLabel(): UiChild {
  const recipient = internalState(CUSTOMER.name);

  // #region field
  /** One node that keeps its own caret, selection and undo history. */
  const field = (
    <editabletext
      label="Recipient"
      value={recipient}
      placeholder="Name on the parcel"
      width={percent(100)}
      padding={8}
      textStyle="body"
      borderWidth={1}
      borderRadius={6}
      borderColor="controlBorder"
      backgroundColor="controlBackground"
      onBeforeInput={event => {
        // Typed, pasted or set by a screen reader, an insertion carries `data`.
        if (event.data !== null && /\d/.test(event.data)) {
          event.preventDefault();
        }
      }}
      onInput={event => (recipient.value = event.value)}
    />
  );
  // #endregion field

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      {field}
      <column gap={2} padding={12} borderRadius={8} borderWidth={1} borderColor="border" backgroundColor="surface">
        <text text={ORDER.id} textStyle="label" color="textMuted" />
        <text text={recipient} textStyle="bodyLarge" maxLines={1} />
        <text text={`${CUSTOMER.city}, ${CUSTOMER.country}`} textStyle="bodySmall" color="textMuted" />
      </column>
    </column>
  );
}
