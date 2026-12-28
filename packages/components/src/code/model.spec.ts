import { describe, expect, it, vi } from 'vitest';

import { typescriptLanguage } from './language';
import { CodeModel, type ModelChange, type ModelOptions } from './model';
import { mapOffset, wordAt, wordEnd, wordStart } from './selection';

/**
 * A model from text with its carets written in: `|` a caret, `[` and `]`
 * the ends of a selection whose caret is at its end. The last one is the
 * main one.
 */
function model(marked: string, options: Partial<ModelOptions> = {}): CodeModel {
  const { text, all } = parse(marked);
  const made = new CodeModel(
    text,
    {
      indent: '  ',
      language: typescriptLanguage,
      readOnly: false,
      page: 3,
      xOf: (_, column) => column,
      columnAt: (line, _, x) => Math.min(x, made.document.line(line).text.length),
      ...options
    },
    undefined,
    () => clock.now
  );
  made.select(all);
  return made;
}
const clock = { now: 0 };

function parse(marked: string): { text: string; all: { anchor: number; head: number }[] } {
  const all: { anchor: number; head: number }[] = [];
  let text = '';
  let anchor = 0;
  for (const c of marked) {
    if (c === '|') all.push({ anchor: text.length, head: text.length });
    else if (c === '⟦') anchor = text.length;
    else if (c === '⟧') all.push({ anchor, head: text.length });
    else text += c;
  }
  return { text, all };
}

/** The model's text with its carets written in the same way. */
function shown(made: CodeModel): string {
  const { text } = made.document;
  const marks: [number, string][] = made.selections.all.flatMap(({ anchor, head }): [number, string][] =>
    anchor === head
      ? [[anchor, '|']]
      : [
          [Math.min(anchor, head), '⟦'],
          [Math.max(anchor, head), '⟧']
        ]
  );
  let out = '';
  let at = 0;
  for (const [offset, mark] of marks) {
    out += text.slice(at, offset) + mark;
    at = offset;
  }
  return out + text.slice(at);
}

/** What is there after doing something to what was there. */
function after(marked: string, act: (made: CodeModel) => unknown, options?: Partial<ModelOptions>): string {
  const made = model(marked, options);
  act(made);
  return shown(made);
}

describe('words', () => {
  it('are an editor’s: a name is one, and a mark is one', () => {
    const text = 'foo.bar_baz($a)  x';
    expect([0, 3, 4, 11, 12, 14, 15].map(at => wordEnd(text, at))).toEqual([3, 4, 11, 12, 14, 15, 18]);
    expect([18, 17, 14, 11].map(at => wordStart(text, at))).toEqual([17, 14, 12, 4]);
    expect(wordAt(text, 5)).toEqual({ start: 4, end: 11 });
    // At its end the name is what is meant, not the bracket.
    expect(wordAt(text, 11)).toEqual({ start: 4, end: 11 });
    expect(wordAt('', 0)).toEqual({ start: 0, end: 0 });
  });

  it('never land inside a character', () => {
    expect(wordEnd('🙂🙂 a', 0)).toBe(4);
    expect(wordStart('a 🙂🙂', 6)).toBe(2);
  });

  it('are the language’s own in Japanese, which puts no blanks between them', () => {
    const text = '東京都に行く';
    expect(wordEnd(text, 0)).toBeLessThan(text.length);
    expect(wordEnd(text, 0)).toBeGreaterThan(0);
  });
});

describe('mapOffset', () => {
  it('carries a place through what changes about it', () => {
    const changes = [
      { from: 2, to: 4, insert: 'abc' },
      { from: 8, to: 8, insert: '!' }
    ];
    expect([0, 2, 3, 4, 5, 8, 9].map(at => mapOffset(at, changes))).toEqual([0, 2, 5, 5, 6, 10, 11]);
    expect(mapOffset(8, changes, true)).toBe(9);
  });
});

describe('CodeModel', () => {
  describe('moving', () => {
    it('goes by character, and lands on the side of a selection it points to', () => {
      expect(after('a|b', it => it.move('character', 1, false))).toBe('ab|');
      expect(after('a⟦bc⟧d', it => it.move('character', -1, false))).toBe('a|bcd');
      expect(after('a⟦bc⟧d', it => it.move('character', 1, false))).toBe('abc|d');
      expect(after('a\n|b', it => it.move('character', -1, false))).toBe('a|\nb');
      expect(after('👨‍👩‍👧|', it => it.move('character', -1, false))).toBe('|👨‍👩‍👧');
    });

    it('goes home to the first letter, then the first column', () => {
      expect(after('  ab|', it => it.move('line', -1, false))).toBe('  |ab');
      expect(after('  |ab', it => it.move('line', -1, false))).toBe('|  ab');
      expect(after('|  ab', it => it.move('line', -1, false))).toBe('  |ab');
    });

    it('keeps its place across short lines', () => {
      const made = model('abcd|\na\nabcdef');
      made.move('row', 1, false);
      expect(shown(made)).toBe('abcd\na|\nabcdef');
      made.move('row', 1, false);
      expect(shown(made)).toBe('abcd\na\nabcd|ef');
      made.move('row', 1, false);
      expect(shown(made)).toBe('abcd\na\nabcdef|');
      made.move('page', -1, true);
      expect(shown(made)).toBe('⟦abcd\na\nabcdef⟧');
    });

    it('goes by the rows a line wraps to', () => {
      const made = model('|aaa bbb ccc', {
        columnAt: (_, part, x) => part * 4 + Math.min(x, 3),
        xOf: (_, c, p) => c - p * 4
      });
      made.document.setLayout(4, 2);
      made.move('character', 1, false);
      made.move('row', 1, false);
      expect(shown(made)).toBe('aaa b|bb ccc');
      made.move('line', 1, false);
      expect(shown(made)).toBe('aaa bbb| ccc');
      made.move('line', -1, false);
      expect(shown(made)).toBe('aaa |bbb ccc');
    });

    it('joins carets that meet', () => {
      expect(after('a|b|c', it => it.move('line', 1, false))).toBe('abc|');
    });
  });

  describe('several carets', () => {
    it('types, deletes and undoes at every one', () => {
      const made = model('a|\nb|\nc|');
      made.insert('x');
      expect(shown(made)).toBe('ax|\nbx|\ncx|');
      made.delete('character', -1);
      expect(shown(made)).toBe('a|\nb|\nc|');
      made.undo();
      made.undo();
      expect(shown(made)).toBe('a|\nb|\nc|');
      expect(made.canUndo).toBe(false);
    });

    it('grows from the edge it is grown at', () => {
      const made = model('ab|\nab\nab');
      made.addCaret(1);
      made.addCaret(1);
      expect(shown(made)).toBe('ab|\nab|\nab|');
      made.addCaret(1);
      expect(made.selections.all).toHaveLength(3);
      expect(made.simplify()).toBe(true);
      expect(shown(made)).toBe('ab\nab\nab|');
      expect(made.simplify()).toBe(false);
    });

    it('finds the next place a word stands, from the top after the last', () => {
      const made = model('ab ab a|b');
      made.selectNext();
      expect(shown(made)).toBe('ab ab ⟦ab⟧');
      made.selectNext();
      made.selectNext();
      expect(shown(made)).toBe('⟦ab⟧ ⟦ab⟧ ⟦ab⟧');
      made.selectNext();
      expect(made.selections.all).toHaveLength(3);
    });

    it('deletes by word where two reach into each other', () => {
      expect(after('abc|d|', it => it.delete('word', -1))).toBe('|');
    });

    it('gives each a line of what is pasted when there are as many', () => {
      expect(after('|\n|', it => it.paste('a\r\nb'))).toBe('a|\nb|');
      expect(after('|\n|', it => it.paste('a'))).toBe('a|\na|');
    });

    it('copies each, a line apart', () => {
      expect(model('⟦a⟧b⟦c⟧').copyText()).toBe('a\nc');
      expect(model('a|b\nc|').copyText()).toBe('ab\nc\n');
    });
  });

  describe('deleting', () => {
    it('goes back a step of indentation at once, to the step before', () => {
      expect(after('    |a', it => it.delete('character', -1))).toBe('  |a');
      expect(after('   |a', it => it.delete('character', -1))).toBe('  |a');
      expect(after(' a |b', it => it.delete('character', -1))).toBe(' a|b');
      expect(after('\t|a', it => it.delete('character', -1), { indent: '\t' })).toBe('|a');
    });

    it('takes a line to its edge, and the break when it is there', () => {
      expect(after('ab|c', it => it.delete('line', -1))).toBe('|c');
      expect(after('ab|c\nd', it => it.delete('line', 1))).toBe('ab|\nd');
      expect(after('ab|\nd', it => it.delete('line', 1))).toBe('ab|d');
    });

    it('takes whole lines, the last one too', () => {
      expect(after('a\nb|\nc', it => it.deleteLines())).toBe('a\n|c');
      expect(after('a\nb|', it => it.deleteLines())).toBe('a|');
      expect(after('a|', it => it.deleteLines())).toBe('|');
      expect(after('⟦a\n⟧b', it => it.deleteLines())).toBe('|b');
    });
  });

  describe('lines', () => {
    it('starts one as deep as the last, and deeper after a bracket', () => {
      expect(after('  a|', it => it.newline())).toBe('  a\n  |');
      expect(after('f(|)', it => it.newline())).toBe('f(\n  |\n)');
      expect(after('{ |a }', it => it.newline())).toBe('{ \n  |a }');
    });

    it('takes a closing bracket back to its opening line', () => {
      expect(after('  {\n    a\n    |', it => it.insert('}'))).toBe('  {\n    a\n  }|');
      // With no opening one it is a character like any other.
      expect(after('    |', it => it.insert('}'))).toBe('    }|');
    });

    it('goes in to the next stop, or takes the lines in', () => {
      expect(after('a|', it => it.indent())).toBe('a |');
      expect(after('⟦a\n\nb⟧', it => it.indent())).toBe('⟦  a\n\n  b⟧');
      expect(after('⟦   a\n\tb⟧', it => it.outdent())).toBe('⟦ a\nb⟧');
    });

    it('goes in at every caret by what is before that one, and back', () => {
      const cases: [string, string][] = [
        ['a| = 1\nbb| = 2\nccc| = 3', 'a | = 1\nbb  | = 2\nccc | = 3'],
        ['a|\nb|', 'a |\nb |'],
        ['a|b|c|', 'a |b |c |'],
        ['⟦abc⟧d|\n|', '  |d |\n  |']
      ];
      for (const [from, to] of cases) {
        const made = model(from);
        made.indent();
        expect(shown(made)).toBe(to);
        made.insert('X');
        made.undo();
        made.undo();
        expect(shown(made)).toBe(from);
        expect(made.canUndo).toBe(false);
        made.redo();
        expect(shown(made)).toBe(to);
      }
    });

    it('comments at one column, past blank lines, and back', () => {
      const made = model('⟦  a\n\n    b⟧');
      made.toggleComment();
      expect(shown(made)).toBe('⟦  // a\n\n  //   b⟧');
      made.toggleComment();
      expect(shown(made)).toBe('⟦  a\n\n    b⟧');
    });

    it('moves past its neighbours, not past the ends', () => {
      expect(after('a\n⟦b\nc⟧\nd', it => it.moveLines(-1))).toBe('⟦b\nc⟧\na\nd');
      expect(after('a|\nb', it => it.moveLines(1))).toBe('b\na|');
      expect(after('a|\nb', it => it.moveLines(-1))).toBe('a|\nb');
      expect(after('a|\nb\nc|\nd', it => it.moveLines(1))).toBe('b\na|\nd\nc|');
    });

    it('copies below and goes there, or above and stays above', () => {
      expect(after('a|\nb', it => it.copyLines(1))).toBe('a\na|\nb');
      expect(after('a|\nb', it => it.copyLines(-1))).toBe('a|\na\nb');
    });
  });

  describe('undo', () => {
    it('takes a run of typing as one step, until a pause or a move ends it', () => {
      const made = model('|');
      made.insert('a');
      made.insert('b');
      clock.now += 5000;
      made.insert('c');
      made.undo();
      expect(shown(made)).toBe('ab|');
      made.redo();
      made.move('character', -1, false);
      made.insert('d');
      made.undo();
      expect(shown(made)).toBe('ab|c');
      made.undo();
      made.undo();
      expect(shown(made)).toBe('|');
    });

    it('forgets what was undone once something else is typed', () => {
      const made = model('|');
      made.insert('a');
      made.undo();
      expect(made.canRedo).toBe(true);
      made.insert('b');
      expect(made.canRedo).toBe(false);
    });

    it('brings back any run of edits exactly', () => {
      const made = model('fn(|) {\n  a\n}\n|');
      const before = made.document.text;
      const steps = [
        () => made.insert('x'),
        () => made.newline(),
        () => made.indent(),
        () => made.copyLines(1),
        () => made.toggleComment(),
        () => made.moveLines(-1),
        () => made.delete('word', -1),
        () => made.paste('p\nq'),
        () => made.cut(),
        () => made.selectAll(),
        () => made.insert('all')
      ];
      const texts = [before];
      for (const step of steps) {
        step();
        if (made.document.text !== texts[texts.length - 1]) {
          texts.push(made.document.text);
        }
      }
      for (let i = texts.length - 2; i >= 0; i--) {
        made.undo();
        expect(made.document.text).toBe(texts[i]);
      }
      expect(made.canUndo).toBe(false);
      for (let i = 1; i < texts.length; i++) {
        made.redo();
        expect(made.document.text).toBe(texts[i]);
      }
    });
  });

  describe('text whose lines are broken another way', () => {
    it('is put in as lines, and taken out again whole', () => {
      const made = model('|keep1\nkeep2');
      made.edit([{ from: 0, to: 0, insert: 'a\r\nb\r\nc\r\n' }]);
      expect(shown(made)).toBe('a\nb\nc\n|keep1\nkeep2');
      made.undo();
      expect(shown(made)).toBe('|keep1\nkeep2');
      made.redo();
      expect(shown(made)).toBe('a\nb\nc\n|keep1\nkeep2');
    });

    it('is so in several changes at once, and in a file that has them itself', () => {
      const made = model('one\r\ntwo\r\nthree');
      made.select([{ anchor: 4, head: 7 }]);
      made.edit([
        { from: 0, to: 3, insert: '1\r\n1' },
        { from: 8, to: 13, insert: '\r3\r\n' }
      ]);
      expect(made.document.text).toBe('1\r\n1\r\ntwo\r\n\r\n3\r\n');
      expect(made.document.slice(made.main.anchor, made.main.head)).toBe('two');
      made.undo();
      expect(made.document.text).toBe('one\r\ntwo\r\nthree');
    });
  });

  it('takes any run of edits back to the start, and makes it again, whatever is put in', () => {
    const PIECES = [
      'a',
      ' ',
      '  ',
      '\n',
      '\n  ',
      '\t',
      '\r\n',
      '\r',
      '\u{1F44D}\u{1F3FD}',
      'e\u0301',
      '(',
      ')',
      '{\r\n',
      '\u4e2d'
    ];
    PIECES.push('\r\n\r\n', '    ', 'foo\r\nbar\r\n', '');
    // A small generator with a fixed seed, so a failure is the same failure again.
    let seed = 5;
    const next = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
    const some = (most: number): string =>
      Array.from({ length: next(most) }, () => PIECES[next(PIECES.length)]).join('');
    const asLines = (text: string): string => text.replace(/\r\n?/g, '\n');
    for (let round = 0; round < 400; round++) {
      const made = new CodeModel(
        some(30),
        {
          indent: next(4) === 0 ? '\t' : '  ',
          language: typescriptLanguage,
          readOnly: false,
          page: 3,
          xOf: (_, column) => column,
          columnAt: (line, _, x) => Math.min(x, made.document.line(line).text.length)
        },
        undefined,
        () => clock.now
      );
      const text = (): string => made.document.slice(0, made.document.length);
      const start = text();
      const { eol } = made.document;
      const place = (): { anchor: number; head: number } => {
        const from = next(made.document.length + 1);
        return { anchor: from, head: next(2) === 0 ? from : Math.min(made.document.length, from + next(9)) };
      };
      const steps: (() => unknown)[] = [
        () => made.select(Array.from({ length: 1 + next(4) }, place)),
        () => made.select(Array.from({ length: 1 + next(4) }, place)),
        () => made.insert(some(3)),
        () => made.paste(some(5)),
        () => made.newline(),
        () => made.delete((['character', 'word', 'line'] as const)[next(3)], next(2) === 0 ? 1 : -1),
        () => made.indent(),
        () => made.indent(),
        () => made.outdent(),
        () => made.toggleComment(),
        () => made.moveLines(next(2) === 0 ? 1 : -1),
        () => made.copyLines(next(2) === 0 ? 1 : -1),
        () => made.deleteLines(),
        () => made.cut(),
        () => made.fold(),
        () => made.addCaret(next(2) === 0 ? 1 : -1),
        () => made.selectNext(),
        () => made.undo(),
        () => made.redo(),
        () => {
          made.compose('n');
          made.compose('ni');
          if (next(3) === 0) {
            made.insert(some(3));
          }
          made.commit(next(3) === 0 ? '' : '\u306b');
        },
        () => {
          // Two changes apart from each other, checked against the same made to a string.
          const from = text();
          const [a, b, c, d] = Array.from({ length: 4 }, () => next(from.length + 1)).sort((x, y) => x - y);
          const [first, second] = [some(4), some(4)];
          made.edit([
            { from: a, to: b, insert: first },
            { from: c, to: d, insert: second }
          ]);
          expect(text()).toBe(from.slice(0, a) + asLines(first) + from.slice(b, c) + asLines(second) + from.slice(d));
        }
      ];
      for (let count = 0; count < 25; count++) {
        clock.now += next(2000);
        const before = text();
        const step = next(steps.length);
        steps[step]();
        const after = text();
        const told = `round ${round}, step ${count} (${step}) from ${JSON.stringify(before)}`;
        for (const { anchor, head } of made.selections.all) {
          expect(Math.min(anchor, head), told).toBeGreaterThanOrEqual(0);
          expect(Math.max(anchor, head), told).toBeLessThanOrEqual(after.length);
        }
        if (made.canUndo) {
          made.undo();
          made.redo();
          expect(text(), told).toBe(after);
        }
      }
      while (made.redo());
      const seen = [text()];
      while (made.undo()) {
        seen.unshift(text());
      }
      expect(seen[0], `round ${round}`).toBe(start);
      for (const expected of seen.slice(1)) {
        made.redo();
        expect(text(), `round ${round}`).toBe(expected);
      }
      expect(made.document.text).toBe(text().replaceAll('\n', eol));
    }
  });

  describe('composing', () => {
    it('is at every caret, and one step when it is done', () => {
      const made = model('a|\nb|');
      made.compose('に');
      made.compose('にほ', 1);
      expect(shown(made)).toBe('aに|ほ\nbに|ほ');
      expect(made.composing).toEqual([
        { anchor: 1, head: 3 },
        { anchor: 5, head: 7 }
      ]);
      made.commit('日本');
      expect(shown(made)).toBe('a日本|\nb日本|');
      expect(made.composing).toEqual([]);
      made.undo();
      expect(shown(made)).toBe('a|\nb|');
      expect(made.canUndo).toBe(false);
    });

    it('is kept when something else is done over it', () => {
      const made = model('|');
      made.compose('に');
      made.newline();
      expect(shown(made)).toBe('に\n|');
    });
  });

  it('finds the bracket that pairs with the one at the caret', () => {
    expect(model('a(b[c]|)').bracketPair()).toEqual([1, 6]);
    expect(model('|(\n(a)\n)').bracketPair()).toEqual([0, 6]);
    expect(model('(|').bracketPair()).toBeNull();
    expect(model('a|b').bracketPair()).toBeNull();
  });

  it('changes nothing when it is read only', () => {
    const changed = vi.fn<(change: ModelChange) => void>();
    const made = new CodeModel(
      'a',
      { indent: '  ', language: null, readOnly: true, page: 1, xOf: () => 0, columnAt: () => 0 },
      changed
    );
    made.insert('b');
    made.newline();
    made.compose('c');
    made.undo();
    expect(made.document.text).toBe('a');
    expect(changed).not.toHaveBeenCalled();
  });
});
