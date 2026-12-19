import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { Each, internalState, ShellService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, findTeamMember, juniper } from './sample';

/** A support conversation about an order, with a reply from the team. */
export const THREAD =
  juniper.conversations.find(conversation => conversation.orderId !== undefined && conversation.messages.length >= 2) ??
  juniper.conversations[0];

/** The customer's message and the team's reply. */
export const MESSAGES = THREAD.messages.slice(0, 2);

/** Who wrote a message: the customer or someone on the team. */
export function authorOf(id: string): string {
  return findCustomer(id)?.name ?? findTeamMember(id)?.name ?? '';
}

// #region thread
/**
 * A support conversation. Every line of text can be selected and
 * copied, except the status and tags, which are chrome.
 */
function Thread(): UiChild {
  return (
    <column gap={8} padding={14} borderRadius={10} borderWidth={1} borderColor="border" backgroundColor="surface">
      <text text={THREAD.subject} textStyle="title" />
      <text text={[THREAD.status, ...THREAD.tags].join(' · ')} textStyle="label" color="textMuted" selectable={false} />
      <Each of={MESSAGES} by={message => message.at}>
        {message => (
          <column gap={2}>
            <text text={authorOf(message.authorId)} textStyle="label" />
            <text text={message.body} />
          </column>
        )}
      </Each>
    </column>
  );
}
// #endregion thread

// #region copy
/** Puts the order number on the clipboard, through the shell. */
function CopyOrder(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const copied = internalState(false);

  return (
    <row gap={10} y="center">
      <Button
        label={`Copy ${THREAD.orderId}`}
        variant="outlined"
        size="small"
        onClick={() => {
          void shell.copyText(THREAD.orderId ?? '');
          copied.value = true;
        }}
      />
      <Show when={copied}>
        {() => <text text="Copied" textStyle="bodySmall" color="textMuted" selectable={false} />}
      </Show>
    </row>
  );
}
// #endregion copy

export function SupportThread(): UiChild {
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Thread />
      <CopyOrder />
    </column>
  );
}
