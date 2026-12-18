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

/** A dashed border's dashes, as `borderDashes` fits them. */
export interface BorderDashes {
  /** A dash's length along the dash path. */
  readonly dash: number;
  /** A gap's length. The last one takes what is left over, up to a device pixel. */
  readonly gap: number;
  /**
   * How far in from the box's outer edge the dash path runs: half the
   * border's width in whole device pixels, rounded down, as Chrome
   * insets it. A border one device pixel wide is dashed along its outer
   * edge.
   */
  readonly inset: number;
  /** The dash path's length, as Skia measures it (`perimeter`'s corners in chords). */
  readonly perimeter: number;
  /**
   * The corners' arcs as Skia measures them, over their true length:
   * where the dashes past a corner fall. 1 with no rounded corner.
   */
  readonly arcRatio: number;
}

/**
 * A dashed border's dashes round a box with a rounded corner, as Chrome
 * draws them: along one closed path, from where the top edge leaves the
 * top-left corner, clockwise.
 *
 * Chrome (`BoxBorderPainter::DrawCurvedDashedDottedBoxSide`) makes that
 * path the border box inset by half the border's width in whole device
 * pixels, rounded down, with each corner pulled in by as much. It takes
 * the path's length as Skia's path measure gives it, which follows each
 * corner's arc in chords to half a device pixel, and drops the fraction.
 * A dash is three border widths and a gap two, below 3 device pixels;
 * two and one from 3. The gap is then fitted so a whole number of dashes
 * and gaps goes round (`SelectBestDashGap` for a closed path), and a
 * path too short for that has two dashes, or none.
 *
 * All of it is worked in device pixels (`scale` of them to a unit) and
 * given back in units. `width`, `height` and `radii` are the box's outer
 * edge, the radii fitted to it; null when the border is drawn solid.
 */
export function borderDashes(
  width: number,
  height: number,
  radii: UiBorderRadius,
  borderWidth: number,
  scale = 1
): BorderDashes | null {
  if (!(borderWidth > 0) || !(width > borderWidth) || !(height > borderWidth) || !(scale > 0)) {
    return null;
  }
  const thickness = Math.max(1, Math.round(borderWidth * scale));
  const inset = Math.trunc(thickness * 0.5);
  const across = width * scale - 2 * inset;
  const down = height * scale - 2 * inset;
  const corners = [radii.topLeft, radii.topRight, radii.bottomRight, radii.bottomLeft].map(r =>
    Math.max(0, r * scale - inset)
  );
  const quarter = Math.PI / 2;
  let measured = 0;
  let exact = 0;
  for (const r of corners) {
    measured += measuredQuarterArc(r);
    exact += r * quarter;
  }
  const straight = 2 * (across + down) - 2 * corners.reduce((sum, r) => sum + r, 0);
  const perimeter = straight + measured;
  // Chrome passes the length on as an int.
  const length = Math.trunc(perimeter);
  const dash = thickness * (thickness >= 3 ? 2 : 3);
  const wanted = thickness * (thickness >= 3 ? 1 : 2);
  if (length <= dash * 2) {
    return null;
  }
  let pair: readonly [number, number];
  if (length <= 2 * (dash + wanted)) {
    const shrink = length / (2 * (dash + wanted));
    pair = [dash * shrink, wanted * shrink];
  } else {
    pair = [dash, closedDashGap(length, dash, wanted)];
  }
  return {
    dash: pair[0] / scale,
    gap: pair[1] / scale,
    inset: inset / scale,
    perimeter: perimeter / scale,
    arcRatio: exact > 0 ? measured / exact : 1
  };
}

/** Chromium's `SelectBestDashGap` for a closed path: as many gaps as dashes, the gap nearest `wanted`. */
function closedDashGap(length: number, dash: number, wanted: number): number {
  const fewer = Math.floor(length / (dash + wanted));
  const more = fewer + 1;
  const fewerGap = (length - fewer * dash) / fewer;
  const moreGap = (length - more * dash) / more;
  return moreGap <= 0 || Math.abs(fewerGap - wanted) < Math.abs(moreGap - wanted) ? fewerGap : moreGap;
}

/** Skia's largest t, for the halving below: `SkContourMeasure`'s `kMaxTValue`. */
const MAX_T = 0x3fffffff;

/**
 * A quarter circle of radius `r` device pixels, as Skia's path measure
 * gives its length: the conic `addRRect` draws it as, halved at t until
 * the middle of each piece is no more than half a pixel off its chord
 * (`compute_conic_segs`, `conic_too_curvy`), then the chords summed.
 */
export function measuredQuarterArc(r: number): number {
  if (!(r > 0)) {
    return 0;
  }
  const w = Math.SQRT1_2;
  // From (0, r) round to (r, 0), its control point at the corner.
  const at = (t: number): readonly [number, number] => {
    const u = t / MAX_T;
    const a = (1 - u) * (1 - u);
    const b = 2 * u * (1 - u) * w;
    const c = u * u;
    const d = a + b + c;
    return [(c * r) / d, (a * r) / d];
  };
  const pieces = (
    low: number,
    start: readonly [number, number],
    high: number,
    end: readonly [number, number]
  ): number => {
    const half = Math.floor((low + high) / 2);
    const middle = at(half);
    const off = Math.max(Math.abs(middle[0] - (start[0] + end[0]) / 2), Math.abs(middle[1] - (start[1] + end[1]) / 2));
    if (high - low >= 1024 && off > 0.5) {
      return pieces(low, start, half, middle) + pieces(half, middle, high, end);
    }
    return Math.hypot(end[0] - start[0], end[1] - start[1]);
  };
  return pieces(0, at(0), MAX_T, at(MAX_T));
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

/** One dash of a square box's dashed border: a rectangle from the box's top left. */
export interface BorderDash {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A dashed border round a box with square corners, as Chrome draws it
 * (`BoxBorderPainter::PaintOneBorderSide` for a side with no curve):
 * each side on its own, the box's whole width or height, dashed as one
 * edge is (`edgeDashes`), in device pixels (`scale` of them to a unit)
 * for its dash and gap. The left and right sides leave out the corner
 * squares the top and bottom have, so no corner is drawn twice.
 */
export function squareBorderDashes(
  width: number,
  height: number,
  borderWidth: number,
  scale = 1
): readonly BorderDash[] {
  if (!(borderWidth > 0) || !(width > 0) || !(height > 0) || !(scale > 0)) {
    return [];
  }
  const thickness = Math.max(1, Math.round(borderWidth * scale));
  const out: BorderDash[] = [];
  for (const piece of edgeDashes(width * scale, thickness, 'dashed').pieces) {
    const x = piece.start / scale;
    const length = piece.length / scale;
    out.push({ x, y: 0, width: length, height: borderWidth });
    out.push({
      x,
      y: height - borderWidth,
      width: length,
      height: borderWidth
    });
  }
  const top = Math.min(borderWidth, height / 2);
  const bottom = Math.max(top, height - borderWidth);
  for (const piece of edgeDashes(height * scale, thickness, 'dashed').pieces) {
    const start = Math.max(top, piece.start / scale);
    const end = Math.min(bottom, (piece.start + piece.length) / scale);
    if (end > start) {
      out.push({ x: 0, y: start, width: borderWidth, height: end - start });
      out.push({
        x: width - borderWidth,
        y: start,
        width: borderWidth,
        height: end - start
      });
    }
  }
  return out;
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
