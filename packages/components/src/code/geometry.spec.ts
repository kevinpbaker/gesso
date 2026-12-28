import { describe, expect, it } from 'vitest';

import { CodeLine } from './document';
import { columnAt, drawnPieces, xOf, type CodeFont } from './geometry';

/** Ten pixels a character, and fifteen for one the font does not have: no whole number of columns, as a fallback font's is not. */
function font(over: Partial<CodeFont> = {}): CodeFont {
  return {
    family: 'mono',
    size: 13,
    advance: 10,
    space: 10,
    tabSize: 4,
    width: text => [...text].reduce((sum, c) => sum + (/\p{M}/u.test(c) ? 0 : c.codePointAt(0)! > 127 ? 15 : 10), 0),
    ...over
  };
}

const pieces = (text: string, at = font()): [string, number, boolean][] => {
  const out: [string, number, boolean][] = [];
  drawnPieces(new CodeLine(text), 0, text.length, at, (...piece) => out.push(piece));
  return out;
};

describe('where characters are drawn', () => {
  it('puts plain code on the grid without measuring it', () => {
    const line = new CodeLine('const a');
    const counted = font({
      width: () => {
        throw new Error('measured');
      }
    });
    expect(xOf(line, 5, counted)).toBe(50);
    expect(columnAt(line, 52, counted)).toBe(5);
    expect(columnAt(line, 56, counted)).toBe(6);
    expect(columnAt(line, 9999, counted)).toBe(7);
    expect(columnAt(line, -5, counted)).toBe(0);
  });

  it('measures what is not on the grid, and goes on from its end', () => {
    expect(pieces('a日本b')).toEqual([
      ['a', 0, true],
      ['日本', 10, false],
      ['b', 40, true]
    ]);
    const line = new CodeLine('a日本b');
    expect([0, 1, 2, 3, 4].map(column => xOf(line, column, font()))).toEqual([0, 10, 25, 40, 50]);
    expect(columnAt(line, 20, font())).toBe(2);
  });

  it('runs a tab to its stop, and halves it for the pointer', () => {
    const line = new CodeLine('a\tb');
    expect(xOf(line, 2, font())).toBe(40);
    expect(columnAt(line, 20, font())).toBe(1);
    expect(columnAt(line, 30, font())).toBe(2);
    expect(pieces('a\tb').map(([text]) => text)).toEqual(['a', 'b']);
  });

  it('draws a letter with the mark on it, and an emoji whole', () => {
    expect(pieces('ae\u0301b')).toEqual([
      ['a', 0, true],
      ['e\u0301', 10, false],
      ['b', 20, true]
    ]);
    expect(columnAt(new CodeLine('🙂a'), 14, font())).toBe(2);
  });

  it('measures everything in a font whose characters are not one width', () => {
    expect(pieces('ab', font({ advance: 0 }))).toEqual([['ab', 0, false]]);
  });

  it('measures from the start of a row that wraps', () => {
    const line = new CodeLine('aaaa bbbb');
    expect(columnAt(line, 20, font(), 5)).toBe(7);
    expect(columnAt(line, 999, font(), 0, 4)).toBe(4);
  });
});
