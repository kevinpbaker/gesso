/**
 * Columns: how wide a line is in characters of a monospace font, and
 * where it wraps.
 *
 * Counted rather than measured. A file of a hundred thousand lines needs
 * its widest line for the scroll bar and, with wrapping on, the height
 * of every line before the one on screen; asking the font for each would
 * take seconds. A character is one column, one of East Asian width or an
 * emoji is two, a combining mark is none and a tab runs to the next
 * stop. What is drawn is measured (`geometry.ts`), so a font whose wide
 * characters are not quite two columns moves where a line wraps by a
 * little and never where the caret is.
 */

/** Marks, joiners and variation selectors: drawn on the character before them. */
const NO_WIDTH = /^(?:\p{Mn}|\p{Me}|[\u200b-\u200d]|[\ufe00-\ufe0f])$/u;

/** Characters two columns wide: East Asian wide and full width forms, and emoji. */
export function isWide(code: number): boolean {
  return (
    code >= 0x1100 &&
    (code <= 0x115f ||
      (code >= 0x2e80 && code <= 0x303e) ||
      (code >= 0x3041 && code <= 0x33ff) ||
      (code >= 0x3400 && code <= 0x4dbf) ||
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0xa000 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff) ||
      (code >= 0x20000 && code <= 0x3fffd))
  );
}

/** How many columns the character `code` takes when it starts at `column`. */
export function columnsOf(code: number, column: number, tabSize: number): number {
  if (code === 9) {
    return tabSize - (column % tabSize);
  }
  if (code < 0x300) {
    return 1;
  }
  return isWide(code) ? 2 : NO_WIDTH.test(String.fromCodePoint(code)) ? 0 : 1;
}

/** A line's width in columns. */
export function widthInColumns(text: string, tabSize: number): number {
  let column = 0;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit !== 9 && unit < 0x300) {
      column++;
      continue;
    }
    const code = text.codePointAt(i)!;
    column += columnsOf(code, column, tabSize);
    if (code > 0xffff) {
      i++;
    }
  }
  return column;
}

const NO_BREAKS: readonly number[] = Object.freeze([]);

/**
 * Where a line breaks to fit `width` columns: the offsets its second and
 * later rows start at, none when it fits. After the last blank that
 * fits, or between two characters when there is none, as an editor
 * breaks a long string rather than let it run off the side.
 *
 * `known` is the line's width in columns when the caller has it, so the
 * lines that fit, which are nearly all of them, cost nothing.
 */
export function wrapBreaks(
  text: string,
  width: number,
  tabSize: number,
  known = widthInColumns(text, tabSize)
): readonly number[] {
  if (known <= width || width < 1) {
    return NO_BREAKS;
  }
  const breaks: number[] = [];
  let row = 0;
  /** Just after the last blank on this row, and the column there. */
  let blank = 0;
  let column = 0;
  let columnAtRow = 0;
  let columnAtBlank = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i)!;
    const wide = columnsOf(code, column, tabSize);
    // A blank hangs past the edge, so that no row starts with the space between two words.
    while (code !== 32 && code !== 9 && wide > 0 && column + wide - columnAtRow > width && i > row) {
      if (blank > row) {
        row = blank;
        columnAtRow = columnAtBlank;
      } else {
        row = i;
        columnAtRow = column;
      }
      breaks.push(row);
    }
    column += wide;
    if (code === 32 || code === 9) {
      blank = i + 1;
      columnAtBlank = column;
    }
    if (code > 0xffff) {
      i++;
    }
  }
  return breaks;
}
