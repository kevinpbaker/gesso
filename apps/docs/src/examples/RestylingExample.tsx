import { percent, withThemeExtension, type UiChild, type UiTheme } from 'gesso-core';
import {
  Button,
  Checkbox,
  controlTokens,
  NumberInput,
  SegmentedControl,
  TextInput,
  type ControlTokens
} from 'gesso-components';
import { computed, internalState, ShellService, type ComponentContext, type Inputs } from 'gesso-framework';

import { brandDarkTheme, brandLightTheme } from './brandTheme';

// #region looks
const defaults = controlTokens.defaults;

/** Every radius in the group at one value, buttons included. */
function radii(radius: number): ControlTokens {
  return {
    ...defaults,
    radius: { field: radius, checkbox: Math.min(radius, 6), scroller: radius, sheet: radius },
    button: {
      ...defaults.button,
      sizes: {
        small: { ...defaults.button.sizes.small, radius },
        medium: { ...defaults.button.sizes.medium, radius },
        large: { ...defaults.button.sizes.large, radius }
      }
    }
  };
}

/** Three looks for the same controls, in either appearance: none of the controls is told which. */
function looksFor(base: UiTheme): Readonly<Record<string, UiTheme>> {
  return {
    house: base,
    square: withThemeExtension(base, controlTokens, radii(0)),
    round: withThemeExtension(base, controlTokens, radii(18))
  };
}

const LIGHT = looksFor(brandLightTheme);
const DARK = looksFor(brandDarkTheme);
// #endregion looks

const LOOK_OPTIONS = [
  { value: 'house', label: 'House' },
  { value: 'square', label: 'Square' },
  { value: 'round', label: 'Round' }
];

// #region restyle
/** One provider around an order's controls. Choosing a look swaps the theme, and every control follows. */
export function ShopLooks(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const look = internalState('house');
  const theme = computed(() => (shell.colorScheme.value === 'dark' ? DARK : LIGHT)[look.value]);

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <SegmentedControl label="Look" options={LOOK_OPTIONS} value={look} onChange={next => (look.value = next)} />
      <box theme={theme} width={percent(100)}>
        <column gap={12} width={percent(100)}>
          <TextInput label="Note for the packer" defaultValue="Wrap the Fog bowl twice" />
          <NumberInput label="Quantity" min={1} defaultValue={2} />
          <Checkbox label="Gift wrap" defaultChecked />
          <Button label="Save order" selfX="start" />
        </column>
      </box>
    </column>
  );
}
// #endregion restyle
