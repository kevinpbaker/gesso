import type { LayoutBox } from '../layout/LayoutTypes';
import { graphemeBoundaries } from './TextBoundaries';

/**
 * A placed line, as `placeLines` in the text renderer produces: the
 * source offsets it covers, its box after alignment, and its text.
 */
export interface PlacedLine {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /**
   * The pieces the line is drawn in, from left to right, each at one
   * bidi level and in one run; absent for a line drawn whole in the
   * paragraph's direction. See `placeLines`.
   */
  readonly runs?: readonly PlacedPiece[];
}

/** One piece of a placed line, as `placeLines` produces it. */
export interface PlacedPiece {
  /** Offsets into the source text; equal for an ellipsis. */
  readonly start: number;
  readonly end: number;
  readonly x: number;
  readonly width: number;
  /** Drawn right to left. */
  readonly rtl: boolean;
}

/**
 * The advance width of a run in the paragraph's font.
 *
 * `start` is the run's first character's offset in the source text,
 * and is what a paragraph with runs of its own needs to know which
 * font to measure in; a paragraph in one font ignores it. Omitted for
 * a string that is not in the text at all, such as the space a
 * selection past the end of a line is widened by. `x` is how far from
 * the start of its line the run begins, where that is not at it: a tab
 * is as wide as it is far to the next stop.
 */
export type RunMeasure = (text: string, start?: number, x?: number) => number;

export interface CaretRect {
  x: number;
  y: number;
  height: number;
  /** Index of the line the caret is on. */
  line: number;
}

/**
 * Caret and selection geometry over laid-out lines.
 *
 * The lines are the paragraph the layout engine sized the node with
 * and the renderer draws, so a caret computed here sits exactly where
 * the glyphs are. Widths come from the same measurer.
 *
 * A line drawn whole in the paragraph's direction is one stretch: the x
 * of offset `n` is the width of the line's first `n` characters, from
 * the left edge, or from the right edge in a right-to-left paragraph.
 *
 * A line drawn in pieces (`PlacedLine.runs`: cut at its runs, and at
 * every change of bidi level, in visual order) is measured piece by
 * piece: an offset is placed inside the piece that holds it, from the
 * piece's left edge if the piece is left to right and from its right
 * edge if it is right to left. That is where `placeLines` drew it, so
 * the caret inside `X572` in a Hebrew sentence sits between the glyphs
 * it is between.
 *
 * One offset at a level boundary is two places on screen: `abc|אבג`
 * is both the right edge of `c` and the right edge of `א`, which is
 * the far end of the Hebrew word. The caret takes the side of the
 * character before it (the trailing edge of `c`), so it stays with the
 * text that was just typed; only at the start of a line, or after
 * hidden text with nothing visible before it on the line, does it take
 * the side of the character after it. A click is answered with the
 * nearest offset on the piece clicked, so a click at the far end of a
 * piece can put the caret at the other place that offset is drawn.
 *
 * Arrow keys stay logical: they move through the text's order, not
 * the drawing's, as they do in a browser's text field by default.
 */

/**
 * The line an offset belongs to. Hanging spaces at a wrap belong to
 * the line before the break; the first character after the break
 * starts the next line.
 */
export function lineIndexForOffset(lines: readonly PlacedLine[], offset: number): number {
  let index = 0;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].start <= offset) {
      index = i;
    } else {
      break;
    }
  }
  return index;
}

/**
 * The offset a line's caret positions run to, hanging spaces included:
 * the text's end on the last line, else up to the break — the newline
 * character itself, or the first character of the next line.
 *
 * `line.end` stops at the last glyph, since spaces at a wrap hang and
 * have no width in layout. The caret still has to move through them,
 * as it does in a textarea, so geometry measures them from `text`.
 */
export function lineLimit(lines: readonly PlacedLine[], index: number, text: string): number {
  if (index >= lines.length - 1) {
    return text.length;
  }
  const nextStart = lines[index + 1].start;
  return nextStart > 0 && text[nextStart - 1] === '\n' ? nextStart - 1 : nextStart;
}

/** Whether a line is drawn with more than its text: the hyphen of a word broken at its end, or an ellipsis. */
function hyphenated(line: PlacedLine): boolean {
  return line.text.length > line.end - line.start;
}

/** The advance from a line's start to `offset`, through hanging spaces if need be. */
function advanceTo(line: PlacedLine, offset: number, text: string, measure: RunMeasure): number {
  const inLine = Math.max(0, offset - line.start);
  if (inLine === 0) {
    return 0;
  }
  if (inLine === line.text.length) {
    return line.width;
  }
  return measure(inLine < line.text.length ? line.text.slice(0, inLine) : text.slice(line.start, offset), line.start);
}

/** Where the caret for `offset` is drawn. */
export function caretRectFor(
  lines: readonly PlacedLine[],
  text: string,
  offset: number,
  measure: RunMeasure,
  rtl: boolean
): CaretRect {
  const index = lineIndexForOffset(lines, offset);
  const line = lines[index];
  const at = Math.min(offset, lineLimit(lines, index, text));
  if (hasPieces(line)) {
    return { x: pieceCaretX(line, at, text, measure, rtl), y: line.y, height: line.height, line: index };
  }
  const advance = advanceTo(line, at, text, measure);
  return { x: rtl ? line.x + line.width - advance : line.x + advance, y: line.y, height: line.height, line: index };
}

// ---------------------------------------------------------------------------
// Lines drawn in pieces
// ---------------------------------------------------------------------------

/** Whether a line has pieces that hold text; an ellipsis alone does not count. */
function hasPieces(line: PlacedLine): line is PlacedLine & { runs: readonly PlacedPiece[] } {
  if (line.runs === undefined) {
    return false;
  }
  for (const piece of line.runs) {
    if (piece.end > piece.start) {
      return true;
    }
  }
  return false;
}

/** The x of `offset`'s boundary inside `piece`, which holds it. */
function edgeIn(piece: PlacedPiece, offset: number, text: string, measure: RunMeasure): number {
  const advance =
    offset <= piece.start
      ? 0
      : offset >= piece.end
        ? piece.width
        : measure(text.slice(piece.start, offset), piece.start);
  return piece.rtl ? piece.x + piece.width - advance : piece.x + advance;
}

/** The left and right of a line's pieces that hold text. */
function pieceExtent(line: PlacedLine & { runs: readonly PlacedPiece[] }): { left: number; right: number } {
  let left = Infinity;
  let right = -Infinity;
  for (const piece of line.runs) {
    if (piece.end > piece.start) {
      left = Math.min(left, piece.x);
      right = Math.max(right, piece.x + piece.width);
    }
  }
  return { left, right };
}

/**
 * The caret's x for an offset on a line drawn in pieces: the trailing
 * edge of the visible character before it, else the leading edge of
 * the one after it; past the line's last glyph, in its hanging spaces,
 * beyond the end the paragraph's direction ends at.
 */
function pieceCaretX(
  line: PlacedLine & { runs: readonly PlacedPiece[] },
  offset: number,
  text: string,
  measure: RunMeasure,
  rtl: boolean
): number {
  if (offset > line.end) {
    const { left, right } = pieceExtent(line);
    const hang = measure(text.slice(line.end, offset), line.end, line.width);
    return rtl ? left - hang : right + hang;
  }
  let before: PlacedPiece | undefined;
  let after: PlacedPiece | undefined;
  for (const piece of line.runs) {
    if (piece.end <= piece.start) {
      continue;
    }
    if (piece.start < offset && offset <= piece.end) {
      return edgeIn(piece, offset, text, measure);
    }
    if (piece.end <= offset && (before === undefined || piece.end > before.end)) {
      before = piece;
    }
    if (piece.start >= offset && (after === undefined || piece.start < after.start)) {
      after = piece;
    }
  }
  if (before !== undefined) {
    return edgeIn(before, before.end, text, measure);
  }
  if (after !== undefined) {
    return edgeIn(after, after.start, text, measure);
  }
  return rtl ? line.x + line.width : line.x;
}

/**
 * The offset nearest `x` on a line drawn in pieces: the nearest
 * grapheme boundary inside the piece under `x`, found by bisection as
 * on a plain line. Left or right of every piece, the outer edge of the
 * nearest one; where that edge is the line's logical end, the hanging
 * or trailing spaces past it, as on a plain line.
 */
function pieceOffsetAtX(
  line: PlacedLine & { runs: readonly PlacedPiece[] },
  text: string,
  x: number,
  measure: RunMeasure,
  rtl: boolean,
  limit: number
): number {
  let target: PlacedPiece | undefined;
  let nearest = Infinity;
  let leftmost: PlacedPiece | undefined;
  let rightmost: PlacedPiece | undefined;
  let first = Infinity;
  let last = -Infinity;
  for (const piece of line.runs) {
    if (piece.end <= piece.start) {
      // An ellipsis stands for the text past the line's end, and is
      // drawn past it: a point on it or beyond it is at that end.
      if (rtl ? x < piece.x + piece.width : x >= piece.x) {
        return line.end;
      }
      continue;
    }
    first = Math.min(first, piece.start);
    last = Math.max(last, piece.end);
    if (leftmost === undefined || piece.x < leftmost.x) {
      leftmost = piece;
    }
    if (rightmost === undefined || piece.x + piece.width > rightmost.x + rightmost.width) {
      rightmost = piece;
    }
    const distance = x < piece.x ? piece.x - x : x >= piece.x + piece.width ? x - (piece.x + piece.width) : 0;
    if (distance < nearest) {
      nearest = distance;
      target = piece;
    }
  }
  const piece = target!;
  const left = leftmost!;
  const right = rightmost!;
  // Past the end the paragraph's direction ends at, where the outer
  // edge is the last visible character's: the line's own end, through
  // any hidden text, and the spaces after it are positions too.
  const endPiece = rtl ? left : right;
  const beyondEnd = rtl ? left.x - x : x - (right.x + right.width);
  if (beyondEnd >= 0 && (endPiece.rtl === rtl ? endPiece.end : endPiece.start) === last) {
    return line.end + nearestBoundary(text.slice(line.end, limit), beyondEnd, line.end, measure, undefined, line.width);
  }
  // Before the side it starts at, where the outer edge is the first
  // visible character's: the line's start, before any hidden text.
  const startPiece = rtl ? right : left;
  const beforeStart = rtl ? x - (right.x + right.width) : left.x - x;
  if (beforeStart >= 0 && (startPiece.rtl === rtl ? startPiece.start : startPiece.end) === first) {
    return line.start;
  }
  if (x <= left.x) {
    return left.rtl ? left.end : left.start;
  }
  if (x >= right.x + right.width) {
    return right.rtl ? right.start : right.end;
  }
  const distance = piece.rtl ? piece.x + piece.width - x : x - piece.x;
  const segment = text.slice(piece.start, piece.end);
  if (distance <= 0) {
    return piece.start;
  }
  if (distance >= piece.width) {
    return piece.end;
  }
  return piece.start + nearestBoundary(segment, distance, piece.start, measure, piece.width);
}

/**
 * The grapheme boundary of `segment` nearest `distance` from its start,
 * as an offset into it. `whole` is the segment's width where it is
 * already known, and `x` where it begins on its line.
 */
function nearestBoundary(
  segment: string,
  distance: number,
  start: number,
  measure: RunMeasure,
  whole?: number,
  x = 0
): number {
  if (segment.length === 0 || distance <= 0) {
    return 0;
  }
  const boundaries = graphemeBoundaries(segment);
  const last = boundaries.length - 1;
  const widthAt = (k: number): number =>
    k === 0 ? 0 : k === last && whole !== undefined ? whole : measure(segment.slice(0, boundaries[k]), start, x);
  if (distance >= widthAt(last)) {
    return segment.length;
  }
  let low = 0;
  let high = last;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (widthAt(mid) < distance) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  if (low > 0 && distance - widthAt(low - 1) < widthAt(low) - distance) {
    low--;
  }
  return boundaries[low];
}

/**
 * The boxes covering `[from, to)` on a line drawn in pieces: one per
 * piece the range touches, joined where they meet, so a selection
 * across a level boundary is as many boxes as it looks.
 */
function pieceSelectionRects(
  line: PlacedLine & { runs: readonly PlacedPiece[] },
  text: string,
  from: number,
  to: number,
  extra: number,
  measure: RunMeasure,
  rtl: boolean
): LayoutBox[] {
  const spans: [number, number][] = [];
  for (const piece of line.runs) {
    const a = Math.max(from, piece.start);
    const b = Math.min(to, piece.end);
    if (piece.end <= piece.start || b <= a) {
      continue;
    }
    const xa = edgeIn(piece, a, text, measure);
    const xb = edgeIn(piece, b, text, measure);
    spans.push([Math.min(xa, xb), Math.max(xa, xb)]);
  }
  // Hanging spaces, and the space that marks a selected line break,
  // beyond the end of the line in the paragraph's direction.
  const hangFrom = Math.max(from, line.end);
  if (to > hangFrom || extra > 0) {
    const { left, right } = pieceExtent(line);
    const near = hangFrom > line.end ? measure(text.slice(line.end, hangFrom), line.end, line.width) : 0;
    const far = (to > line.end ? measure(text.slice(line.end, to), line.end, line.width) : 0) + extra;
    if (far > near) {
      spans.push(rtl ? [left - far, left - near] : [right + near, right + far]);
    }
  }
  spans.sort((a, b) => a[0] - b[0]);
  const rects: LayoutBox[] = [];
  for (const [x0, x1] of spans) {
    const previous = rects[rects.length - 1];
    if (previous !== undefined && x0 <= previous.x + previous.width + JOIN_TOLERANCE) {
      previous.width = Math.max(previous.width, x1 - previous.x);
      continue;
    }
    rects.push({ x: x0, y: line.y, width: x1 - x0, height: line.height });
  }
  return rects;
}

/** Two boxes this close are one: the gap is a kerning pair at a cut, not a gap in the selection. */
const JOIN_TOLERANCE = 0.5;

/** The line whose box contains `y`, clamped to the first and last. */
export function lineIndexAtY(lines: readonly PlacedLine[], y: number): number {
  if (y < lines[0].y) {
    return 0;
  }
  for (let i = 0; i < lines.length; i++) {
    if (y < lines[i].y + lines[i].height) {
      return i;
    }
  }
  return lines.length - 1;
}

/** The caret position nearest to a point: the boundary closest to `x` on the line under `y`. */
export function offsetAtPoint(
  lines: readonly PlacedLine[],
  text: string,
  x: number,
  y: number,
  measure: RunMeasure,
  rtl: boolean
): number {
  const index = lineIndexAtY(lines, y);
  return offsetAtX(lines, index, text, x, measure, rtl);
}

/**
 * The caret position on one line nearest to `x`. Widths grow with the
 * prefix, so the boundary is found by bisection: O(log n) measures per
 * click on a line of n graphemes.
 *
 * On the last line the trailing spaces are positions too, so a click
 * past the text lands after them. On a wrapped line the hanging spaces
 * are not: a click past the glyphs stops before the break, as it does
 * in a textarea.
 */
export function offsetAtX(
  lines: readonly PlacedLine[],
  index: number,
  text: string,
  x: number,
  measure: RunMeasure,
  rtl: boolean
): number {
  const line = lines[index];
  if (hasPieces(line)) {
    return pieceOffsetAtX(
      line,
      text,
      x,
      measure,
      rtl,
      index === lines.length - 1 ? lineLimit(lines, index, text) : line.end
    );
  }
  // Not `line.text`, which may end in a hyphen or an ellipsis that is not in the text.
  const segment = text.slice(line.start, index === lines.length - 1 ? lineLimit(lines, index, text) : line.end);
  const segmentWidth = segment.length === line.text.length ? line.width : measure(segment, line.start);
  const distance = rtl ? line.x + line.width - x : x - line.x;
  if (distance <= 0) {
    return line.start;
  }
  if (distance >= segmentWidth) {
    return line.start + segment.length;
  }
  const boundaries = graphemeBoundaries(segment);
  const widthAt = (k: number): number => (k === 0 ? 0 : measure(segment.slice(0, boundaries[k]), line.start));
  let low = 0;
  let high = boundaries.length - 1;
  // Smallest k whose prefix width reaches the point.
  while (low < high) {
    const mid = (low + high) >> 1;
    if (widthAt(mid) < distance) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  if (low > 0) {
    const before = widthAt(low - 1);
    const after = widthAt(low);
    if (distance - before < after - distance) {
      low--;
    }
  }
  return line.start + boundaries[low];
}

/**
 * The offset a vertical move lands on: the position nearest the
 * caret's x (or `goalX`, the x of the line the run of moves started
 * on) on the adjacent line. Null when there is no line that way, which
 * callers turn into "go to the start / end of the text".
 */
export function offsetForVerticalMove(
  lines: readonly PlacedLine[],
  text: string,
  offset: number,
  direction: -1 | 1,
  measure: RunMeasure,
  rtl: boolean,
  goalX?: number
): { offset: number; x: number } | null {
  const caret = caretRectFor(lines, text, offset, measure, rtl);
  const target = caret.line + direction;
  if (target < 0 || target >= lines.length) {
    return null;
  }
  const x = goalX ?? caret.x;
  return { offset: offsetAtX(lines, target, text, x, measure, rtl), x };
}

/**
 * The boxes covering `[start, end)`: one per line touched, or one per
 * stretch of a line the range covers where its pieces put the selected
 * text apart. Hanging spaces inside the range are highlighted at their
 * width; a line the range runs past with nothing hanging gets a space's
 * width more, so a selected line break is visible, and a word broken
 * with a hyphen gets the hyphen.
 */
export function selectionRects(
  lines: readonly PlacedLine[],
  text: string,
  start: number,
  end: number,
  measure: RunMeasure,
  rtl: boolean
): LayoutBox[] {
  if (end <= start) {
    return [];
  }
  const rects: LayoutBox[] = [];
  const first = lineIndexForOffset(lines, start);
  const last = lineIndexForOffset(lines, Math.max(start, end - 1));
  for (let i = first; i <= last; i++) {
    const line = lines[i];
    const limit = lineLimit(lines, i, text);
    if (hasPieces(line)) {
      const extra = end > limit && i < lines.length - 1 && limit === line.end && !hyphenated(line) ? measure(' ') : 0;
      for (const rect of pieceSelectionRects(
        line,
        text,
        Math.max(line.start, Math.min(start, limit)),
        Math.min(end, limit),
        extra,
        measure,
        rtl
      )) {
        rects.push(rect);
      }
      continue;
    }
    const fromX = advanceTo(line, Math.max(line.start, Math.min(start, limit)), text, measure);
    let toX = advanceTo(line, Math.min(end, limit), text, measure);
    if (end > limit && i < lines.length - 1 && limit === line.end) {
      toX = hyphenated(line) ? line.width : toX + measure(' ');
    }
    if (toX <= fromX) {
      continue;
    }
    rects.push({
      x: rtl ? line.x + line.width - toX : line.x + fromX,
      y: line.y,
      width: toX - fromX,
      height: line.height
    });
  }
  return rects;
}
