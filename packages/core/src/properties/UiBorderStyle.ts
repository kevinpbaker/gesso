import type { UiBorderRadius } from './UiBorderRadius';

/**
 * How a border is drawn: one line all round (`solid`, the default) or
 * dashes along it (`dashed`), as CSS's `border-style`.
 */
export type UiBorderStyle = 'solid' | 'dashed';

/** A border's style from a loose value: `solid` for anything it does not know. */
export function parseBorderStyle(value: unknown): UiBorderStyle {
  return value === 'dashed' ? 'dashed' : 'solid';
}

/**
 * A dashed border's dashes, as both renderers draw them: along the
 * border's centre line, corners included, from where the top edge
 * leaves the top-left corner, clockwise. A dash and a gap are each three
 * border widths, as Chrome draws a 1 px dashed border, then stretched
 * or shrunk together so a whole number of them goes round and the last
 * gap meets the first dash.
 *
 * `width`, `height` and `radii` are the box's outer edge, as the border
 * is painted inside it; null for a border too small to dash.
 */
export function borderDashes(
  width: number,
  height: number,
  radii: UiBorderRadius,
  borderWidth: number
): { readonly dash: number; readonly gap: number; readonly perimeter: number } | null {
  const inset = borderWidth / 2;
  const across = width - borderWidth;
  const down = height - borderWidth;
  if (!(borderWidth > 0) || !(across > 0) || !(down > 0)) {
    return null;
  }
  // The centre line's corners: each outer one pulled in by half the width.
  const corners = [radii.topLeft, radii.topRight, radii.bottomRight, radii.bottomLeft].map(r => Math.max(0, r - inset));
  const perimeter = 2 * (across + down) + corners.reduce((sum, r) => sum + r * (Math.PI / 2 - 2), 0);
  const period = 6 * borderWidth;
  const count = Math.max(1, Math.round(perimeter / period));
  const fitted = perimeter / count;
  return { dash: fitted / 2, gap: fitted / 2, perimeter };
}
