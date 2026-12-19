import { percent, type UiChild } from 'gesso-core';
import { Button, FindBar } from 'gesso-components';
import { FindService, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, findTeamMember, juniper } from './sample';

/** A support thread about a chipped bowl: "bowl" is in its subject and its first message. */
export const THREAD = juniper.conversations.find(conversation => conversation.id === 'cnv-01')!;

const authorOf = (id: string): string => findCustomer(id)?.name ?? findTeamMember(id)?.name ?? '';

// #region findbar
/**
 * A support thread with a find bar over it. The bar floats at the
 * screen's top right while a session runs, so opening it moves nothing;
 * the button opens a session through `FindService`, as Ctrl/Cmd+F does.
 */
export function SearchableThread(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const find = ctx.inject(FindService);

  return (
    <box width={percent(100)} height={percent(100)} position="relative" backgroundColor="background">
      <column gap={10} padding={20}>
        <row gap={8} y="center">
          <text text={THREAD.subject} textStyle="title" flexGrow={1} />
          <Button label="Find" variant="outlined" size="small" onClick={() => find.openFind()} />
        </row>
        {THREAD.messages.map(message => (
          <column key={message.at} gap={2}>
            <text text={authorOf(message.authorId)} textStyle="label" color="textMuted" />
            <text text={message.body} textWrap="word" />
          </column>
        ))}
      </column>
      <FindBar />
    </box>
  );
}
// #endregion findbar
