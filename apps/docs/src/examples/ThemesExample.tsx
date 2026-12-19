import {
  lightColors,
  lightTheme,
  parseColor,
  percent,
  type UiChild,
  type UiColor,
  type UiTheme,
  type UiThemeTypography
} from 'gesso-core';
import { Button, SegmentedControl } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { formatMoney, formatTime, formatWeekday, juniper, type Product, type StudioClass } from './sample';

// #region declare
// One colour the shipped palette has no name for. Declaring it makes
// `backgroundColor="highlight"` type, and makes every palette below
// check its value as a colour.
declare module 'gesso-core' {
  interface UiColorExtensions {
    readonly highlight: unknown;
  }
}
// #endregion declare

/** A hex string as the `UiColor` a palette holds. */
function hex(value: string): UiColor {
  const color = parseColor(value);
  if (color === undefined) {
    throw new Error(`'${value}' is not a colour.`);
  }
  return color;
}

/** The shipped scale, every role in one ink. Text that names no colour takes it from here. */
function inked(color: UiColor): UiThemeTypography {
  const scale = lightTheme.typography;
  return {
    body: { ...scale.body, color },
    bodyLarge: { ...scale.bodyLarge, color },
    bodySmall: { ...scale.bodySmall, color },
    headline: { ...scale.headline, color },
    title: { ...scale.title, color },
    label: { ...scale.label, color }
  };
}

interface Swatch {
  readonly background: string;
  readonly surface: string;
  readonly border: string;
  readonly text: string;
  readonly textMuted: string;
  readonly primary: string;
  readonly highlight: string;
}

// #region palette
/**
 * A whole theme from seven colours. Spreading `lightColors` first keeps
 * the palette complete; the control tokens are set from the same
 * colours, which is what makes a `Button` or a `SegmentedControl`
 * follow the palette without a colour prop.
 */
function shopTheme(swatch: Swatch): UiTheme {
  const surface = hex(swatch.surface);
  const text = hex(swatch.text);
  const primary = hex(swatch.primary);
  return {
    ...lightTheme,
    colors: {
      ...lightColors,
      background: hex(swatch.background),
      surface,
      border: hex(swatch.border),
      text,
      textMuted: hex(swatch.textMuted),
      primary,
      highlight: hex(swatch.highlight),
      controlBackground: surface,
      controlBackgroundHovered: hex(swatch.border),
      controlBorder: hex(swatch.border),
      controlForeground: text,
      controlAccent: primary,
      selectionBackground: hex(swatch.highlight),
      selectionForeground: text,
      focusRing: primary
    },
    typography: inked(text)
  };
}
// #endregion palette

/** The shop's two palettes, built once so each keeps its identity. */
export const SHOP_THEMES = {
  clay: shopTheme({
    background: '#f4eee7',
    surface: '#fffaf4',
    border: '#e2d4c4',
    text: '#2d221b',
    textMuted: '#76665a',
    primary: '#a4532e',
    highlight: '#f6e1d2'
  }),
  kiln: shopTheme({
    background: '#1d1916',
    surface: '#2a2420',
    border: '#4a3f37',
    text: '#f3e9df',
    textMuted: '#b8a99c',
    primary: '#e59a62',
    highlight: '#4a3324'
  })
} as const;

/** The class card's own palette: the studio's green, whatever the shop around it uses. */
export const STUDIO_THEME: UiTheme = shopTheme({
  background: '#e9f0e6',
  surface: '#f6faf3',
  border: '#c9d8c0',
  text: '#1b2a1d',
  textMuted: '#55685a',
  primary: '#2f7d4f',
  highlight: '#d7ead2'
});

const MUG: Product = juniper.products.find(product => product.name === 'Speckled mug')!;
const GLAZING: StudioClass = juniper.classes.find(lesson => lesson.kind === 'Glazing')!;

// #region card
/** A product card that names tokens and no colours, so any theme above it decides how it looks. */
function ProductCard(): UiChild {
  return (
    <column
      flexGrow={1}
      flexBasis={0}
      gap={8}
      padding={14}
      borderRadius="medium"
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text={MUG.name} textStyle="title" />
      <text text={`${MUG.glaze} glaze`} textStyle="bodySmall" color="textMuted" />
      <row gap={8} y="center">
        <text text={formatMoney(MUG.priceCents)} textStyle="label" />
        <box paddingX={6} paddingY={2} borderRadius="small" backgroundColor="highlight">
          <text text={`${MUG.stock} in stock`} textStyle="bodySmall" color="primary" />
        </box>
      </row>
      <Button label="Add to cart" variant="filled" tone="accent" />
    </column>
  );
}
// #endregion card

/** The next glazing class, set in the same tokens as the product card. */
function ClassCard(): UiChild {
  return (
    <column
      flexGrow={1}
      flexBasis={0}
      gap={8}
      padding={14}
      borderRadius="medium"
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text={GLAZING.title} textStyle="title" maxLines={1} textOverflow="ellipsis" />
      <text
        text={`${formatWeekday(GLAZING.startsAt)} ${formatTime(GLAZING.startsAt)}`}
        textStyle="bodySmall"
        color="textMuted"
      />
      <row gap={8} y="center">
        <box paddingX={6} paddingY={2} borderRadius="small" backgroundColor="highlight">
          <text text={`${GLAZING.seats - GLAZING.booked} seats left`} textStyle="bodySmall" color="primary" />
        </box>
      </row>
      <Button label="Book a seat" variant="filled" tone="accent" />
    </column>
  );
}

// #region provide
/**
 * The shop's front page with a palette picker. The column provides the
 * chosen theme to everything below it; the box around the class card
 * provides one of its own, and the nearest provider wins.
 */
export function ShopThemes(): UiChild {
  const palette = internalState<keyof typeof SHOP_THEMES>('clay');
  const theme = computed(() => SHOP_THEMES[palette.value]);

  return (
    <column
      theme={theme}
      textStyle="body"
      backgroundColor="background"
      width={percent(100)}
      height={percent(100)}
      gap={14}
      padding={16}>
      <SegmentedControl
        label="Shop palette"
        options={[
          { value: 'clay', label: 'Clay' },
          { value: 'kiln', label: 'Kiln' }
        ]}
        value={palette}
        onChange={value => (palette.value = value as keyof typeof SHOP_THEMES)}
      />
      <row gap={12} y="start">
        <ProductCard />
        <box flexGrow={1} flexBasis={0} theme={STUDIO_THEME} textStyle="body">
          <ClassCard />
        </box>
      </row>
    </column>
  );
}
// #endregion provide
