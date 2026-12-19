import { percent, type UiChild } from 'gesso-core';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, juniper, type Conversation } from './sample';

/** The support inbox, newest first, as a phone shows it. */
export const INBOX: readonly Conversation[] = juniper.conversations.slice(0, 10);

// #region row
/**
 * One conversation. A tap opens it, a long press marks it, and a pan
 * is left to bubble up to the runtime's touch scroller, which scrolls
 * the list under a finger.
 */
function ConversationRow(conversation: Conversation, openId: { value: string }, marked: { value: readonly string[] }) {
  const isMarked = computed(() => marked.value.includes(conversation.id));
  return (
    <row
      gap={8}
      paddingX={12}
      paddingY={10}
      y="center"
      borderRadius={8}
      backgroundColor={computed(() =>
        isMarked.value
          ? 'selectionBackground'
          : openId.value === conversation.id
            ? 'controlBackgroundHovered'
            : 'surface'
      )}
      onClick={() => (openId.value = conversation.id)}
      onLongPress={() => {
        marked.value = isMarked.value
          ? marked.value.filter(id => id !== conversation.id)
          : [...marked.value, conversation.id];
      }}>
      <column gap={2} flexGrow={1}>
        <text text={conversation.subject} maxLines={1} />
        <text text={findCustomer(conversation.customerId)?.name ?? ''} textStyle="bodySmall" color="textMuted" />
      </column>
      <text text={conversation.status} textStyle="label" color="textMuted" />
    </row>
  );
}
// #endregion row

/** The support inbox on a phone: scroll it, tap to open, hold to mark. */
export function PhoneInbox(): UiChild {
  const openId = internalState('');
  const marked = internalState<readonly string[]>([]);

  return (
    <column gap={8} padding={12} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text
        text={computed(() => (marked.value.length > 0 ? `${marked.value.length} marked` : 'Inbox'))}
        textStyle="title"
      />
      <scrollview flexGrow={1} width={percent(100)} gap={4} role="list" label="Conversations">
        <Each of={INBOX} by={conversation => conversation.id}>
          {conversation => ConversationRow(conversation, openId, marked)}
        </Each>
      </scrollview>
    </column>
  );
}
