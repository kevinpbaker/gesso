// src/NewGlaze.tsx
import type { UiChild } from 'gesso-core';
import { Button, field, form, Link, NumberInput, range, required, TextArea, TextInput } from 'gesso-components';
import { route, RouterService, to, type ComponentContext, type Inputs, type OutletProps } from 'gesso-framework';

import { GlazeList } from './GlazeList';
import { Glazes } from './glazes';

export const NewGlaze = route({ path: '/new', component: NewGlazeScreen });

function NewGlazeScreen(_inputs: Inputs<OutletProps>, ctx: ComponentContext): UiChild {
  const glazes = ctx.channel(Glazes);
  const router = ctx.inject(RouterService);
  const draft = form(
    ctx,
    {
      name: field({ initial: '', validate: [required('Give the glaze a name')] }),
      temperature: field({ initial: 1220, validate: [range(600, 1400, 'Use 600 to 1400 °C')] }),
      note: field({ initial: '' })
    },
    {
      onSubmit: values => {
        glazes.send.add({ ...values, id: `glaze-${Date.now()}`, result: 'Untested' });
        router.go(GlazeList);
      }
    }
  );

  return (
    <column gap={16}>
      <row>
        <Link label="All glazes" to={to(GlazeList)} />
      </row>
      <text text="New glaze" textStyle="title" />
      <TextInput label="Name" {...draft.fields.name.bind()} />
      <NumberInput label="Temperature in °C" step={10} {...draft.fields.temperature.bind()} />
      <TextArea label="Notes" {...draft.fields.note.bind()} />
      <row>
        <Button label="Add glaze" variant="filled" tone="accent" onClick={() => void draft.submit()} />
      </row>
    </column>
  );
}
