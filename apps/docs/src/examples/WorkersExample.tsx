import { percent, type UiChild } from 'gesso-core';
import { Button, TextArea } from 'gesso-components';
import { bind, computed, internalState, ShellService, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** The open conversation the reply is for. */
export const CONVERSATION = juniper.conversations.find(conversation => conversation.status === 'Open')!;
const CUSTOMER = findCustomer(CONVERSATION.customerId);

/** The draft the composer opens with. */
export const DRAFT = `Hi ${CUSTOMER?.name.split(' ')[0]}, thanks for writing.`;

// #region shell
/**
 * A support reply, drafted in the render worker.
 *
 * The keys reach the field through a hidden textarea the shell keeps on
 * the main thread. The copy is a request the shell carries out, because
 * a worker has no clipboard.
 */
export function ReplyComposer(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const reply = internalState(DRAFT);
  const copied = internalState(false);
  const copy = async (): Promise<void> => {
    copied.value = await shell.copyText(reply.value);
  };

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)}>
      <text text={CONVERSATION.subject} textStyle="title" maxLines={2} textOverflow="ellipsis" />
      <TextArea label={`Reply to ${CUSTOMER?.name}`} {...bind(reply)} flexGrow={1} />
      <row gap={8}>
        <Button
          label={computed(() => (copied.value ? 'Copied' : 'Copy reply'))}
          variant="tonal"
          onClick={() => void copy()}
        />
      </row>
    </column>
  );
}
// #endregion shell
