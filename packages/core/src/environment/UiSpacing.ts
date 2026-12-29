/**
 * A renderer-independent spacing scale.
 *
 * Each value is a logical pixel gap. The names are the shape scale's
 * names on purpose: an application that has learned `borderRadius`
 * from `theme.shapes` already knows what `small` and `extraLarge`
 * mean, and one vocabulary across the theme is one thing to learn.
 *
 * Eight steps rather than the shape scale's seven, because spacing is
 * the token an application reaches for most often and a scale that
 * cannot say "two" sends the author back to a literal. The values are
 * a four pixel grid with a two pixel step at the bottom, which is what
 * the two applications' own numbers already cluster on.
 */
export interface UiSpacing {
  readonly none: number;
  readonly hairline: number;
  readonly extraSmall: number;
  readonly small: number;
  readonly medium: number;
  readonly large: number;
  readonly extraLarge: number;
  readonly huge: number;
}

export const defaultSpacing: UiSpacing = {
  none: 0,
  hairline: 2,
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 24,
  huge: 32
} as const;

/** The steps, in order, for a scale that is derived rather than written out. */
export const spacingSteps: readonly (keyof UiSpacing)[] = [
  'none',
  'hairline',
  'extraSmall',
  'small',
  'medium',
  'large',
  'extraLarge',
  'huge'
] as const;

/**
 * Steps an application adds to the scale, declared by merging, as
 * `UiShapeExtensions` adds a radius:
 *
 *   declare module 'gesso-core' {
 *     interface UiSpacingExtensions {
 *       readonly gutter: unknown;
 *     }
 *   }
 *
 * The value type is not used, only the key: what the theme carries is
 * always a number. Declaring one makes `gap="gutter"` legal and
 * `gap="guter"` a compile error.
 */
export interface UiSpacingExtensions {}

/**
 * A spacing scale as a theme carries it: every stock step, and each
 * step an application declared through `UiSpacingExtensions`, optional
 * for the reason `UiThemeTypography`'s roles are.
 */
export type UiThemeSpacing = UiSpacing & { readonly [K in keyof UiSpacingExtensions]?: number };

/**
 * A step of the scale, as an element names it: `gap="medium"`,
 * `paddingX="large"`. Resolved as the element is laid out, against the
 * theme it is under, so a changed step moves what names it.
 */
export type UiSpacingName = keyof UiSpacing | (keyof UiSpacingExtensions & string);

/** Whether a value names a step of the supplied scale, one an application added included. */
export function isSpacingName(value: unknown, scale: UiSpacing): value is UiSpacingName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(scale, value);
}

/**
 * The same scale at a different density.
 *
 * Rounded to whole pixels, because a padding that lands on a half
 * pixel puts every box inside it on one too, and the renderers snap
 * differently at that point. `none` stays zero at every density: a gap
 * an application asked not to have is not a gap to shrink.
 */
export function scaleSpacing(spacing: UiThemeSpacing, factor: number): UiThemeSpacing {
  const scaled: Record<string, number> = {};
  // Every step the scale has, an application's own with the stock ones.
  for (const [step, value] of Object.entries(spacing as unknown as Readonly<Record<string, number>>)) {
    scaled[step] = value === 0 ? 0 : Math.max(1, Math.round(value * factor));
  }
  return scaled as unknown as UiThemeSpacing;
}

/**
 * Compares two spacing scales for equality.
 *
 * Every step either has, not the stock eight, for the reason
 * `shapesEqual` does: an application's own step changing is a change.
 */
export function spacingEqual(a: UiSpacing, b: UiSpacing): boolean {
  if (a === b) {
    return true;
  }
  const left = a as unknown as Readonly<Record<string, number | undefined>>;
  const right = b as unknown as Readonly<Record<string, number | undefined>>;
  const steps = Object.keys(left);
  return steps.length === Object.keys(right).length && steps.every(step => left[step] === right[step]);
}
