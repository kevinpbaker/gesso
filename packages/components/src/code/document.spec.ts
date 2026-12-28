import { describe, expect, it } from 'vitest';

import { widthInColumns, wrapBreaks } from './columns';
import { CodeDocument } from './document';

const textOf = (rows: readonly number[], text: string): string[] =>
  [0, ...rows].map((from, i, all) => text.slice(from, all[i + 1]));

/** The same numbers every run: a failure here has to be one that can be run again. */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return below => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

describe('columns', () => {
  it('counts wide characters as two, marks as none and a tab to its stop', () => {
    expect(widthInColumns('abc', 4)).toBe(3);
    expect(widthInColumns('日本', 4)).toBe(4);
    expect(widthInColumns('🙂', 4)).toBe(2);
    expect(widthInColumns('e\u0301', 4)).toBe(1);
    expect(widthInColumns('a\tb', 4)).toBe(5);
    expect(widthInColumns('\t\t', 2)).toBe(4);
  });

  it('breaks after the last blank that fits, and lets the blank hang past the edge', () => {
    const text = 'one two three four';
    expect(textOf(wrapBreaks(text, 8, 2), text)).toEqual(['one two ', 'three ', 'four']);
    expect(textOf(wrapBreaks('aaaa bbbb', 4, 2), 'aaaa bbbb')).toEqual(['aaaa ', 'bbbb']);
  });

  it('breaks a word that is longer than the row, and never inside a character', () => {
    expect(textOf(wrapBreaks('aaaaaaa', 3, 2), 'aaaaaaa')).toEqual(['aaa', 'aaa', 'a']);
    expect(textOf(wrapBreaks('🙂🙂🙂', 3, 2), '🙂🙂🙂')).toEqual(['🙂', '🙂', '🙂']);
    // A row narrower than one character still ends.
    expect(textOf(wrapBreaks('日本', 1, 2), '日本')).toEqual(['日', '本']);
  });

  it('leaves a line that fits alone', () => {
    expect(wrapBreaks('abc', 3, 2)).toEqual([]);
  });
});

describe('CodeDocument', () => {
  it('is one empty line when it is empty', () => {
    const document = new CodeDocument('');
    expect([document.lineCount, document.length, document.text]).toEqual([1, 0, '']);
    expect(document.position(0)).toEqual({ line: 0, column: 0 });
  });

  it('finds the line of an offset and the offset of a line', () => {
    const document = new CodeDocument('ab\n\ncd');
    expect([0, 2, 3, 4, 6].map(at => document.position(at))).toEqual([
      { line: 0, column: 0 },
      { line: 0, column: 2 },
      { line: 1, column: 0 },
      { line: 2, column: 0 },
      { line: 2, column: 2 }
    ]);
    expect(document.offset(2, 1)).toBe(5);
    // Outside the text is the nearest place in it.
    expect(document.offset(9, 9)).toBe(6);
    expect(document.position(-4)).toEqual({ line: 0, column: 0 });
  });

  it('keeps the line breaks a file came with, and counts each as one', () => {
    const document = new CodeDocument('a\r\nb');
    expect(document.length).toBe(3);
    document.replace(3, 3, '\nc');
    expect(document.text).toBe('a\r\nb\r\nc');
    expect(document.slice(0, document.length)).toBe('a\nb\nc');
  });

  it('is what a string would be after any run of edits', () => {
    const next = numbers(7);
    const words = ['', 'x', 'some words', '\n', 'a\nb\n', '\t', '日本', `${'long line\n'.repeat(700)}`];
    // Enough lines for several leaves, so that edits split them, join them and cross from one to another.
    let plain = Array.from({ length: 3000 }, (_, i) => 'x'.repeat(i % 17)).join('\n');
    const document = new CodeDocument(plain);
    for (let i = 0; i < 400; i++) {
      const from = next(plain.length + 1);
      const to = Math.min(plain.length, from + next(next(10) === 0 ? 9000 : 40));
      const insert = words[next(next(20) === 0 ? words.length : words.length - 1)];
      expect(document.replace(from, to, insert)).toBe(plain.slice(from, to));
      plain = plain.slice(0, from) + insert + plain.slice(to);
      const at = next(plain.length + 1);
      const before = plain.slice(0, at);
      const line = before.split('\n').length - 1;
      expect(document.position(at)).toEqual({ line, column: at - (before.lastIndexOf('\n') + 1) });
      expect(document.offsetOfLine(line)).toBe(before.lastIndexOf('\n') + 1);
    }
    expect(document.text).toBe(plain);
    expect(document.length).toBe(plain.length);
    const lines = plain.split('\n');
    expect(document.lineCount).toBe(lines.length);
    expect(document.columns).toBe(Math.max(...lines.map(line => widthInColumns(line, 2))));
    document.setLayout(8, 2);
    expect(document.rowCount).toBe(lines.reduce((sum, line) => sum + 1 + wrapBreaks(line, 8, 2).length, 0));
  });

  it('goes between lines and the rows they wrap to', () => {
    const document = new CodeDocument('aaa bbb ccc\nd\neee fff');
    expect(document.setLayout(4, 2)).toBe(true);
    expect(document.setLayout(4, 2)).toBe(false);
    expect(document.rowCount).toBe(6);
    expect([0, 1, 2].map(line => document.rowOfLine(line))).toEqual([0, 3, 4]);
    expect(document.lineAtRow(2)).toEqual({ line: 0, part: 2 });
    expect(document.lineAtRow(5)).toEqual({ line: 2, part: 1 });
    document.replace(0, 4, '');
    expect(document.rowCount).toBe(5);
    document.setLayout(0, 2);
    expect(document.rowCount).toBe(3);
  });

  it('measures its tabs again when a tab becomes another width', () => {
    const document = new CodeDocument('\t\ta');
    expect(document.columns).toBe(5);
    document.setLayout(0, 8);
    expect(document.columns).toBe(17);
  });
});
