import type { UiColor } from '../properties/UiColor';
import { colorsEqual, rgb8, UiBasicColors } from '../properties/UiColor';

/**
 * A renderer-independent color palette.
 *
 * This is a starter set of semantic colors. Names are not hard
 * requirements; consumers can define additional palettes or extend
 * this shape as the framework grows.
 */
export interface UiColors {
  readonly background: UiColor;
  readonly surface: UiColor;
  readonly primary: UiColor;
  readonly secondary: UiColor;
  readonly text: UiColor;
  readonly textMuted: UiColor;
  readonly border: UiColor;
  readonly shadow: UiColor;
  /**
   * The ground of something standing in for content that has not
   * arrived: a skeleton's bars, an avatar with no picture yet.
   *
   * Its own token rather than a borrowed one because it is a role no
   * other token plays. Borrowing `border` would tie a filled block to
   * the colour of a rule, and borrowing `controlBackgroundPressed`
   * would move every skeleton on the screen when a theme adjusted how
   * a button looks while held.
   */
  readonly placeholder: UiColor;
  /**
   * What a modal dialog lays over the page behind it, as a browser
   * draws `<dialog>::backdrop`: a colour with alpha, so the page shows
   * through dimmed. It says the page can't be used until the dialog is
   * closed, and lifts the dialog off it.
   *
   * Darker than `shadow`, which only has to edge a panel, and darker in
   * the dark palette than the light, as a shadow is: a dim the colour of
   * the light page's ink reads on white, and over a page that is
   * already dark only a deeper one shows.
   */
  readonly scrim: UiColor;

  // Control tokens. Named for the role a control plays, not for the
  // widget: one set serves the checkbox, the switch, the radio, the
  // slider, the number field and the text field, so a theme restyles
  // all of them at once. Components read these instead of taking
  // colour props, which would fork the theme at every call site.
  readonly controlBackground: UiColor;
  /**
   * The ground a plain control takes under the pointer. It has to show
   * on `surface` as well as on `background`, since most controls sit on a
   * panel: about 1.15:1 against `surface` in the stock palettes. The first
   * values, at 1.04:1, left a hovered row looking the same as one that
   * was not.
   */
  readonly controlBackgroundHovered: UiColor;
  /** A step beyond hovered: the ground while the control is held down. */
  readonly controlBackgroundPressed: UiColor;
  readonly controlBorder: UiColor;
  readonly controlForeground: UiColor;
  readonly controlForegroundDisabled: UiColor;
  /** The fill of a control that is on: a ticked box, a thrown switch. */
  readonly controlAccent: UiColor;
  /** An invalid control's border, and the text explaining why. */
  readonly danger: UiColor;
  /**
   * The ring drawn outside whatever holds keyboard focus. It sits on
   * the background rather than on the control, so it is its own token
   * and not `controlAccent`: a ring has to stay legible against the
   * surface behind every control, including a chosen row.
   *
   * Both palettes make it the ink they already write text in, rather
   * than an accent. A ring is the one piece of colour a control grows
   * without the app asking for it, so the stock one should be a colour
   * the app is using anyway; a themed accent that nobody chose reads
   * as the framework's colour showing through the app's.
   */
  readonly focusRing: UiColor;

  // Selection tokens. A row of a list, a tree or a table is chosen
  // rather than operated, so it is neither a control's accent nor its
  // hover: one pair, so the three data components agree on what
  // "chosen" looks like without any of them naming a colour.
  readonly selectionBackground: UiColor;
  readonly selectionForeground: UiColor;

  /**
   * A tooltip's box and its text.
   *
   * Their own pair rather than the control pair swapped round, which is
   * what a tooltip used to be: that is dark on a light page, but on a
   * dark one it turned the tooltip near-white, the brightest thing on
   * the screen for a label that should sit quietly over it. A tooltip
   * stays dark in both palettes, as the platforms draw theirs; in the
   * dark one a step lighter than the panels, so it lifts off them.
   */
  readonly tooltipBackground: UiColor;
  readonly tooltipForeground: UiColor;
}

/**
 * Colours an application adds to the palette, declared by merging.
 *
 * The same mechanism as `UiTypographyExtensions` and
 * `UiShapeExtensions`, for the same reason: the palette names the roles
 * every application has (a ground, ink, an accent, a danger), and a
 * brand has colours the shared palette has no name for: a success
 * green, a warning yellow, a toast's own red. Without a name such a
 * colour can only be written as a literal on the element, and a
 * literal neither follows a dark theme nor reads as a token. So a
 * theme's palette may carry names of its own, and an application
 * declares them so they type:
 *
 *   declare module 'gesso-core' {
 *     interface UiColorExtensions {
 *       readonly success: unknown;
 *       readonly toastError: unknown;
 *     }
 *   }
 *
 * The value type is not used, only the key, because what the palette
 * carries is always a `UiColor`. Declaring one types the value in the
 * theme (`colors: { ...lightColors, success: rgb8(…) }`) and makes it
 * complete in every colour property (`color="success"`) and in
 * `themeColor`. Each palette the application provides, light and dark,
 * carries its own value for the name.
 *
 * A colour property stays open to any string, because hex and CSS
 * colour names are legal values there; a misspelt name is reported
 * once, when it is painted, as a name nothing in the palette carries.
 */
export interface UiColorExtensions {}

/**
 * A name in the palette, as an element names it: `color="primary"`, or
 * one an application declared through `UiColorExtensions`.
 */
export type UiColorName = keyof UiColors | (keyof UiColorExtensions & string);

/**
 * A palette as a theme carries it: every stock name, and each name an
 * application declared through `UiColorExtensions`.
 *
 * The declared names are optional so a stock palette (`lightColors`,
 * `darkColors`) stays a palette once an application has declared names
 * of its own. A theme that leaves one out paints nothing for it and
 * says so, as it does for any other name it does not carry.
 */
export type UiThemeColors = UiColors & { readonly [K in keyof UiColorExtensions]?: UiColor };

/**
 * Whether a value names a colour of the supplied palette.
 *
 * Asked of the palette rather than of a written-out list, so a name an
 * application added is a name. Mirrors `isTypographyRole` and
 * `isShapeName`.
 */
export function isColorName(value: unknown, palette: UiColors): value is UiColorName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(palette, value);
}

/**
 * The stock palettes.
 *
 * Neutrals carry a little blue, as a screen's greys do now, rather
 * than being an even mix of the three channels; the accent is deep
 * enough that white on it reads (4.5:1 and up), which the bright
 * Material blue this replaced did not. Values are written as 8-bit
 * channels so each one can be read as the hex it is.
 */
export const lightColors: UiColors = {
  background: UiBasicColors.white,
  surface: rgb8(249, 250, 251),
  primary: rgb8(37, 99, 235),
  secondary: rgb8(124, 58, 237),
  text: rgb8(17, 24, 39),
  textMuted: rgb8(91, 99, 112),
  border: rgb8(229, 231, 235),
  shadow: rgb8(17, 24, 39, 41),
  placeholder: rgb8(240, 241, 244),
  scrim: rgb8(17, 24, 39, 102),
  controlBackground: UiBasicColors.white,
  controlBackgroundHovered: rgb8(234, 236, 240),
  controlBackgroundPressed: rgb8(220, 223, 229),
  controlBorder: rgb8(209, 213, 219),
  controlForeground: rgb8(17, 24, 39),
  controlForegroundDisabled: rgb8(156, 163, 175),
  controlAccent: rgb8(37, 99, 235),
  danger: rgb8(220, 38, 38),
  focusRing: rgb8(17, 24, 39),
  selectionBackground: rgb8(219, 234, 254),
  selectionForeground: rgb8(30, 58, 138),
  tooltipBackground: rgb8(17, 24, 39),
  tooltipForeground: UiBasicColors.white
} as const;

export const darkColors: UiColors = {
  background: rgb8(17, 19, 24),
  surface: rgb8(26, 29, 35),
  primary: rgb8(96, 165, 250),
  secondary: rgb8(167, 139, 250),
  text: rgb8(243, 244, 246),
  textMuted: rgb8(156, 163, 175),
  border: rgb8(42, 46, 54),
  shadow: rgb8(0, 0, 0, 128),
  placeholder: rgb8(37, 41, 48),
  scrim: rgb8(0, 0, 0, 153),
  controlBackground: rgb8(26, 29, 35),
  controlBackgroundHovered: rgb8(41, 45, 53),
  controlBackgroundPressed: rgb8(51, 56, 65),
  controlBorder: rgb8(58, 63, 72),
  controlForeground: rgb8(243, 244, 246),
  controlForegroundDisabled: rgb8(107, 114, 128),
  controlAccent: rgb8(96, 165, 250),
  danger: rgb8(248, 113, 113),
  focusRing: rgb8(243, 244, 246),
  selectionBackground: rgb8(30, 58, 95),
  selectionForeground: rgb8(219, 234, 254),
  tooltipBackground: rgb8(55, 61, 72),
  tooltipForeground: rgb8(243, 244, 246)
} as const;

/**
 * Compares two color palettes for equality.
 *
 * Over the keys rather than a written-out list: a palette that gains a
 * token must invalidate on a change to it, and a list is a thing to
 * forget to extend. Extra names a custom palette adds are compared too.
 */
export function colorsEqualPalette(a: UiColors, b: UiColors): boolean {
  const left = a as unknown as Record<string, UiColor | undefined>;
  const right = b as unknown as Record<string, UiColor | undefined>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) {
    return false;
  }
  for (const key of keys) {
    const one = left[key];
    const other = right[key];
    if (one === undefined || other === undefined) {
      if (one !== other) {
        return false;
      }
      continue;
    }
    if (!colorsEqual(one, other)) {
      return false;
    }
  }
  return true;
}
