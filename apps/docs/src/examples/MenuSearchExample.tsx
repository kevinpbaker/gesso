import { percent, type UiChild, type UiNode } from 'gesso-core';
import { Button, Menu, type MenuItem } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** The support conversation being assigned. */
export const CONVERSATION = juniper.conversations[0];

// #region menu-search
/** The team, with each role as a keyword, so typing "shipping" finds who ships. */
const PEOPLE: readonly MenuItem[] = [
  ...juniper.team.map(person => ({
    value: person.id,
    label: person.name,
    keywords: [person.role],
    disabled: person.role === 'Owner'
  })),
  { value: 'none', label: 'Unassigned', separator: true }
];

/**
 * Assigning a support conversation. The menu is `searchable`: typing
 * narrows the team to what matches, by name or by role.
 */
export function AssignConversation(): UiChild {
  const anchor = internalState<UiNode | null>(null);
  const open = internalState(false);
  const assignee = internalState(CONVERSATION.assigneeId);
  const name = computed(() => PEOPLE.find(person => person.value === assignee.value)?.label ?? 'Unassigned');

  return (
    <column gap={10} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text={CONVERSATION.subject} textStyle="title" />
      <row gap={8} y="center">
        <text text="Assignee" color="textMuted" />
        <Button
          ref={node => (anchor.value = node)}
          label={name}
          variant="tonal"
          size="small"
          expanded={open}
          onClick={() => (open.value = true)}
        />
      </row>
      <Menu
        open={open}
        onOpenChange={next => (open.value = next)}
        anchor={anchor}
        label="Assign to"
        items={PEOPLE}
        searchable
        searchPlaceholder="Search the team"
        emptyText="Nobody by that name"
        onSelect={value => (assignee.value = value)}
      />
    </column>
  );
}
// #endregion menu-search
