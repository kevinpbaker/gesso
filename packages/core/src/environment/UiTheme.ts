import type { UiThemeColors } from './UiColors';
import type { UiThemeTypography } from './UiTypography';
import type { UiThemeShapes } from './UiShapes';
import type { UiThemeShadows } from './UiShadows';
import type { UiThemeSpacing } from './UiSpacing';
import type { UiDensity } from './UiDensity';
import type { UiContrast } from './UiContrast';
import type { UiThemeExtensions } from './UiThemeExtension';
import type { UiUnits } from './UiUnits';
import { colorsEqualPalette, darkColors, lightColors } from './UiColors';
import { defaultTypography, typographyEqual } from './UiTypography';
import { shapesEqual } from './UiShapes';
import { shadowsEqual } from './UiShadows';
import { defaultSpacing, scaleSpacing, spacingEqual } from './UiSpacing';
import { densityFactors } from './UiDensity';
import type { UiPointer, UiThemeTouch } from './UiPointer';
import { highContrastColors, type HighContrastOptions } from './UiContrast';
import { themeExtensionsEqual } from './UiThemeExtension';
import { defaultUnits, unitsEqual } from './UiUnits';
import { boxShadow } from '../properties/UiBoxShadow';

/**
 * A renderer-independent theme.
 *
 * A theme bundles colors, typography, shapes, shadows and spacing into
 * a single environment value. It can be provided at any node and is
 * inherited by descendants until another provider overrides it.
 *
 * `density` and `contrast` are axes rather than scales: they record
 * which way this theme was already turned, so a component can branch
 * on the answer and `withDensity` and `withContrast` can turn it
 * again from the base. `units` is what an inch and a rem are worth in
 * pixels, for lengths written in them; see `UiUnits.ts`. `extensions`
 * is where an application's own token groups live; see
 * `UiThemeExtension.ts`.
 */
export interface UiTheme {
  /** The palette, with any names declared through `UiColorExtensions`. */
  readonly colors: UiThemeColors;
  /** The type scale, with any roles declared through `UiTypographyExtensions`. */
  readonly typography: UiThemeTypography;
  /** The radius scale, with any steps declared through `UiShapeExtensions`. */
  readonly shapes: UiThemeShapes;
  /** The shadow scale, with any names declared through `UiShadowExtensions`. */
  readonly shadows: UiThemeShadows;
  /** The spacing scale, with any steps declared through `UiSpacingExtensions`. */
  readonly spacing: UiThemeSpacing;
  readonly density: UiDensity;
  readonly contrast: UiContrast;
  readonly units: UiUnits;
  readonly extensions?: UiThemeExtensions;
  /**
   * What the person points with, which way this theme was turned (see
   * `UiPointer`); absent is `fine`. Set by `withPointer`, which every
   * subtree under a `pointer="coarse"` (or a touch device) is drawn in.
   */
  readonly pointer?: UiPointer;
  /** What the theme changes for a finger; see `UiThemeTouch`. */
  readonly touch?: UiThemeTouch;
  /**
   * Turns a theme given to a subtree under this one, before it is in
   * scope there: a tool that draws an application in another of its
   * themes hands on what a subtree's own theme (`{ ...theme, … }`) took
   * from the first.
   */
  readonly below?: (theme: UiTheme) => UiTheme;
}

export const lightTheme: UiTheme = {
  colors: lightColors,
  typography: defaultTypography,
  spacing: defaultSpacing,
  density: 'comfortable',
  contrast: 'standard',
  units: defaultUnits,
  shapes: {
    none: 0,
    extraSmall: 2,
    small: 4,
    medium: 8,
    large: 16,
    extraLarge: 24,
    full: 9999
  },
  shadows: {
    none: [],
    extraSmall: [boxShadow(0, 1, 2, 0, { r: 0, g: 0, b: 0, a: 0.05 })],
    small: [boxShadow(0, 1, 3, 0, { r: 0, g: 0, b: 0, a: 0.1 })],
    medium: [
      boxShadow(0, 4, 6, -1, { r: 0, g: 0, b: 0, a: 0.1 }),
      boxShadow(0, 2, 4, -1, { r: 0, g: 0, b: 0, a: 0.06 })
    ],
    large: [
      boxShadow(0, 10, 15, -3, { r: 0, g: 0, b: 0, a: 0.1 }),
      boxShadow(0, 4, 6, -2, { r: 0, g: 0, b: 0, a: 0.05 })
    ],
    extraLarge: [
      boxShadow(0, 20, 25, -5, { r: 0, g: 0, b: 0, a: 0.1 }),
      boxShadow(0, 8, 10, -6, { r: 0, g: 0, b: 0, a: 0.04 })
    ]
  }
} as const;

export const darkTheme: UiTheme = {
  ...lightTheme,
  colors: darkColors,
  typography: {
    body: { ...lightTheme.typography.body, color: darkColors.text },
    bodyLarge: { ...lightTheme.typography.bodyLarge, color: darkColors.text },
    bodySmall: { ...lightTheme.typography.bodySmall, color: darkColors.text },
    headline: { ...lightTheme.typography.headline, color: darkColors.text },
    title: { ...lightTheme.typography.title, color: darkColors.text },
    label: { ...lightTheme.typography.label, color: darkColors.text }
  },
  shadows: {
    none: [],
    extraSmall: [boxShadow(0, 1, 2, 0, { r: 0, g: 0, b: 0, a: 0.2 })],
    small: [boxShadow(0, 1, 3, 0, { r: 0, g: 0, b: 0, a: 0.3 })],
    medium: [
      boxShadow(0, 4, 6, -1, { r: 0, g: 0, b: 0, a: 0.35 }),
      boxShadow(0, 2, 4, -1, { r: 0, g: 0, b: 0, a: 0.25 })
    ],
    large: [
      boxShadow(0, 10, 15, -3, { r: 0, g: 0, b: 0, a: 0.4 }),
      boxShadow(0, 4, 6, -2, { r: 0, g: 0, b: 0, a: 0.25 })
    ],
    extraLarge: [
      boxShadow(0, 20, 25, -5, { r: 0, g: 0, b: 0, a: 0.45 }),
      boxShadow(0, 8, 10, -6, { r: 0, g: 0, b: 0, a: 0.3 })
    ]
  }
} as const;

/**
 * Compares two themes for equality.
 *
 * The extensions are compared with each extension's own comparison, so
 * an application that adds a token group gets invalidation on a change
 * to it without editing this function. That was the point of the
 * mechanism: a theme layer
 * added without extending `themesEqual` is a theme change that does
 * not repaint, and it is easy to forget.
 */
export function themesEqual(a: UiTheme, b: UiTheme): boolean {
  return (
    a.density === b.density &&
    a.contrast === b.contrast &&
    (a.pointer ?? 'fine') === (b.pointer ?? 'fine') &&
    a.touch === b.touch &&
    a.below === b.below &&
    unitsEqual(a.units, b.units) &&
    colorsEqualPalette(a.colors, b.colors) &&
    typographyEqual(a.typography, b.typography) &&
    shapesEqual(a.shapes, b.shapes) &&
    shadowsEqual(a.shadows, b.shadows) &&
    spacingEqual(a.spacing, b.spacing) &&
    themeExtensionsEqual(a.extensions, b.extensions)
  );
}

/**
 * The same theme at another density.
 *
 * Derived from the theme it is given rather than from a base, so
 * asking twice for `compact` does not shrink the scale twice: a theme
 * already at that density is returned unchanged.
 */
export function withDensity(theme: UiTheme, density: UiDensity): UiTheme {
  if (theme.density === density) {
    return theme;
  }
  const base = scaleSpacing(theme.spacing, 1 / densityFactors[theme.density]);
  return { ...theme, density, spacing: scaleSpacing(base, densityFactors[density]) };
}

/**
 * The same theme at another contrast.
 *
 * There is no way back from `high`: raising a palette loses what it
 * was, and a theme that has to be able to return keeps its standard
 * self and derives the high-contrast one from it. That is what an
 * application does anyway, since the setting it follows is a cell and
 * both themes exist for the life of the application.
 */
export function withContrast(theme: UiTheme, contrast: UiContrast, options: HighContrastOptions = {}): UiTheme {
  if (theme.contrast === contrast) {
    return theme;
  }
  if (contrast === 'standard') {
    throw new Error('withContrast cannot lower a raised palette; keep the standard theme and derive the high one.');
  }
  return { ...theme, contrast, colors: highContrastColors(theme.colors, options) };
}
