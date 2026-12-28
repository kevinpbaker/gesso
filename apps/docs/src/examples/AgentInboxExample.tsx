import { BehaviorSubject } from 'rxjs';

import { percent, type UiChild } from 'gesso-core';
import { AgentActivityToast, Button } from 'gesso-components';
import {
  AgentActivityService,
  channel,
  describeChannel,
  Each,
  internalState,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';
import { recordAgentActivity, type AgentCallContext, type AgentSurfaceLike } from 'gesso-framework/agent';

import { findCustomer, findTeamMember, juniper, type ConversationTag } from './sample';

// #region contract
/** One conversation, as the inbox lists it. */
export interface InboxRow {
  readonly id: string;
  readonly subject: string;
  readonly customer: string;
  readonly assignee: string;
  readonly tags: readonly ConversationTag[];
}

export interface SupportView {
  conversations: readonly InboxRow[];
}

export interface SupportCommands {
  /**
   * Gives a conversation to a team member, who owns the reply.
   * @param id The conversation's id, such as "cnv-07".
   * @param memberId The team member's id, such as "tm-02".
   */
  assign(id: string, memberId: string): void;
}

/** Juniper's support inbox: the conversations with customers, newest first. */
export const Support = channel<SupportView, SupportCommands>('support', { conversations: [] });
// #endregion contract

// What gesso-vite-plugin writes for an application from the contract above; this site is not built with it.
describeChannel(Support, {
  description: "Juniper's support inbox: the conversations with customers, newest first.",
  view: { type: 'object', properties: { conversations: { type: 'array' } }, required: ['conversations'] },
  commands: {
    assign: {
      description: 'Gives a conversation to a member of the team.',
      parameters: ['id', 'memberId'],
      input: {
        type: 'object',
        properties: { id: { type: 'string' }, memberId: { type: 'string' } },
        required: ['id', 'memberId'],
        additionalProperties: false
      }
    }
  }
});

/** The inbox's data, held where the application layer runs. */
export function supportSource() {
  const conversations = new BehaviorSubject<readonly InboxRow[]>(
    juniper.conversations.slice(0, 6).map(conversation => ({
      id: conversation.id,
      subject: conversation.subject,
      customer: findCustomer(conversation.customerId)?.name ?? '',
      assignee: findTeamMember(conversation.assigneeId)?.name ?? '',
      tags: conversation.tags
    }))
  );
  return {
    view: { conversations },
    commands: {
      assign: (id: string, memberId: string) => {
        const name = findTeamMember(memberId)?.name ?? '';
        conversations.next(conversations.value.map(row => (row.id === id ? { ...row, assignee: name } : row)));
      }
    }
  };
}

/** The studio lead who teaches the classes. */
export const STUDIO_LEAD = juniper.team.find(member => member.role === 'Studio lead')!;

// #region assistant
const ASSISTANT: AgentCallContext = { agent: 'Studio assistant' };

/**
 * The work an agent does here, as MCP tool calls: read the inbox, then
 * give each class question to the studio lead. A connected agent sends
 * exactly these calls; this page plays one so that it runs in the browser.
 */
export async function handClassQuestionsToTheLead(surface: AgentSurfaceLike): Promise<void> {
  const read = await surface.call('support_view', {}, ASSISTANT);
  const inbox = read.structuredContent as unknown as SupportView;
  for (const row of inbox.conversations.filter(entry => entry.tags.includes('Classes'))) {
    await surface.call('support_assign', { id: row.id, memberId: STUDIO_LEAD.id }, ASSISTANT);
  }
}
// #endregion assistant

/** Where the inbox's agent surface comes from: the worker builds it over the channel's source. */
export interface AgentAccess {
  readonly surface: AgentSurfaceLike;
}

/** The support inbox, with a button that asks the assistant to sort the class questions. */
export function SupportInbox(inputs: Inputs<{ agent: AgentAccess }>, ctx: ComponentContext): UiChild {
  const support = ctx.channel(Support);
  const surface = recordAgentActivity(inputs.agent.value.surface, ctx.inject(AgentActivityService));
  const working = internalState(false);

  return (
    <column gap={10} padding={14} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={8} y="center">
        <text text="Support inbox" textStyle="title" flexGrow={1} />
        <Button
          label="Give class questions to the studio lead"
          variant="tonal"
          disabled={working}
          onClick={() => {
            working.value = true;
            void handClassQuestionsToTheLead(surface).finally(() => (working.value = false));
          }}
        />
      </row>
      <Each of={support.view.conversations} by="id">
        {row => (
          <row gap={10} padding={10} borderRadius={8} backgroundColor="surface">
            <column gap={2} flexGrow={1} flexShrink={1} minWidth={0}>
              <text text={row.subject} textStyle="body" maxLines={1} textOverflow="ellipsis" />
              <text text={row.customer} textStyle="bodySmall" color="textMuted" />
            </column>
            <text text={row.assignee} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
      <AgentActivityToast />
    </column>
  );
}
