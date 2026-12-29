import type { UiShadowExtensions } from '../environment/UiShadows';
import { colorValuesEqual } from './UiColor';
import type { UiColorValue } from './UiPropertyValues';

/**
 * Renderer-independent box shadow description, with CSS `box-shadow`
 * semantics.
 *
 * An outer shadow is the node's (rounded) box, grown by `spreadRadius`
 * on every side, moved by the offset, blurred by `blurRadius` (a
 * Gaussian whose standard deviation is half of it), and seen only
 * outside the box. An inset one is the same shape inverted and seen
 * only inside the box. `color` may be a palette name, resolved against
 * the node's theme as `backgroundColor` is.
 */
export interface UiBoxShadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blurRadius: number;
  readonly spreadRadius: number;
  readonly color: UiColorValue;
  readonly inset?: boolean;
}

/**
 * A shadow on the theme's scale (`UiTheme.shadows`), which `boxShadows`
 * takes as a name: a stock size, or one an application declared through
 * `UiShadowExtensions`.
 */
export type UiShadowName =
  | 'none'
  | 'extraSmall'
  | 'small'
  | 'medium'
  | 'large'
  | 'extraLarge'
  | (keyof UiShadowExtensions & string);

/**
 * What `boxShadows` holds: the shadows themselves, or a size on the
 * theme's scale, `boxShadows="medium"`, as `borderRadius` takes a shape.
 * A name follows the theme, so a rebrand's shadows reach every card.
 */
export type UiBoxShadows = readonly UiBoxShadow[] | UiShadowName;

/**
 * The shadows a `boxShadows` value stands for: itself, or the named
 * size from `scale`, the node's theme's shadows. A name the scale lacks,
 * or no scale, is no shadow.
 */
export function shadowsOf(
  value: unknown,
  scale: { readonly [name: string]: readonly UiBoxShadow[] } | undefined
): readonly UiBoxShadow[] {
  if (Array.isArray(value)) {
    return value as readonly UiBoxShadow[];
  }
  if (typeof value === 'string' && scale !== undefined && Object.prototype.hasOwnProperty.call(scale, value)) {
    return scale[value]!;
  }
  return NO_SHADOWS;
}

const NO_SHADOWS: readonly UiBoxShadow[] = [];

/**
 * Compares two `boxShadows` values: two names by name, two lists entry by entry.
 */
export function boxShadowValuesEqual(a: UiBoxShadows, b: UiBoxShadows): boolean {
  if (typeof a === 'string' || typeof b === 'string') {
    return a === b;
  }
  return boxShadowArraysEqual(a, b);
}

/**
 * Creates a box shadow with the supplied parameters.
 */
export function boxShadow(
  offsetX: number,
  offsetY: number,
  blurRadius: number,
  spreadRadius: number,
  color: UiColorValue,
  inset = false
): UiBoxShadow {
  return { offsetX, offsetY, blurRadius, spreadRadius, color, inset };
}

/**
 * Compares two box shadows for equality.
 */
export function boxShadowsEqual(a: UiBoxShadow, b: UiBoxShadow): boolean {
  return (
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY &&
    a.blurRadius === b.blurRadius &&
    a.spreadRadius === b.spreadRadius &&
    (a.inset ?? false) === (b.inset ?? false) &&
    colorValuesEqual(a.color, b.color)
  );
}

/**
 * Compares two shadow arrays for equality.
 */
export function boxShadowArraysEqual(a: readonly UiBoxShadow[], b: readonly UiBoxShadow[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    if (!boxShadowsEqual(a[i]!, b[i]!)) {
      return false;
    }
  }
  return true;
}

/**
 * How far a shadow's blur reaches past the edge of its shape, as a
 * multiple of `blurRadius`.
 *
 * The blur is a Gaussian with a standard deviation of half the radius,
 * so this is three standard deviations: what is left beyond it is
 * under a quarter of a percent of the shadow's colour, and both
 * renderers stop drawing there.
 */
export const BOX_SHADOW_BLUR_REACH = 1.5;

/**
 * The corner radius of a shadow's shape, from the box's and the
 * spread: an outer shadow's corner grows with its spread, an inset
 * one's hole shrinks with it. A square corner stays square, as CSS
 * keeps it.
 */
/**
 * A box's corner radius as its shadows take it: no more than half its
 * shorter side, as CSS shrinks radii to fit the box before a shadow is
 * spread from them. A box of no size with a 16 radius has no corners,
 * so the hole an outer shadow leaves under it is nothing: a spotlight's
 * hole shrunk to a point showed a 16-pixel circle where there was none.
 */
export function fittedShadowRadius(boxRadius: number, width: number, height: number): number {
  return Math.max(0, Math.min(boxRadius, width / 2, height / 2));
}

export function boxShadowRadius(boxRadius: number, spreadRadius: number, inset: boolean): number {
  if (boxRadius <= 0) {
    return 0;
  }
  return Math.max(0, inset ? boxRadius - spreadRadius : boxRadius + spreadRadius);
}

/**
 * How far past each side of the box a node's outer shadows may paint,
 * written into `out`; all zero for a node with none. Inset shadows
 * paint inside the box and add nothing.
 */
export function boxShadowReach(
  shadows: readonly UiBoxShadow[],
  out: { left: number; top: number; right: number; bottom: number }
): void {
  out.left = 0;
  out.top = 0;
  out.right = 0;
  out.bottom = 0;
  for (const shadow of shadows) {
    if (shadow.inset === true) {
      continue;
    }
    const grow = shadow.spreadRadius + Math.max(0, shadow.blurRadius) * BOX_SHADOW_BLUR_REACH;
    out.left = Math.max(out.left, grow - shadow.offsetX);
    out.right = Math.max(out.right, grow + shadow.offsetX);
    out.top = Math.max(out.top, grow - shadow.offsetY);
    out.bottom = Math.max(out.bottom, grow + shadow.offsetY);
  }
}

/**
 * One text shadow, with CSS `text-shadow` semantics: the glyphs (and
 * their decorations) moved by the offset, blurred by `blurRadius` (a
 * Gaussian whose standard deviation is half of it), filled in `color`,
 * under the text. The text's own colour, and its alpha, do not reach
 * the shadow, as in CSS. `color` may be a palette name.
 */
export interface UiTextShadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blurRadius: number;
  readonly color: UiColorValue;
}

/** A text shadow, as CSS writes `text-shadow: <offsetX> <offsetY> <blurRadius> <color>`. */
export function textShadow(offsetX: number, offsetY: number, blurRadius: number, color: UiColorValue): UiTextShadow {
  return { offsetX, offsetY, blurRadius, color };
}

/** Two `textShadows` lists hold the same shadows, in the same order. */
export function textShadowValuesEqual(a: readonly UiTextShadow[], b: readonly UiTextShadow[]): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.offsetX !== y.offsetX ||
      x.offsetY !== y.offsetY ||
      x.blurRadius !== y.blurRadius ||
      !colorValuesEqual(x.color, y.color)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * How far past its box a text's shadows reach on each side: its offset,
 * and three deviations of its blur (`blurRadius` × 1.5), where a
 * Gaussian's tail is under a percent.
 */
export function textShadowReach(
  shadows: readonly UiTextShadow[],
  into: { left: number; top: number; right: number; bottom: number }
): void {
  for (const shadow of shadows) {
    const blur = Math.max(0, shadow.blurRadius) * 1.5;
    into.left = Math.max(into.left, blur - shadow.offsetX);
    into.right = Math.max(into.right, blur + shadow.offsetX);
    into.top = Math.max(into.top, blur - shadow.offsetY);
    into.bottom = Math.max(into.bottom, blur + shadow.offsetY);
  }
}
