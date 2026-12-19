import { percent, type UiChild } from 'gesso-core';
import { Button, SplitPane } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** The four most recent conversations in the support inbox. */
export const INBOX = juniper.conversations.slice(0, 4);
const OPEN = INBOX[0];
const LAST = OPEN.messages[OPEN.messages.length - 1];

// #region splitpane
/**
 * The support inbox beside the conversation it has open. The app owns
 * the split, so it can keep where the reader left the divider, and a
 * button puts the list away without losing anything in it.
 */
export function SupportInbox(): UiChild {
  const split = internalState(0.4);
  const listShown = internalState(true);
  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <row>
        <Button
          label={computed(() => (listShown.value ? 'Hide inbox' : 'Show inbox'))}
          variant="outlined"
          size="small"
          onClick={() => (listShown.value = !listShown.value)}
        />
      </row>
      <box flexGrow={1} borderRadius={8} borderWidth={1} borderColor="border" overflow="hidden">
        <SplitPane
          label="Resize the inbox"
          split={split}
          onSplitChange={next => (split.value = next)}
          min={0.25}
          max={0.75}
          show={computed(() => (listShown.value ? 'both' : 'second'))}
          first={
            <column gap={8} padding={12} backgroundColor="surface">
              <text text="Inbox" textStyle="label" color="textMuted" />
              <Each of={INBOX} by={conversation => conversation.id}>
                {conversation => (
                  <text text={conversation.subject} textStyle="bodySmall" maxLines={1} textOverflow="ellipsis" />
                )}
              </Each>
            </column>
          }
          second={
            <column gap={6} padding={12}>
              <text text={OPEN.subject} textStyle="label" />
              <text text={findCustomer(OPEN.customerId)?.name ?? ''} textStyle="bodySmall" color="textMuted" />
              <text text={LAST.body} textStyle="body" />
            </column>
          }
        />
      </box>
    </column>
  );
}
// #endregion splitpane
