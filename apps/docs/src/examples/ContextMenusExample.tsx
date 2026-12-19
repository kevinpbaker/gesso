import { contextMenu, focusRing, percent, type UiChild } from 'gesso-core';
import { ContextMenus, Link, Menu, TextInput, type MenuItem } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper, type ConversationStatus } from './sample';

/** A support conversation about a chipped bowl. */
export const CONVERSATION = juniper.conversations.find(conversation => conversation.id === 'cnv-01')!;

/** The customer's first message, which a reader can select and copy. */
export const MESSAGE = CONVERSATION.messages[0].body;

// #region context-menus
/** What the conversation row offers. Declared once: a fresh array would rebuild every row. */
const ROW_ITEMS: readonly MenuItem[] = [
  { value: 'Resolved', label: 'Mark as resolved' },
  { value: 'Waiting', label: 'Mark as waiting' },
  { value: 'Open', label: 'Reopen' }
];

const RING = focusRing();

/**
 * One support conversation. `ContextMenus` round the screen gives the
 * reply field its editing menu, selected words their Copy and the link
 * its link menu. The conversation row offers a menu of its own through
 * the `contextMenu` modifier, which opens a `Menu` at the point asked.
 */
export function SupportThread(): UiChild {
  const open = internalState(false);
  const at = internalState({ x: 0, y: 0 });
  const status = internalState<ConversationStatus>(CONVERSATION.status);

  return (
    <ContextMenus>
      <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
        <row
          focusable
          label={CONVERSATION.subject}
          gap={8}
          padding={10}
          borderRadius={8}
          borderWidth={1}
          borderColor="border"
          backgroundColor="surface"
          modifiers={[
            RING,
            contextMenu({
              onOpen: point => {
                at.value = point;
                open.value = true;
              }
            })
          ]}>
          <text text={CONVERSATION.subject} flexGrow={1} maxLines={1} />
          <text text={status} textStyle="label" color="textMuted" />
        </row>
        <text text={MESSAGE} />
        <Link label={`Order ${CONVERSATION.orderId}`} href={`https://juniper.example.com/admin/orders/4987`} />
        <TextInput label="Reply" defaultValue="A new bowl goes out on Thursday." />
        <Menu
          open={open}
          at={at}
          label={CONVERSATION.subject}
          items={computed(() => ROW_ITEMS.map(item => ({ ...item, disabled: item.value === status.value })))}
          onSelect={value => (status.value = value as ConversationStatus)}
          onOpenChange={next => (open.value = next)}
        />
      </column>
    </ContextMenus>
  );
}
// #endregion context-menus
