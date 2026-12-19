import { percent, type UiChild } from 'gesso-core';
import { Button, Checkbox, Drawer } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, findTeamMember, juniper, type Conversation } from './sample';

const INBOX = juniper.conversations;

/** What the details panel says about one conversation. */
function facts(conversation: Conversation): string {
  const customer = findCustomer(conversation.customerId)?.name;
  const owner = findTeamMember(conversation.assigneeId)?.name;
  const order = conversation.orderId === undefined ? '' : ` Order ${conversation.orderId}.`;
  return `${customer}. ${conversation.status}, with ${owner}.${order}`;
}

// #region drawer
/**
 * Juniper's support inbox with two drawers. Filters is modal, the
 * default: it dims the page and keeps the keyboard. Details sets
 * `modal={false}`, so the inbox beside it stays usable and a press on
 * another conversation shows that one instead.
 */
export function SupportInbox(): UiChild {
  const filters = internalState(false);
  const details = internalState(false);
  const openOnly = internalState(false);
  const ordersOnly = internalState(false);
  const applied = internalState({ openOnly: false, ordersOnly: false });
  const chosen = internalState(INBOX[0]);

  const shown = computed(() =>
    INBOX.filter(
      conversation =>
        (!applied.value.openOnly || conversation.status === 'Open') &&
        (!applied.value.ordersOnly || conversation.tags.includes('Orders'))
    )
  );

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center">
        <text text={computed(() => `${shown.value.length} conversations`)} textStyle="title" flexGrow={1} />
        <Button label="Filters" variant="outlined" size="small" onClick={() => (filters.value = true)} />
      </row>
      <scrollview flexGrow={1} minHeight={0}>
        <column gap={2} x="start">
          <Each of={shown} by="id">
            {conversation => (
              <Button
                label={conversation.subject}
                variant="plain"
                size="small"
                onClick={() => {
                  chosen.value = conversation;
                  details.value = true;
                }}
              />
            )}
          </Each>
        </column>
      </scrollview>

      <Drawer
        open={filters}
        onOpenChange={next => (filters.value = next)}
        side="start"
        size={280}
        title="Filters"
        content={
          <column gap={12} x="start">
            <Checkbox label="Open only" checked={openOnly} onChange={next => (openOnly.value = next)} />
            <Checkbox label="Orders only" checked={ordersOnly} onChange={next => (ordersOnly.value = next)} />
            <Button
              label="Apply"
              variant="filled"
              tone="accent"
              onClick={() => {
                applied.value = { openOnly: openOnly.value, ordersOnly: ordersOnly.value };
                filters.value = false;
              }}
            />
          </column>
        }
      />

      <Drawer
        open={details}
        onOpenChange={next => (details.value = next)}
        side="end"
        size={260}
        modal={false}
        title={computed(() => chosen.value.subject)}
        content={<text text={computed(() => facts(chosen.value))} textStyle="body" textWrap="word" />}
      />
    </column>
  );
}
// #endregion drawer
