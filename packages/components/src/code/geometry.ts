import type { CodeLine } from './document';

/**
 * Where a line's characters are drawn.
 *
 * Code is set in a monospace font, so a line of plain ASCII needs no
 * measuring at all: a character is at its column times the font's one
 * advance. That is nearly every line, and what keeps a long file as
 * quick as a short one. The rest is cut into pieces: ASCII runs on the
 * same grid, tabs to the next stop, and runs of anything else (Japanese,
 * an emoji, an accent typed as its own mark) measured as the font draws
 * them, since the font that stands in for them keeps to no grid.
 *
 * A run of other characters is drawn and measured whole, blanks between
 * its words included, so that letters that join stay joined and a phrase
 * of Arabic is in its own order. The caret inside such a run goes by the
 * width of the text before it, which in right-to-left text is the
 * logical place and not the drawn one.
 */
export interface CodeFont {
  readonly family: string;
  readonly size: number;
  /** How far one ASCII character moves the next; 0 for a font whose characters are not all one width. */
  readonly advance: number;
  /** A blank's width, which a tab stop is counted in. */
  readonly space: number;
  readonly tabSize: number;
  width(text: string): number;
}

interface Piece {
  readonly start: number;
  readonly end: number;
  readonly x: number;
  readonly width: number;
  readonly kind: 'grid' | 'tab' | 'measured';
}

interface Geometry {
  readonly font: CodeFont;
  /** Null for a line of nothing but ASCII, which needs no pieces. */
  readonly pieces: readonly Piece[] | null;
}

// A tab is here as a character the grid does not have.
const PLAIN = /^[\x20-\x7e]*$/;
/** A tab, or a run of what is not ASCII with the blanks inside it, and the letter before a mark that joins it. */
const OTHER = /\t|[\x21-\x7e]?\P{ASCII}+(?: +\P{ASCII}+)*/gu;
const JOINS = /^(?:\p{M}|\u200d|\ufe0f)/u;

function geometryOf(line: CodeLine, font: CodeFont): Geometry {
  const known = line.geometry as Geometry | null;
  if (known !== null && known.font === font) {
    return known;
  }
  const geometry: Geometry = {
    font,
    pieces: font.advance > 0 && PLAIN.test(line.text) ? null : piecesOf(line.text, font)
  };
  line.geometry = geometry;
  return geometry;
}

function piecesOf(text: string, font: CodeFont): Piece[] {
  const pieces: Piece[] = [];
  let x = 0;
  const add = (start: number, end: number, kind: Piece['kind']): void => {
    if (end <= start) {
      return;
    }
    const stop = font.space * font.tabSize;
    const width =
      kind === 'tab'
        ? // Past the next stop when it is closer than a hair, as after text that ends on one.
          (Math.floor(x / stop + 0.001) + 1) * stop - x
        : kind === 'grid'
          ? (end - start) * font.advance
          : font.width(text.slice(start, end));
    pieces.push({ start, end, x, width, kind });
    x += width;
  };
  const plain = font.advance > 0 ? 'grid' : 'measured';
  let from = 0;
  for (const match of text.matchAll(OTHER)) {
    let start = match.index;
    const end = start + match[0].length;
    if (match[0] !== '\t' && /^[\x21-\x7e]/.test(match[0]) && !JOINS.test(match[0].slice(1))) {
      start++;
    }
    add(from, start, plain);
    add(start, end, match[0] === '\t' ? 'tab' : 'measured');
    from = end;
  }
  add(from, text.length, plain);
  return pieces;
}

/** Where the character at `column` starts, from the line's left edge. */
export function xOf(line: CodeLine, column: number, font: CodeFont): number {
  const { pieces } = geometryOf(line, font);
  if (pieces === null) {
    return column * font.advance;
  }
  if (pieces.length === 0) {
    return 0;
  }
  const piece = pieces.find(one => column < one.end) ?? pieces[pieces.length - 1];
  if (column <= piece.start) {
    return piece.x;
  }
  if (column >= piece.end) {
    return piece.x + piece.width;
  }
  return piece.x + inside(line.text, piece, column, font);
}

function inside(text: string, piece: Piece, column: number, font: CodeFont): number {
  return piece.kind === 'grid' ? (column - piece.start) * font.advance : font.width(text.slice(piece.start, column));
}

/** The place between two characters nearest `x`, from `from` up to `to`. */
export function columnAt(line: CodeLine, x: number, font: CodeFont, from = 0, to = line.text.length): number {
  const { pieces } = geometryOf(line, font);
  const at = x + xOf(line, from, font);
  let column: number;
  if (pieces === null) {
    column = Math.round(at / font.advance);
  } else {
    const piece = pieces.find(one => at < one.x + one.width);
    if (piece === undefined) {
      column = line.text.length;
    } else if (piece.kind === 'grid') {
      column = piece.start + Math.round((at - piece.x) / font.advance);
    } else if (piece.kind === 'tab') {
      column = at < piece.x + piece.width / 2 ? piece.start : piece.end;
    } else {
      column = nearest(line.text, piece, at, font);
    }
  }
  return Math.max(from, Math.min(column, to));
}

function nearest(text: string, piece: Piece, x: number, font: CodeFont): number {
  // Widths grow with the text, so halve towards the last start at or before `x`.
  let low = piece.start;
  let high = piece.end;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (piece.x + inside(text, piece, middle, font) <= x) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  if (low >= piece.end) {
    return piece.end;
  }
  const next = low + String.fromCodePoint(text.codePointAt(low)!).length;
  const left = piece.x + inside(text, piece, low, font);
  const right = piece.x + inside(text, piece, next, font);
  return x - left > right - x ? next : low;
}

/**
 * Hands over the drawn pieces of a line between two offsets, with where
 * each starts from the line's left edge: a tab draws nothing, and the
 * grid and the measured runs are apart because only the grid may be drawn
 * a character at a time.
 */
export function drawnPieces(
  line: CodeLine,
  from: number,
  to: number,
  font: CodeFont,
  draw: (text: string, x: number, grid: boolean) => void
): void {
  const { pieces } = geometryOf(line, font);
  if (pieces === null) {
    draw(line.text.slice(from, to), from * font.advance, true);
    return;
  }
  for (const piece of pieces) {
    const start = Math.max(piece.start, from);
    const end = Math.min(piece.end, to);
    if (start < end && piece.kind !== 'tab') {
      draw(line.text.slice(start, end), piece.x + inside(line.text, piece, start, font), piece.kind === 'grid');
    }
  }
}
