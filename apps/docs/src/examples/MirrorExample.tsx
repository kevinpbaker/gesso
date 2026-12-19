import { percent, type UiChild } from 'gesso-core';
import { Button, TextInput } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** A customer asking to change an order that has not shipped yet. */
const CONVERSATION = juniper.conversations.find(conversation => conversation.id === 'cnv-03')!;
const CUSTOMER = findCustomer(CONVERSATION.customerId)!;

// #region reply
/**
 * A reply in the support inbox: a field, a button and a status line,
 * with nothing about accessibility in it.
 *
 * The field and the button are ordinary components. Their records come
 * from their roles, and the mirror the shell keeps over the canvas
 * turns those records into elements. The spec beside this file reads
 * them, presses the button and types into the field from the
 * platform's side of that mirror.
 */
export function ReplyBox(): UiChild {
  const reply = internalState('Yes, we can add one before it ships.');
  const sent = internalState(false);

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} y="center">
      <text text={CONVERSATION.subject} textStyle="title" />
      <TextInput label={`Reply to ${CUSTOMER.name}`} value={reply} onChange={next => (reply.value = next)} />
      <row gap={12} y="center">
        <Button label="Send reply" variant="filled" tone="accent" onClick={() => (sent.value = true)} />
        <text
          text={computed(() => (sent.value ? `Sent to ${CUSTOMER.name}` : 'Draft'))}
          textStyle="bodySmall"
          color="textMuted"
        />
      </row>
    </column>
  );
}
// #endregion reply
