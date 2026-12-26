import { percent, type UiChild } from 'gesso-core';
import { Button, LazyList, NumberInput, Slider } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { exampleRoot } from '../../apps/docs/src/examples/ExampleRoot.tsx';

/** As tall as three browsers can place an element, and then some. */
const TOTAL = 2_000_000;

/**
 * What a screen reader steps and scrolls: a slider, a number field, a
 * column of buttons in a box shorter than they are, and a list far longer
 * than an element can be. A press says what it reached, so a test can
 * tell whether the app drew a row where the page's element says it is.
 */
function Assistive(): UiChild {
  const pressed = internalState('Nothing pressed');
  const row = (name: string): UiChild => (
    <Button key={name} label={name} variant="plain" onClick={() => (pressed.value = `Pressed ${name}`)} />
  );
  return (
    <column width={percent(100)} height={percent(100)} gap={8} padding={8}>
      <text role="status" text={pressed} />
      <row gap={16} y="end">
        <Slider label="Volume" defaultValue={40} min={0} max={100} step={5} width={160} />
        <NumberInput label="Guests" defaultValue={2} min={1} max={9} />
      </row>
      <column width={300} height={150} overflow="auto" flexShrink={0}>
        {Array.from({ length: 60 }, (_, index) => row(`Line ${index}`))}
      </column>
      <LazyList
        label="Orders"
        count={TOTAL}
        estimatedItemExtent={36}
        width={300}
        height={180}
        item={index => row(`Order ${index}`)}
      />
    </column>
  );
}

export const assistive = exampleRoot(<Assistive />);
