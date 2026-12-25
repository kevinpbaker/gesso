import type { PaintSurface, PaintTextStyle, UiColorValue } from 'gesso-core';

import type { CodeDocument, CodeLine } from './document';
import { drawnPieces, xOf, type CodeFont } from './geometry';
import type { CodeHighlighter } from './highlight';
import { endOf, isCaret, startOf, type CodeSelection } from './selection';

/** What the text layer is drawn from: everything in it, and nothing it has to ask for. */
export interface CodePicture {
  readonly document: CodeDocument;
  readonly highlighter: CodeHighlighter;
  readonly font: CodeFont;
  readonly rowHeight: number;
  /** The rows drawn, and the strip across them, in pixels from the text's left edge. */
  readonly firstRow: number;
  readonly lastRow: number;
  readonly left: number;
  readonly width: number;
  /** Where the text's left edge is in the layer. */
  readonly originX: number;
  readonly selections: readonly CodeSelection[];
  readonly matches: readonly CodeSelection[];
  readonly composing: readonly CodeSelection[];
  readonly brackets: readonly number[];
  /** The row to light across, or -1. */
  readonly currentLine: number;
  readonly ink: CodeInk;
  /** Whether the selection is drawn at full strength: the editor has the keyboard, or a find is showing its match. */
  readonly lit: boolean;
}

/** The colours, resolved against the theme the editor is under. */
export interface CodeInk {
  /** By index in `CODE_TOKEN_KINDS`. */
  readonly kinds: readonly UiColorValue[];
  readonly text: UiColorValue;
  readonly selection: UiColorValue;
  readonly match: UiColorValue;
  readonly currentLine: UiColorValue;
  readonly bracket: UiColorValue;
}

/** One drawn row: a line, or the part of one between two breaks. */
interface Row {
  readonly line: CodeLine;
  readonly offset: number;
  readonly from: number;
  readonly to: number;
  readonly last: boolean;
  readonly y: number;
}

/** Goes over the rows from `firstRow` up to `lastRow`. */
export function eachRow(
  document: CodeDocument,
  firstRow: number,
  lastRow: number,
  rowHeight: number,
  visit: (row: Row, index: number) => void
): void {
  if (firstRow >= lastRow) {
    return;
  }
  const at = document.lineAtRow(firstRow);
  let offset = document.offsetOfLine(at.line);
  let part = at.part;
  let row = firstRow;
  document.each(at.line, document.lineCount, (line, index) => {
    const breaks = document.breaksOf(line);
    for (; part <= breaks.length && row < lastRow; part++, row++) {
      visit(
        {
          line,
          offset,
          from: part === 0 ? 0 : breaks[part - 1],
          to: part < breaks.length ? breaks[part] : line.text.length,
          last: part === breaks.length,
          y: (row - firstRow) * rowHeight
        },
        index
      );
    }
    part = 0;
    offset += line.text.length + 1;
    return row < lastRow;
  });
}

/** The baseline that sets a font in the middle of its row. */
export function baselineIn(rowHeight: number, fontSize: number): number {
  return Math.round(rowHeight / 2 + fontSize * 0.35);
}

export function paintCode(surface: PaintSurface, picture: CodePicture): void {
  const { document, font, rowHeight, firstRow, lastRow, originX, ink } = picture;
  const style: PaintTextStyle = { fontFamily: font.family, fontSize: font.size };
  const baseline = baselineIn(rowHeight, font.size);
  // WebKitGTK on X11 draws each character a whole number of pixels on,
  // whatever the font says, and a caret placed by the font's own widths
  // ends up beside the wrong one. There the grid is kept by drawing each
  // character at its own place. (`LinearAdvances.ts` in gesso-core does
  // the same for text nodes.)
  const sample = 'mmmmmmmmmmmmmmmmmmmm';
  const apart = font.advance > 0 && Math.abs(surface.measureText(sample, style) / sample.length - font.advance) > 0.02;

  const box = (row: Row, from: number, to: number, extra: number): void => {
    const start = originX + xOf(row.line, from, font) - xOf(row.line, row.from, font);
    const end = originX + xOf(row.line, to, font) - xOf(row.line, row.from, font) + extra;
    surface.beginPath();
    surface.rect(start, row.y, end - start, rowHeight);
    surface.fill();
  };
  /** Fills the part of a row that each range covers. The ranges are in order. */
  const fillRanges = (row: Row, all: readonly CodeSelection[]): void => {
    const rowStart = row.offset + row.from;
    const rowEnd = row.offset + row.to;
    for (let i = firstFrom(all, rowStart); i < all.length && startOf(all[i]) <= rowEnd; i++) {
      const range = all[i];
      if (isCaret(range) || endOf(range) < rowStart || (endOf(range) === rowStart && rowStart < rowEnd)) {
        continue;
      }
      // Past the end of a line it covers, by half a character, to show that its break is in it.
      const onward = row.last && endOf(range) > rowEnd;
      box(
        row,
        Math.max(startOf(range), rowStart) - row.offset,
        Math.min(endOf(range), rowEnd) - row.offset,
        onward ? font.space / 2 : 0
      );
    }
  };

  if (picture.currentLine >= firstRow && picture.currentLine < lastRow) {
    surface.fillColor(ink.currentLine);
    surface.beginPath();
    surface.rect(0, (picture.currentLine - firstRow) * rowHeight, picture.width, rowHeight);
    surface.fill();
  }

  eachRow(document, firstRow, lastRow, rowHeight, row => {
    if (picture.matches.length > 0) {
      surface.fillColor(ink.match);
      fillRanges(row, picture.matches);
    }
    surface.save();
    surface.fillColor(ink.selection);
    if (!picture.lit) {
      // Kept while the keyboard is elsewhere, and quieter, so that it does not read as where typing goes.
      surface.alpha(0.5);
    }
    fillRanges(row, picture.selections);
    surface.restore();
    for (const bracket of picture.brackets) {
      const at = bracket - row.offset;
      if (at >= row.from && at < row.to) {
        surface.strokeColor(ink.bracket);
        surface.lineWidth(1);
        const x = originX + xOf(row.line, at, font) - xOf(row.line, row.from, font);
        const width = xOf(row.line, at + 1, font) - xOf(row.line, at, font);
        surface.beginPath();
        surface.rect(Math.round(x) + 0.5, row.y + 1.5, Math.round(width) - 1, rowHeight - 3);
        surface.stroke();
      }
    }

    // Only the characters in the strip: a bundle can have a line a million long.
    const rowX = xOf(row.line, row.from, font);
    let from = row.from;
    let to = row.to;
    if (to - from > 400 && font.advance > 0) {
      from = Math.max(from, columnBefore(row, rowX + picture.left, font));
      to = Math.min(to, columnBefore(row, rowX + picture.left + picture.width, font) + 2);
    }
    const draw = (start: number, end: number, colour: UiColorValue): void => {
      const a = Math.max(start, from);
      const b = Math.min(end, to);
      if (a >= b) {
        return;
      }
      drawnPieces(row.line, a, b, font, (text, x, grid) => {
        if (text.trim().length === 0) {
          return;
        }
        surface.fillColor(colour);
        const left = originX + x - rowX;
        if (grid && apart) {
          for (let i = 0; i < text.length; i++) {
            if (text[i] !== ' ') {
              surface.text(text[i], left + i * font.advance, row.y + baseline, style);
            }
          }
        } else {
          surface.text(text, left, row.y + baseline, style);
        }
      });
    };
    const runs = picture.highlighter.runsOf(row.line);
    let at = from;
    for (let i = 0; i < runs.length; i += 3) {
      if (runs[i + 1] <= from) {
        continue;
      }
      if (runs[i] >= to) {
        break;
      }
      draw(at, runs[i], ink.text);
      draw(runs[i], runs[i + 1], ink.kinds[runs[i + 2]]);
      at = runs[i + 1];
    }
    draw(at, to, ink.text);

    for (const range of picture.composing) {
      const start = Math.max(startOf(range) - row.offset, row.from);
      const end = Math.min(endOf(range) - row.offset, row.to);
      if (start < end) {
        const x = originX + xOf(row.line, start, font) - rowX;
        surface.fillColor(ink.text);
        surface.beginPath();
        surface.rect(x, row.y + baseline + 2, xOf(row.line, end, font) - xOf(row.line, start, font), 1);
        surface.fill();
      }
    }
  });
}

/** The first range that could reach `offset`: they are in order, so everything before it ends sooner. */
function firstFrom(all: readonly CodeSelection[], offset: number): number {
  let low = 0;
  let high = all.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (endOf(all[middle]) < offset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** A character at or a little before `x`, by the grid: only to leave out what is far away. */
function columnBefore(row: Row, x: number, font: CodeFont): number {
  let low = row.from;
  let high = row.to;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (xOf(row.line, middle, font) <= x) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

/** The line numbers beside the rows, the caret's own in the text's colour. */
export function paintNumbers(
  surface: PaintSurface,
  picture: CodePicture,
  right: number,
  carets: ReadonlySet<number>
): void {
  const { font, rowHeight, firstRow, lastRow, document } = picture;
  const style: PaintTextStyle = { fontFamily: font.family, fontSize: font.size, align: 'right' };
  const baseline = baselineIn(rowHeight, font.size);
  eachRow(document, firstRow, lastRow, rowHeight, (row, index) => {
    if (row.from === 0) {
      surface.fillColor(carets.has(index) ? 'controlForeground' : 'textMuted');
      surface.text(String(index + 1), right, row.y + baseline, style);
    }
  });
}
