// src/GlazePage.tsx
import { percent, type UiChild } from 'gesso-core';
import { Button, Dialog, Link, NumberInput, SegmentedControl, TextArea } from 'gesso-components';
import {
  computed,
  Each,
  internalState,
  route,
  RouterService,
  Show,
  to,
  type ComponentContext,
  type Inputs,
  type OutletProps
} from 'gesso-framework';

import { GlazeList } from './GlazeList';
import { Glazes, RESULTS, type Result } from './glazes';

export const GlazePage = route({ path: '/glazes/:id', component: GlazePageScreen });

const RESULT_OPTIONS = RESULTS.map(result => ({ value: result, label: result }));

function GlazePageScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const glazes = ctx.channel(Glazes);
  const router = ctx.inject(RouterService);
  const params = router.observeParams(GlazePage);
  const glaze = computed(() => glazes.view.list.value.find(each => each.id === params.value?.id));
  const shown = computed(() => (glaze.value === undefined ? [] : [glaze.value.id]));
  const missing = computed(() => !glazes.view.opening.value && glaze.value === undefined);

  const asking = internalState(false);
  let confirmed = false;
  const closed = () => {
    asking.value = false;
    if (confirmed && glaze.value !== undefined) {
      glazes.send.remove(glaze.value.id);
      router.go(GlazeList, { replace: true });
    }
  };

  return (
    <column gap={16}>
      <row>
        <Link label="All glazes" to={to(GlazeList)} />
      </row>
      <Show when={missing}>{() => <text text="There is no glaze here." color="textMuted" />}</Show>
      <Each of={shown} by={id => id}>
        {id => (
          <column gap={16} width={percent(100)}>
            <text text={computed(() => glaze.value?.name ?? '')} textStyle="title" />
            <NumberInput
              label="Temperature in °C"
              min={600}
              max={1400}
              step={10}
              value={computed(() => glaze.value?.temperature ?? 600)}
              onChange={temperature => glazes.send.change(id, { temperature })}
            />
            <SegmentedControl
              label="Result"
              options={RESULT_OPTIONS}
              value={computed(() => glaze.value?.result ?? 'Untested')}
              onChange={result => glazes.send.change(id, { result: result as Result })}
            />
            <TextArea
              label="Notes"
              defaultValue={glaze.value?.note}
              onChange={note => glazes.send.change(id, { note })}
            />
            <row>
              <Button label="Delete" variant="outlined" tone="danger" onClick={() => (asking.value = true)} />
            </row>
          </column>
        )}
      </Each>
      <Dialog
        open={asking}
        title={computed(() => `Delete ${glaze.value?.name}?`)}
        description="Its notes go with it."
        onClose={closed}
        footer={
          <row gap={8} x="end" width={percent(100)}>
            <Button label="Keep it" variant="plain" onClick={() => (asking.value = false)} />
            <Button
              label="Delete it"
              variant="filled"
              tone="danger"
              onClick={() => {
                confirmed = true;
                asking.value = false;
              }}
            />
          </row>
        }
      />
    </column>
  );
}
