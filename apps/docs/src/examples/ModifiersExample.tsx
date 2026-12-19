import { borders, bundle, clickOutside, focusRing, interactive, percent, type UiChild } from 'gesso-core';
import { computed, Each, internalState } from 'gesso-framework';

import { juniper, type TeamMember } from './sample';

/** The studio's team, as the support desk's assignment list shows it. */
export const TEAM: readonly TeamMember[] = juniper.team;

// #region bundle
/** Every row's behaviour, named once at module level and shared by all six. */
const ROW = bundle(
  interactive({
    hover: true,
    press: true,
    hovered: { backgroundColor: 'controlBackgroundHovered' },
    pressed: { backgroundColor: 'controlBackgroundPressed' }
  }),
  focusRing(),
  borders({ bottom: { width: 1, color: 'border' } })
);
// #endregion bundle

/**
 * Pick who takes a support conversation. A row lights while the pointer
 * is over it, the chosen one keeps the selection colour, and a press
 * anywhere outside the list lets the choice go.
 */
export function AssignTeam(): UiChild {
  const chosen = internalState<TeamMember | null>(null);
  const summary = computed(() => {
    const member = chosen.value;
    return member === null ? 'Nobody assigned' : `Assigned to ${member.name}, ${member.role}`;
  });

  // #region rows
  const list = (
    <column
      role="list"
      label="Team"
      borderRadius={8}
      borderWidth={1}
      borderColor="border"
      overflow="hidden"
      modifiers={[
        clickOutside({
          onOutside: () => {
            chosen.value = null;
          }
        })
      ]}>
      <Each of={TEAM} by={member => member.id}>
        {member => (
          <button
            label={member.name}
            onClick={() => {
              chosen.value = member;
            }}
            padding={10}
            backgroundColor={computed(() => (chosen.value === member ? 'selectionBackground' : 'surface'))}
            cursor="pointer"
            modifiers={ROW}>
            <column gap={2}>
              <text text={member.name} textStyle="label" />
              <text text={member.role} textStyle="bodySmall" color="textMuted" />
            </column>
          </button>
        )}
      </Each>
    </column>
  );
  // #endregion rows

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text="Assign this conversation" textStyle="title" />
      {list}
      <text text={summary} color="textMuted" />
    </column>
  );
}
