import { percent, type UiChild, type UiSemanticState } from 'gesso-core';
import { Avatar, Button, Skeleton, SkeletonText } from 'gesso-components';
import { computed, Each, internalState, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { isStill } from '../still';
import { juniper, type TeamMember } from './sample';

/** How long the pretend request for the team takes. */
const FETCH_MS = 2400;

// #region skeleton
/** A row's box, declared once and used by the row and its stand-in. */
const AVATAR = 40;
const ROW_HEIGHT = AVATAR + 16;

/**
 * The studio's team page while the team loads. Each stand-in row has
 * the real row's box, so the "Invite a teammate" button under the list
 * does not move when the team arrives. The column says "Loading the
 * team" once; every stand-in inside it is silent.
 */
export function TeamList(_inputs: Inputs<object>, ctx: ComponentContext): UiChild {
  const loaded = internalState(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const load = (): void => {
    loaded.value = false;
    clearTimeout(timer);
    timer = setTimeout(() => (loaded.value = true), FETCH_MS);
  };
  ctx.onMount(() => {
    // In still mode the page photographs the wait.
    if (!isStill()) {
      load();
    }
  });
  ctx.onUnmount(() => clearTimeout(timer));
  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} y="center">
        <text text="Studio team" textStyle="title" flexGrow={1} />
        <Button label="Reload" variant="outlined" size="small" onClick={load} />
      </row>
      <column
        width={percent(100)}
        role={computed(() => (loaded.value ? undefined : ('status' as const)))}
        label="Loading the team"
        states={computed(() => (loaded.value ? undefined : (['busy'] as UiSemanticState[])))}>
        <Each of={juniper.team} by={member => member.id}>
          {member => (
            <box width={percent(100)} height={ROW_HEIGHT}>
              <Show when={loaded} otherwise={() => <MemberStandIn />}>
                {() => <MemberRow member={member} />}
              </Show>
            </box>
          )}
        </Each>
      </column>
      <row>
        <Button label="Invite a teammate" size="small" />
      </row>
    </column>
  );
}

/** The stand-in: the same box, with its parts in the same places. */
function MemberStandIn(): UiChild {
  const shimmer = !isStill();
  return (
    <row width={percent(100)} height={ROW_HEIGHT} gap={12} y="center">
      <Skeleton circle width={AVATAR} shimmer={shimmer} announce={false} />
      <SkeletonText
        flexGrow={1}
        lines={2}
        lineHeight={11}
        gap={8}
        widths={[percent(45), percent(25)]}
        shimmer={shimmer}
        announce={false}
      />
    </row>
  );
}
// #endregion skeleton

/** The real row, which the stand-in held the box open for. */
function MemberRow(inputs: Inputs<{ member: TeamMember }>): UiChild {
  const member = inputs.member.value;
  return (
    <row width={percent(100)} height={ROW_HEIGHT} gap={12} y="center">
      <Avatar name={member.name} label="" />
      <column flexGrow={1} flexShrink={1} gap={2}>
        <text text={member.name} textStyle="body" maxLines={1} />
        <text text={member.role} textStyle="bodySmall" color="textMuted" maxLines={1} />
      </column>
    </row>
  );
}
