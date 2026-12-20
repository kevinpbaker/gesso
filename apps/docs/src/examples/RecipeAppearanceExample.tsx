import { darkTheme, lightTheme, percent, type UiChild } from 'gesso-core';
import { Badge, Card, RadioGroup, type RadioOption } from 'gesso-components';
import {
  computed,
  internalState,
  ShellService,
  Show,
  type ColorScheme,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import { findCustomer, juniper } from './sample';

// #region choice
/** What the person chose. `system` is not an appearance: it means "ask the platform". */
type Appearance = 'system' | ColorScheme;

const APPEARANCES: readonly RadioOption[] = [
  { value: 'system', label: 'Match the system' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
];
// #endregion choice

/** The newest conversation in the support inbox, as a piece of the app the setting restyles. */
const CONVERSATION = juniper.conversations[0];

// #region app
/** Juniper's preferences screen, as the root of an app whose appearance is its own setting. */
export function Preferences(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const appearance = internalState<Appearance>('system');
  const scheme = computed(() => (appearance.value === 'system' ? shell.colorScheme.value : appearance.value));
  const theme = computed(() => (scheme.value === 'dark' ? darkTheme : lightTheme));

  return (
    <column
      theme={theme}
      textStyle={computed(() => theme.value.typography.body)}
      backgroundColor="background"
      width={percent(100)}
      height={percent(100)}
      padding={20}
      gap={16}
      role="main"
      label="Preferences">
      <column gap={6}>
        <RadioGroup
          label="Appearance"
          options={APPEARANCES}
          value={appearance}
          onChange={next => (appearance.value = next as Appearance)}
        />
        <Show when={computed(() => appearance.value === 'system')}>
          {() => (
            <text
              text={computed(() => `Your system is set to ${shell.colorScheme.value} now.`)}
              textStyle="bodySmall"
              color="textMuted"
            />
          )}
        </Show>
      </column>
      <InboxPreview />
    </column>
  );
}
// #endregion app

/** One conversation from the inbox, in theme tokens only, so it follows the setting. */
function InboxPreview(): UiChild {
  return (
    <Card label="Newest conversation">
      <column gap={4}>
        <row gap={8} y="center">
          <text text={CONVERSATION.subject} textStyle="label" flexGrow={1} />
          <Badge label={CONVERSATION.status} />
        </row>
        <text text={findCustomer(CONVERSATION.customerId)?.name} textStyle="bodySmall" color="textMuted" />
      </column>
    </Card>
  );
}
