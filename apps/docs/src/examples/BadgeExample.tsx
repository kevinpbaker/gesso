import { percent, type UiChild } from 'gesso-core';
import { Badge, Button } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { juniper, type ConversationTag } from './sample';

/** The conversations still to answer, and the ones waiting on the customer. */
const UNRESOLVED = juniper.conversations.filter(conversation => conversation.status !== 'Resolved');
const TAGS: readonly ConversationTag[] = ['Orders', 'Classes', 'Wholesale'];

/** The conversation with a reply typed and not yet sent. */
export const DRAFTED = 'cnv-01';

// #region badge
/**
 * The support inbox. The open count is the one badge that changes, so
 * it is `live` and has a `name` that says what the figure means. The
 * tag counts only sit there, so they are plain. Each row's status is a
 * word badge, and the dot marks a reply that has not been sent.
 */
export function SupportInbox(): UiChild {
  const resolved = internalState<readonly string[]>([]);
  const rows = computed(() => UNRESOLVED.filter(conversation => !resolved.value.includes(conversation.id)));
  const open = computed(() => rows.value.filter(conversation => conversation.status === 'Open').length);
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center">
        <text text="Support inbox" textStyle="title" />
        <Badge count={open} tone="accent" live name={computed(() => `${open.value} open conversations`)} />
      </row>
      <row gap={12} flexWrap="wrap" rowGap={6}>
        <Each of={TAGS} by={tag => tag}>
          {tag => (
            <row gap={6} y="center">
              <text text={tag} textStyle="bodySmall" color="textMuted" />
              <Badge count={UNRESOLVED.filter(conversation => conversation.tags.includes(tag)).length} />
            </row>
          )}
        </Each>
      </row>
      <Each of={rows} by={conversation => conversation.id}>
        {conversation => (
          <row gap={8} y="center">
            {conversation.id === DRAFTED ? [<Badge dot tone="danger" name="Reply not sent" />] : []}
            <text
              text={conversation.subject}
              textStyle="body"
              flexGrow={1}
              flexShrink={1}
              maxLines={1}
              textOverflow="ellipsis"
            />
            <Badge label={conversation.status} tone={conversation.status === 'Open' ? 'accent' : 'neutral'} />
            <Button
              label="Resolve"
              variant="plain"
              size="small"
              onClick={() => (resolved.value = [...resolved.value, conversation.id])}
            />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion badge
