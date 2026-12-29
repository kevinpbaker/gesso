import {
  defaultSpacing,
  defineThemeExtension,
  TOUCH_TARGET,
  type UiBoxShadows,
  type UiThemeExtension,
  type UiFontWeight,
  type UiTypographyRole
} from 'gesso-core';

/**
 * The tokens `gesso-components` reads, as a theme extension.
 *
 * How a library component is
 * restyled: through the theme, never through a colour prop. The
 * palette answered most of it — every control already names
 * `controlBackground`, `controlAccent` and the rest, resolved at
 * paint — answered radii on an element. What was
 * left is everything a palette cannot say:
 *
 *   - **Metrics.** A control's padding and radius were literals in the
 *     component body, and a body runs once before its node has an
 *     environment, so they were frozen at whatever the library chose.
 *   - **Mappings.** Which palette token a variant uses. An application
 *     could change what `controlAccent` *is*; it could not say that
 *     its tonal buttons should use the selection pair instead.
 *   - **Interaction.** How a filled button answers the pointer. It
 *     dims, because it has no token to move to, and the amount it dims
 *     by was a number in a module.
 *
 * All three are now one group on the theme, read through
 * `themeTokenCell` and bound like any other reactive value. Restyling
 * is a provider:
 *
 *   const mine = withThemeExtension(lightTheme, controlTokens, {
 *     ...controlTokens.defaults,
 *     radius: { ...controlTokens.defaults.radius, field: 0 }
 *   });
 *   <box theme={mine}>…</box>
 *
 * The defaults began as exactly what the components drew before, so
 * converting a component to read a token moved no pixel. They have
 * since been changed on purpose, once, with the stock theme: a medium
 * button is 36 high on the 20-point body line, with 16 either side.
 * Outside a change like that, a baseline that shifts is a bug.
 */
export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'plain';
export type ButtonTone = 'neutral' | 'accent' | 'danger';
export type ButtonSize = 'small' | 'medium' | 'large';

/** What a variant and tone paint with. Every value is a palette name. */
export interface ButtonPaint {
  readonly background: string;
  readonly foreground: string;
  readonly border?: string;
  /**
   * The ground under the pointer and while held, for a variant that
   * answers with a ground rather than a dim. Left out, they are
   * `controlBackgroundHovered` and `controlBackgroundPressed`. A tonal
   * button names its own, because its resting ground is already the
   * hovered one: the plain hover would make it no different, or lighter.
   */
  readonly hovered?: string;
  readonly pressed?: string;
}

export interface ButtonSizeTokens {
  readonly paddingX: number;
  readonly paddingY: number;
  readonly radius: number;
  readonly textStyle: UiTypographyRole;
  /** The least it is tall, whatever its label: nothing with a mouse, a finger's target on touch. */
  readonly minHeight?: number;
}

/** A text field's, a number field's and a select's own box. */
export interface FieldTokens {
  /** The least a single-line field is tall: 32 with a mouse, a finger's target on touch. */
  readonly minHeight: number;
}

/**
 * Radii by the role a box plays, not by the widget it is in.
 *
 * One `field` serves the text field, the number field and a select's
 * trigger, so a theme that squares off its inputs squares all three
 * without naming any of them. This is the shape §2.3 asked for, and
 * the reason these are here rather than in `theme.shapes`: the shared
 * scale has no name for 6 or 10, and inventing one for a control's
 * sake would put a library's taste in everyone's vocabulary.
 */
export interface ControlRadiusTokens {
  readonly field: number;
  readonly checkbox: number;
  /** A list, tree or table's own box: the thing rows are scrolled inside. */
  readonly scroller: number;
  /** A dialog or a popover: a surface that sits above the page. */
  readonly sheet: number;
}

export interface ButtonTokens {
  readonly sizes: Readonly<Record<ButtonSize, ButtonSizeTokens>>;
  readonly paint: Readonly<Record<ButtonVariant, Readonly<Record<ButtonTone, ButtonPaint>>>>;
  /**
   * What a filled button does under the pointer.
   *
   * It has no token to move to: its ground is already the accent or
   * the ink, and there is no `controlAccentHovered`. So it dims, which
   * is one value that works on every tone and in both appearances, and
   * which the eye reads as a press for the same reason a physical key
   * darkens under a finger.
   */
  readonly hoveredOpacity: number;
  readonly pressedOpacity: number;
}

/** What a menu's list is drawn on: `Menu`'s own box, a context menu's and a submenu's. */
export interface MenuTokens {
  /** A palette name. `surface`; a theme whose page is that colour too names another, so its menus stand off it. */
  readonly background: string;
  /** The shadow under it, by its name in the theme, or `[]` for none. */
  readonly shadow: UiBoxShadows;
  /** Its rows, for an application whose own menus have a look of their own. Left out, they are as `compact` says. */
  readonly row?: MenuRowTokens;
}

/** How a menu's rows are drawn, `compact` or not. */
export interface MenuRowTokens {
  readonly height: number;
  readonly textStyle: UiTypographyRole;
  /** Of the label, and of the shortcut at the row's end. */
  readonly fontWeight: UiFontWeight;
  /** Where every label starts, from the row's own edge: room for a check or a glyph, whether a row has one or not. */
  readonly labelStart: number;
  /** A palette name: the ground of the row the pointer or the keys are on. */
  readonly highlighted: string;
  /** A palette name: that row's label. */
  readonly highlightedForeground: string;
}

export interface ControlTokens {
  readonly radius: ControlRadiusTokens;
  readonly button: ButtonTokens;
  readonly field: FieldTokens;
  readonly menu: MenuTokens;
}

/**
 * The three sizes, from the spacing scale rather than from numbers
 * chosen here.
 *
 * They are the *default* scale's values. A theme that scales its own
 * spacing does not move these, because a group on a theme is a value
 * and not a function of the rest of the theme; an application that
 * wants its density to reach the library's controls supplies the group
 * scaled, which is one expression at the place it builds its theme.
 */
const SIZES: Readonly<Record<ButtonSize, ButtonSizeTokens>> = {
  small: {
    paddingX: defaultSpacing.medium,
    paddingY: defaultSpacing.extraSmall,
    radius: 6,
    textStyle: 'bodySmall'
  },
  medium: {
    paddingX: defaultSpacing.large,
    paddingY: defaultSpacing.small,
    radius: 8,
    textStyle: 'body'
  },
  large: {
    paddingX: defaultSpacing.extraLarge,
    paddingY: defaultSpacing.medium,
    radius: 10,
    textStyle: 'bodyLarge'
  }
};

/**
 * Twelve combinations, written out.
 *
 * Every value is a palette name, so the table says nothing about light
 * and dark: `controlForeground` on `controlBackground` is ink on chalk
 * in one appearance and chalk on ink in the other, and a filled
 * neutral button inverts with the toggle without a branch anywhere. A
 * generated table would be shorter and would hide exactly the two
 * places the pattern breaks: `tonal` uses the selection pair for an
 * accent, and `plain` has no ground at all.
 */
const PAINT: Readonly<Record<ButtonVariant, Readonly<Record<ButtonTone, ButtonPaint>>>> = {
  filled: {
    neutral: { background: 'controlForeground', foreground: 'controlBackground' },
    accent: { background: 'controlAccent', foreground: 'controlBackground' },
    danger: { background: 'danger', foreground: 'controlBackground' }
  },
  // A tonal button's ground is a step off the panel's, so it reads as a
  // button wherever it sits. `controlBackground` was the panel's own colour
  // on `surface` (the same value in dark), which left a tonal button
  // looking like its label alone.
  tonal: {
    neutral: {
      background: 'controlBackgroundHovered',
      foreground: 'controlForeground',
      hovered: 'controlBackgroundPressed',
      pressed: 'controlBorder'
    },
    accent: { background: 'selectionBackground', foreground: 'selectionForeground' },
    danger: {
      background: 'controlBackgroundHovered',
      foreground: 'danger',
      hovered: 'controlBackgroundPressed',
      pressed: 'controlBorder'
    }
  },
  outlined: {
    neutral: { background: 'transparent', foreground: 'controlForeground', border: 'controlBorder' },
    accent: { background: 'transparent', foreground: 'controlAccent', border: 'controlAccent' },
    danger: { background: 'transparent', foreground: 'danger', border: 'danger' }
  },
  plain: {
    neutral: { background: 'transparent', foreground: 'controlForeground' },
    accent: { background: 'transparent', foreground: 'controlAccent' },
    danger: { background: 'transparent', foreground: 'danger' }
  }
};

/**
 * Structural equality, to whatever depth the group has.
 *
 * The default comparison `defineThemeExtension` supplies goes one
 * token deep, and `UiThemeExtension.ts` says in as many words that a
 * group whose tokens are themselves groups must bring its own or find
 * out later that its theme never invalidates. This group is three
 * deep at `button.paint.filled.neutral.background`, so it brings one.
 */
function tokensEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
    return false;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) {
    return false;
  }
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(right, key) || !tokensEqual(left[key], right[key])) {
      return false;
    }
  }
  return true;
}

const DEFAULTS: ControlTokens = {
  radius: { field: 6, checkbox: 4, scroller: 6, sheet: 12 },
  button: { sizes: SIZES, paint: PAINT, hoveredOpacity: 0.88, pressedOpacity: 0.76 },
  field: { minHeight: 32 },
  menu: { background: 'surface', shadow: [] }
};

/**
 * The same controls for a finger (`withPointer(theme, 'coarse')`): a
 * medium button and a field at least 44 high, the target WCAG, Apple and
 * Android ask a finger to be given, a small one 36 and a large one 52,
 * each with a little more room around its label. What a mouse draws is
 * not moved.
 */
const COARSE: ControlTokens = {
  ...DEFAULTS,
  button: {
    ...DEFAULTS.button,
    sizes: {
      small: { ...SIZES.small, paddingX: SIZES.small.paddingX + 4, minHeight: 36 },
      medium: { ...SIZES.medium, paddingX: SIZES.medium.paddingX + 4, minHeight: TOUCH_TARGET },
      large: { ...SIZES.large, paddingX: SIZES.large.paddingX + 4, minHeight: 52 }
    }
  },
  field: { minHeight: TOUCH_TARGET }
};

export const controlTokens: UiThemeExtension<ControlTokens> = defineThemeExtension<ControlTokens>({
  name: 'gesso.controls',
  defaults: DEFAULTS,
  coarse: COARSE,
  equals: tokensEqual
});

/**
 * How a chart draws its marks and the eight colours its series take.
 *
 * The colours are the dataviz reference palette, in its validated
 * order. Light and dark are both chosen, not one flipped into the
 * other: the dark eight are the same hues stepped for a dark surface.
 * Both were run through the palette validator against Gesso's own
 * surfaces (`#f9fafb` and `#1a1d23`). Every check passes in both modes;
 * in light, slots 3 to 5 read below 3:1 on the surface, which is why a
 * chart always has a legend for two series or more and a table view.
 * Which list a chart uses is read from the theme's `background`: a dark
 * background takes `seriesDark`.
 *
 * The marks follow the dataviz specs: lines 2 px with round joins,
 * bars at most 24 px thick with a 4 px rounded end, markers 4 px in
 * radius with a 2 px ring in the background colour, a 2 px gap between
 * the parts of a pile, and an area filled at a tenth of its colour.
 * Everything that is not a series (gridlines, the axis, labels) is a
 * palette name, so it follows the theme as text does.
 */
export interface ChartTokens {
  readonly series: readonly string[];
  readonly seriesDark: readonly string[];
  readonly lineWidth: number;
  readonly barMaxWidth: number;
  readonly barRadius: number;
  readonly markerRadius: number;
  readonly ring: number;
  readonly gap: number;
  readonly areaOpacity: number;
  /** How far from a scatter point the pointer can be and still find it. */
  readonly hitRadius: number;
  readonly grid: string;
  readonly axis: string;
  readonly label: string;
  readonly fontSize: number;
}

export const chartTokens: UiThemeExtension<ChartTokens> = defineThemeExtension<ChartTokens>({
  name: 'gesso.chart',
  defaults: {
    series: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'],
    seriesDark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'],
    lineWidth: 2,
    barMaxWidth: 24,
    barRadius: 4,
    markerRadius: 4,
    ring: 2,
    gap: 2,
    areaOpacity: 0.1,
    hitRadius: 24,
    grid: 'border',
    axis: 'controlBorder',
    label: 'textMuted',
    fontSize: 11
  },
  equals: tokensEqual
});
