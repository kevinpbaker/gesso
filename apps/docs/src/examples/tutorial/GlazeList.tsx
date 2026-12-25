// src/GlazeList.tsx
import type { UiChild } from 'gesso-core';
import { Badge, Link, TextInput } from 'gesso-components';
import {
  bind,
  computed,
  Each,
  internalState,
  route,
  Show,
  to,
  type ComponentContext,
  type Inputs,
  type OutletProps
} from 'gesso-framework';

import { GlazePage } from './GlazePage';
import { Glazes } from './glazes';

export const GlazeList = route({ path: '/', component: GlazeListScreen });

function GlazeListScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const { list, opening } = ctx.channel(Glazes).view;
  const query = internalState('');
  const shown = computed(() => {
    const words = query.value.trim().toLowerCase();
    return list.value.filter(glaze => glaze.name.toLowerCase().includes(words));
  });
  const none = computed(() => !opening.value && shown.value.length === 0);

  return (
    <column gap={16} flex={1} minHeight={0}>
      <TextInput label="Find a glaze" {...bind(query)} />
      <Show when={opening}>{() => <text text="Opening your notes…" color="textMuted" />}</Show>
      <Show when={none}>{() => <text text="No glaze to show." color="textMuted" />}</Show>
      <scrollview flex={1} minHeight={0} role="list" label="Glazes">
        <Each of={shown} by="id">
          {glaze => (
            <row role="listitem" gap={12} y="center" paddingY={10}>
              <row flex={1}>
                <Link label={glaze.name} to={to(GlazePage, { id: glaze.id })} />
              </row>
              <text text={`${glaze.temperature} °C`} textStyle="bodySmall" color="textMuted" />
              <Badge label={glaze.result} tone={glaze.result === 'Keep' ? 'accent' : 'neutral'} />
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}
