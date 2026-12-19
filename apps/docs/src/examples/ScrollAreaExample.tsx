import { percent, type UiChild } from 'gesso-core';
import { Divider, ScrollArea } from 'gesso-components';
import { Each } from 'gesso-framework';

import { findCustomer, findTeamMember, formatMoney, juniper } from './sample';

/** The 30 most recent orders, newest first: more than the area has room for. */
export const RECENT = juniper.orders.slice(-30).reverse();

/** A support thread, oldest message first, as a conversation reads. */
export const THREAD =
  juniper.conversations.find(conversation => conversation.id === 'cnv-01') ?? juniper.conversations[0];

function author(id: string): string {
  return findCustomer(id)?.name ?? findTeamMember(id)?.name ?? '';
}

// #region scrollarea
/**
 * The order list, taller than its box: the bottom edge fades while there
 * is more below, and past 240 pixels a button takes it back to the top.
 */
export function RecentOrders(): UiChild {
  return (
    <ScrollArea width={percent(100)} height={220} backToTopAfter={240}>
      <Each of={RECENT} by={order => order.id}>
        {order => (
          <row height={40} paddingX={16} gap={12} y="center">
            <text text={order.id} textStyle="bodySmall" color="textMuted" />
            <text
              text={findCustomer(order.customerId)?.name ?? ''}
              textStyle="body"
              flexGrow={1}
              flexShrink={1}
              maxLines={1}
              textOverflow="ellipsis"
            />
            <text text={formatMoney(order.totalCents)} textStyle="body" />
          </row>
        )}
      </Each>
    </ScrollArea>
  );
}
// #endregion scrollarea

// #region thread
/** A support thread, which reads from the bottom up, so it starts at the end. */
export function SupportThread(): UiChild {
  return (
    <ScrollArea width={percent(100)} height={130} startAt="end" paddingX={16} paddingY={8}>
      <Each of={THREAD.messages} by={message => String(message.at)}>
        {message => (
          <column gap={2} paddingY={6}>
            <text text={author(message.authorId)} textStyle="label" />
            <text text={message.body} textStyle="bodySmall" />
          </column>
        )}
      </Each>
    </ScrollArea>
  );
}
// #endregion thread

/** Both, one above the other, as the live example shows them. */
export function ScrollAreas(): UiChild {
  return (
    <column gap={12} width={percent(100)} height={percent(100)}>
      <RecentOrders />
      <Divider />
      <SupportThread />
    </column>
  );
}
