import { darkTheme, lightTheme, percent, type UiChild } from 'gesso-core';
import { SegmentedControl, type SegmentedOption } from 'gesso-components';
import {
  computed,
  Each,
  internalState,
  type ColorScheme,
  type ColorSchemePreference,
  type Inputs
} from 'gesso-framework';

import { findCustomer, findProduct, juniper } from './sample';

/** One line a window lists: a product and what the window says about it. */
export interface WindowLine {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}

const APPEARANCES: readonly SegmentedOption[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' }
];

/** The stock window lists the first few products and what is on hand. */
const STOCK: readonly WindowLine[] = juniper.stockLevels.slice(0, 4).map(level => ({
  id: level.productId,
  name: level.name,
  detail: `${level.onHand} on hand`
}));

/** The newest order with three lines or more, as its packing slip lists it. */
const ORDER = [...juniper.orders].reverse().find(order => order.lines.length >= 3)!;
const SLIP: readonly WindowLine[] = ORDER.lines.map(line => ({
  id: line.productId,
  name: findProduct(line.productId)?.name ?? line.productId,
  detail: `× ${line.quantity}`
}));

// #region window
/**
 * One window's page. `appearance` is what the main process last pushed,
 * which the window hands to `setPlatformColorScheme`. `asked` is what
 * the page asked for through `ShellService.preferColorScheme`: `auto`
 * follows the main process, and `light` or `dark` keeps what it asked.
 */
export function DesktopWindow(
  inputs: Inputs<{
    title: string;
    appearance: ColorScheme;
    asked: ColorSchemePreference;
    lines: readonly WindowLine[];
  }>
): UiChild {
  const scheme = computed(() => (inputs.asked.value === 'auto' ? inputs.appearance.value : inputs.asked.value));
  const theme = computed(() => (scheme.value === 'dark' ? darkTheme : lightTheme));
  return (
    <column
      theme={theme}
      textStyle={computed(() => theme.value.typography.body)}
      flexGrow={1}
      flexBasis={220}
      borderRadius="medium"
      borderWidth={1}
      borderColor="border"
      backgroundColor="background"
      role="region"
      label={inputs.title}>
      <row padding={10} backgroundColor="surfaceSunken">
        <text text={inputs.title} textStyle="label" color="textMuted" maxLines={1} />
      </row>
      <column gap={6} padding={12}>
        <Each of={inputs.lines} by="id">
          {line => (
            <row gap={8}>
              <text text={line.name} textStyle="body" flexGrow={1} maxLines={1} />
              <text text={line.detail} textStyle="bodySmall" color="textMuted" />
            </row>
          )}
        </Each>
      </column>
    </column>
  );
}
// #endregion window

// #region app
/**
 * Juniper Stock with two windows open. The Appearance setting is the
 * app's own, held in the main process and pushed to every window. The
 * stock window asks for nothing, so it follows. A packing slip prints
 * on white, so its page asks for `light`, and keeps it.
 */
export function DesktopAppearanceExample(): UiChild {
  const appearance = internalState<ColorScheme>('dark');
  return (
    <column gap={12} padding={12} width={percent(100)} height={percent(100)}>
      <SegmentedControl
        label="Appearance"
        options={APPEARANCES}
        value={appearance}
        onChange={next => (appearance.value = next as ColorScheme)}
        size="small"
      />
      <row gap={12} flexWrap="wrap" y="start">
        <DesktopWindow title="Juniper Stock" appearance={appearance} asked="auto" lines={STOCK} />
        <DesktopWindow
          title={`Packing slip ${ORDER.id}, ${findCustomer(ORDER.customerId)?.name}`}
          appearance={appearance}
          asked="light"
          lines={SLIP}
        />
      </row>
    </column>
  );
}
// #endregion app
