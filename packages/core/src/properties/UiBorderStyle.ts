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

/** How one edge drawn by `borders()` is stroked: `solid`, `dashed` or `dotted`, as CSS's `border-bottom-style`. */
export type UiEdgeStyle = 'solid' | 'dashed' | 'dotted';

/** One dash or dot along an edge: where it starts, from the edge's start, and how long it is. */
export interface EdgeDash {
  readonly start: number;
  readonly length: number;
}

/**
 * The dashes or dots along one straight edge, as Chrome draws a side
 * dashed or dotted on its own (`border-bottom: 1px dashed`).
 *
 * A dash is three times the thickness, with gaps of two, below 3 px,
 * and two with gaps of one from 3 px; a dot is as long as the line is
 * thick, with gaps the same. The edge starts and ends on a dash, and
 * the count is the one whose gap comes nearest to that (Chromium's
 * `SelectBestDashGap` for an open line). An edge too short for two
 * dashes is one dash its whole length.
 *
 * Dots are squares on whole pixels up to 3 px, which is how Chrome
 * draws them, and round (`round`) above.
 */
export function edgeDashes(
  length: number,
  thickness: number,
  style: 'dashed' | 'dotted'
): { readonly pieces: readonly EdgeDash[]; readonly round: boolean } {
  const round = style === 'dotted' && thickness > 3;
  if (!(length > 0) || !(thickness > 0)) {
    return { pieces: [], round };
  }
  const dash = style === 'dotted' ? thickness : thickness * (thickness >= 3 ? 2 : 3);
  const wanted = style === 'dotted' ? thickness : thickness * (thickness >= 3 ? 1 : 2);
  const fewer = Math.floor((length + wanted) / (dash + wanted));
  const more = fewer + 1;
  const gapFor = (count: number): number => (count > 1 ? (length - count * dash) / (count - 1) : Number.NaN);
  const fewerGap = gapFor(fewer);
  const moreGap = gapFor(more);
  const useFewer = !(moreGap > 0) || Math.abs(fewerGap - wanted) < Math.abs(moreGap - wanted);
  const count = useFewer ? fewer : more;
  const gap = useFewer ? fewerGap : moreGap;
  if (count < 2 || !(gap > 0)) {
    return { pieces: [{ start: 0, length }], round };
  }
  // Small dots go on whole pixels, as Chrome draws them, without anti-aliasing.
  const whole = style === 'dotted' && !round;
  const pieces: EdgeDash[] = [];
  for (let index = 0; index < count; index++) {
    const start = index * (dash + gap);
    pieces.push({ start: whole ? Math.floor(start) : start, length: dash });
  }
  return { pieces, round };
}

/**
 * A width per side, in pixels, for the sides that have one: the edges
 * `borders()` draws, written by it to `borderEdges`. `reserveBorder`
 * lays the content in by each one; a side without one takes
 * `borderWidth`.
 */
export interface UiBorderEdges {
  readonly top?: number;
  readonly right?: number;
  readonly bottom?: number;
  readonly left?: number;
}
