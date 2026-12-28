import { describe, expect, it } from 'vitest';

import { CodeDocument } from './document';
import { CodeModel } from './model';

const CODE = [
  'function a() {', // 0
  '  if (b) {', // 1
  '    c();', // 2
  '', // 3
  '    d();', // 4
  '  }', // 5
  '  e();', // 6
  '}', // 7
  '', // 8
  'function f() {', // 9
  '  g();', // 10
  '}' // 11
].join('\n');

/** The lines in view, by number. */
const inView = (document: CodeDocument): number[] =>
  Array.from({ length: document.rowCount }, (_, row) => document.lineAtRow(row).line);

const all = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

describe('folding a document', () => {
  it('goes by how far in lines start, and leaves the blank ones after a block', () => {
    const document = new CodeDocument(`${CODE}\n\n\nlast`);
    expect(all(15).filter(line => document.foldable(line))).toEqual([0, 1, 9]);
    expect([0, 1, 9, 6].map(line => document.foldEnd(line))).toEqual([6, 4, 10, 6]);
    expect([1, 2, 3, 6, 7, 10, 8].map(line => document.foldAround(line))).toEqual([0, 1, 1, 0, -1, 9, -1]);
  });

  it('counts a tab to its stop', () => {
    const document = new CodeDocument('a\n\tb\n    c\n  \td', 4);
    expect(document.foldEnd(0)).toBe(3);
    expect(document.foldable(1)).toBe(false);
  });

  it('takes rows out, and knows which line is on each that is left', () => {
    const document = new CodeDocument(CODE);
    expect(document.fold(0)).toBe(true);
    expect(document.fold(0)).toBe(false);
    expect(document.fold(2)).toBe(false);
    expect(inView(document)).toEqual([0, 7, 8, 9, 10, 11]);
    expect([0, 3, 6, 7, 11].map(line => document.rowOfLine(line))).toEqual([0, 0, 0, 1, 5]);
    expect(document.shownLine(4)).toBe(0);
    const seen: [number, number][] = [];
    document.eachShown(0, (_, index, offset) => void seen.push([index, offset]));
    expect(seen).toEqual(inView(document).map(line => [line, document.offsetOfLine(line)]));
  });

  it('keeps a fold inside another as it was when the outer one opens', () => {
    const document = new CodeDocument(CODE);
    document.fold(1);
    document.fold(0);
    expect(document.folds()).toEqual([
      { line: 0, count: 6 },
      { line: 1, count: 3 }
    ]);
    document.unfold(0);
    expect(inView(document)).toEqual([0, 1, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('folds and opens everything', () => {
    const document = new CodeDocument(CODE);
    expect(document.foldAll()).toBe(true);
    expect(document.foldAll()).toBe(false);
    expect(inView(document)).toEqual([0, 7, 8, 9, 11]);
    expect(document.folds().map(({ line }) => line)).toEqual([0, 1, 9]);
    expect(document.unfoldAll()).toBe(true);
    expect(inView(document)).toEqual(all(12));
    expect(document.unfoldAll()).toBe(false);
  });

  it('counts the rows of lines that wrap', () => {
    const document = new CodeDocument('aaa bbb ccc\n  ddd eee\nfff ggg');
    document.setLayout(4, 2);
    const rows = document.rowCount;
    document.fold(0);
    expect(document.rowCount).toBeLessThan(rows);
    expect(document.lineAtRow(2)).toEqual({ line: 0, part: 2 });
    expect(document.lineAtRow(3)).toEqual({ line: 2, part: 0 });
    // One folded away is on the last row of the line it is behind, where the mark is.
    expect(document.rowOfLine(1)).toBe(2);
  });

  it('stays folded through an edit to its line and to what is about it, and opens for one across its edge', () => {
    const edits: [string, (document: CodeDocument) => void, number[]][] = [
      ['its own line', it => it.replace(9, 10, 'name'), [0, 6]],
      ['a line above it', it => it.replace(0, 0, 'x\ny\n'), [2, 6]],
      ['a line below it', it => it.replace(it.offsetOfLine(8), it.offsetOfLine(8), 'x\n'), [0, 6]],
      ['inside it, on one line', it => it.replace(it.offset(2, 4), it.offset(2, 5), 'ccc'), [0, 6]],
      ['its line broken', it => it.replace(it.offset(0, 14), it.offset(0, 14), '\n'), []],
      ['a line put in it', it => it.replace(it.offsetOfLine(2), it.offsetOfLine(2), 'x\n'), []],
      ['its last line joined to the next', it => it.replace(it.offset(6, 6), it.offsetOfLine(7), ''), []]
    ];
    for (const [what, edit, left] of edits) {
      const document = new CodeDocument(CODE);
      document.fold(0);
      edit(document);
      expect([what, document.folds().flatMap(({ line, count }) => [line, count])]).toEqual([what, left]);
      expect(document.rowCount, what).toBe(document.lineCount - (left[1] ?? 0));
    }
  });

  it('is in step with its folds after any run of edits', () => {
    let seed = 7;
    const random = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    const document = new CodeDocument(Array.from({ length: 150 }, () => CODE).join('\n'));
    for (let turn = 0; turn < 1500; turn++) {
      const line = random(document.lineCount);
      switch (random(6)) {
        case 0:
          document.unfold(line);
          break;
        case 1:
        case 2:
          document.fold(line);
          break;
        case 3:
          if (random(40) === 0) document.foldAll();
          break;
        default: {
          const from = document.offset(line, random(12));
          const to = Math.min(document.length, from + random(3) * random(20));
          document.replace(from, to, ['', 'x', '\n', '  y\n', 'function z() {\n  1;\n}\n'][random(5)]);
        }
      }
      // What is hidden is what the folds hold, and the rows are the rest.
      let end = -1;
      let rows = 0;
      document.each(0, document.lineCount, (held, index) => {
        if (held.hidden !== index <= end) {
          throw new Error(`line ${index} is ${held.hidden ? '' : 'not '}hidden, after turn ${turn}`);
        }
        if (!held.hidden) {
          if (turn % 100 === 0) {
            expect(document.lineAtRow(rows).line).toBe(index);
          }
          rows++;
        }
        end = Math.max(end, index + held.folded);
      });
      expect(end).toBeLessThan(document.lineCount);
      expect(document.rowCount).toBe(rows);
    }
  });
});

describe('a caret and folds', () => {
  function model(text: string, line: number, column = 0): CodeModel {
    const made: CodeModel = new CodeModel(text, {
      indent: '  ',
      language: null,
      readOnly: false,
      page: 3,
      xOf: (_, at) => at,
      columnAt: (at, _, x) => Math.min(x, made.document.line(at).text.length)
    });
    const at = made.document.offset(line, column);
    made.select([{ anchor: at, head: at }]);
    return made;
  }
  const where = (made: CodeModel): [number, number] => {
    const { line, column } = made.document.position(made.main.head);
    return [line, column];
  };

  it('folds the block the caret is in, then the one about it, and goes to the line that is left', () => {
    const made = model(CODE, 2, 4);
    expect(made.fold()).toBe(true);
    expect(where(made)).toEqual([1, 10]);
    expect(made.fold()).toBe(true);
    expect(where(made)).toEqual([0, 14]);
    expect(made.fold()).toBe(false);
    expect(made.unfold()).toBe(true);
    expect(inView(made.document)).toEqual([0, 1, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('steps over a fold, either way and by any key', () => {
    const made = model(CODE, 0, 14);
    made.setFolded(0, true);
    made.move('character', 1, false);
    expect(where(made)).toEqual([7, 0]);
    made.move('character', -1, false);
    expect(where(made)).toEqual([0, 14]);
    made.move('row', 1, false);
    expect(where(made)).toEqual([7, 1]);
    made.move('row', -1, false);
    expect(where(made)).toEqual([0, 14]);
  });

  it('stays in view at the end of a file that ends in a fold', () => {
    const made = model('a\n  b\n  c', 0);
    made.fold();
    made.move('document', 1, false);
    expect(where(made)).toEqual([0, 1]);
    made.move('character', 1, false);
    expect(where(made)).toEqual([0, 1]);
    made.selectAll();
    expect(made.document.folds()).toHaveLength(1);
    expect(made.copyText()).toBe('a\n  b\n  c');
  });

  it('opens the folds an application, a find or an undo puts it in', () => {
    const made = model(CODE, 2, 4);
    made.insert('x');
    made.foldAll();
    const { lineCount } = made.document;
    made.undo();
    expect(made.document.folds()).toEqual([{ line: 9, count: 1 }]);
    expect(where(made)).toEqual([2, 4]);
    expect(made.document.lineCount).toBe(lineCount);
  });

  it('copies, cuts, comments out and selects a folded block whole', () => {
    const folded = (): CodeModel => {
      const made = model(CODE, 9);
      made.fold();
      return made;
    };
    expect(folded().copyText()).toBe('function f() {\n  g();\n');
    const cut = folded();
    cut.cut();
    expect(cut.document.text.endsWith('\n}')).toBe(true);
    expect(cut.document.lineCount).toBe(10);
    const { document } = folded();
    const line = folded().lineAt(document.offsetOfLine(9));
    expect(document.slice(line.anchor, line.head)).toBe('function f() {\n  g();\n');
  });

  it('moves a folded block whole, and past one whole, and leaves both folded', () => {
    const made = model('a\n  1\nb\n  2\nc', 2);
    made.document.foldAll();
    made.moveLines(-1);
    expect(made.document.text).toBe('b\n  2\na\n  1\nc');
    expect(made.document.folds().map(({ line }) => line)).toEqual([0, 2]);
    expect(where(made)).toEqual([0, 0]);
    expect(made.moveLines(-1)).toBe(false);
    made.moveLines(1);
    expect(made.document.text).toBe('a\n  1\nb\n  2\nc');
    expect(made.document.folds().map(({ line }) => line)).toEqual([0, 2]);
  });

  it('takes one character back at the start of the line after a fold, and not the fold', () => {
    const made = model(CODE, 7);
    made.setFolded(0, true);
    made.delete('character', -1);
    expect(made.document.line(6).text).toBe('  e();}');
    expect(made.document.folds()).toEqual([]);
  });
});

describe('a whole line', () => {
  it('is selected at the end of a file too', () => {
    const made = new CodeModel('a\nlast', {
      indent: '  ',
      language: null,
      readOnly: false,
      page: 3,
      xOf: (_, at) => at,
      columnAt: (_, __, x) => x
    });
    expect(made.lineAt(4)).toEqual({ anchor: 2, head: 6 });
  });
});
