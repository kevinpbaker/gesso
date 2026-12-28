// src/App.tsx
import { darkTheme, lightTheme, percent, type UiChild } from 'gesso-core';
import { Alert, ContextMenus, Link } from 'gesso-components';
import { computed, RouterOutlet, ShellService, Show, to, type ComponentContext, type Inputs } from 'gesso-framework';

import { Glazes } from './glazes';
import { NewGlaze } from './NewGlaze';

export function App(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const { colorScheme } = ctx.inject(ShellService);
  const theme = computed(() => (colorScheme.value === 'dark' ? darkTheme : lightTheme));
  const { problem } = ctx.channel(Glazes).view;

  return (
    <ContextMenus>
      <column
        theme={theme}
        textStyle={computed(() => theme.value.typography.body)}
        backgroundColor="background"
        width={percent(100)}
        height={percent(100)}
        padding={24}
        x="center">
        <column gap={24} width={percent(100)} maxWidth={560} flex={1} minHeight={0}>
          <row gap={12} y="center">
            <text text="Glaze notes" textStyle="headline" flex={1} />
            <Link label="New glaze" to={to(NewGlaze)} />
          </row>
          <Show when={problem}>
            {() => (
              <Alert
                title="Your notes are not being saved"
                message={computed(() => problem.value ?? '')}
                tone="danger"
              />
            )}
          </Show>
          <RouterOutlet />
        </column>
      </column>
    </ContextMenus>
  );
}
