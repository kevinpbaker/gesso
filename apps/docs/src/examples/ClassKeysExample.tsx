import { focusRing, percent, shortcut, shortcuts, UiShortcutRegistry, type UiChild, type UiNode } from 'gesso-core';
import { KeyCap, TextInput } from 'gesso-components';
import { computed, Each, FocusService, internalState, type ComponentContext, type Inputs } from 'gesso-framework';

import { formatTime, formatWeekday, juniper } from './sample';

/** This week's classes, in start order. */
export const CLASSES = juniper.classes;

const RING = focusRing();

// #region keys
/**
 * The studio's class timetable, run from the keyboard. The list's keys
 * are scoped to the list, so they stop working the moment focus leaves
 * it, and the panel under it lists exactly the keys that work now.
 */
export function ClassKeys(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const focus = ctx.inject(FocusService);
  const registry = new UiShortcutRegistry();
  const current = internalState(0);
  const query = internalState('');
  let search: UiNode | null = null;

  const move = (by: number) => () => {
    current.value = Math.min(CLASSES.length - 1, Math.max(0, current.value + by));
  };
  const inList = (keys: string, label: string, run: () => void) => shortcut({ registry, keys, label, run });
  const anywhere = (keys: string, label: string, run: () => void) =>
    shortcut({ registry, keys, label, scoped: false, run });

  // The shortcuts register as their elements mount, so the list is
  // read again once they have, and again whenever focus moves.
  const mounted = internalState(false);
  ctx.onMount(() => (mounted.value = true));
  const keysHere = computed(() => (mounted.value ? registry.active(focus.focused.value) : []));

  return (
    <column
      gap={10}
      padding={16}
      width={percent(100)}
      height={percent(100)}
      backgroundColor="background"
      modifiers={[
        shortcuts({ registry }),
        anywhere('/', 'Search classes', () => search !== null && focus.focus(search)),
        anywhere('g g', 'First class', () => (current.value = 0))
      ]}>
      <TextInput label="Search" ref={node => (search = node)} value={query} onChange={text => (query.value = text)} />
      <column
        focusable
        label="Classes"
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        overflow="hidden"
        modifiers={[RING, inList('j', 'Next class', move(1)), inList('k', 'Previous class', move(-1))]}>
        <Each of={CLASSES.slice(0, 4)} by={lesson => lesson.id}>
          {(lesson, index) => (
            <row
              gap={8}
              paddingX={10}
              paddingY={6}
              backgroundColor={computed(() => (current.value === index ? 'selectionBackground' : 'surface'))}>
              <text text={lesson.title} flexGrow={1} maxLines={1} />
              <text
                text={`${formatWeekday(lesson.startsAt)} ${formatTime(lesson.startsAt)}`}
                textStyle="bodySmall"
                color="textMuted"
              />
            </row>
          )}
        </Each>
      </column>
      <Each of={keysHere} by={binding => binding.keys}>
        {binding => (
          <row gap={8} y="center">
            <KeyCap keys={binding.keys} compact />
            <text text={binding.label} textStyle="bodySmall" color="textMuted" />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion keys
