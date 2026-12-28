import { percent, type UiChild } from 'gesso-core';
import { Switch } from 'gesso-components';
import { computed, internalState, type Inputs } from 'gesso-framework';

/** The care leaflet that goes in the box, in the two languages the shop prints it in. */
export const LEAFLETS = {
  en: {
    title: 'Care',
    text: 'Dishwasher and microwave safe. Avoid extraordinary temperature differences: earthenware straight from the refrigerator can nevertheless fracture.'
  },
  de: {
    title: 'Pflegehinweise',
    text: 'Unsere Steinzeugschalen sind spülmaschinenfest. Bitte Temperaturschwankungen vermeiden: Direkt aus dem Kühlschrank in den Backofen bekommt jede Keramik Spannungsrisse.'
  }
} as const;

// #region leaflet
/** One side of the leaflet, in a column too narrow for its longest words. */
function Leaflet(inputs: Inputs<{ lang: keyof typeof LEAFLETS; hyphenate: boolean }>): UiChild {
  const { title, text } = LEAFLETS[inputs.lang.value];
  const hyphens = computed(() => (inputs.hyphenate.value ? 'auto' : 'manual'));

  return (
    <column
      flex={1}
      maxWidth={170}
      gap={6}
      padding={12}
      borderRadius={10}
      borderWidth={1}
      borderColor="borderSubtle"
      backgroundColor="surface">
      <text text={title} lang={inputs.lang} textStyle="label" />
      <text text={text} lang={inputs.lang} hyphens={hyphens} textStyle="body" color="textMuted" />
    </column>
  );
}
// #endregion leaflet

export function CareLeaflet(): UiChild {
  const hyphenate = internalState(true);

  return (
    <column gap={14} x="center" width={percent(100)} height={percent(100)} padding={16}>
      <Switch label="Hyphenate" checked={hyphenate} onChange={next => (hyphenate.value = next)} />
      <row gap={12} x="center" y="start" width={percent(100)}>
        <Leaflet lang="en" hyphenate={hyphenate} />
        <Leaflet lang="de" hyphenate={hyphenate} />
      </row>
    </column>
  );
}
