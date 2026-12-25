import { describe, expect, it, vi } from 'vitest';

import { CodeDocument } from './document';
import { CodeHighlighter } from './highlight';
import { CODE_TOKEN_KINDS, jsonLanguage, typescriptLanguage, type CodeLanguage } from './language';

/** What each line is coloured as, `text:kind`, with punctuation left out: what it is named for is seldom the point. */
function coloured(language: CodeLanguage, text: string): string[][] {
  const document = new CodeDocument(text);
  const highlighter = new CodeHighlighter(document, language, error => {
    throw error;
  });
  highlighter.advance(document.lineCount);
  const out: string[][] = [];
  document.each(0, document.lineCount, line => {
    const runs = highlighter.runsOf(line);
    const row: string[] = [];
    for (let i = 0; i < runs.length; i += 3) {
      const kind = CODE_TOKEN_KINDS[runs[i + 2]];
      if (kind !== 'punctuation') {
        row.push(`${line.text.slice(runs[i], runs[i + 1])}:${kind}`);
      }
    }
    out.push(row);
  });
  return out;
}

const ts = (text: string): string[] => coloured(typescriptLanguage, text).flat();

describe('typescript', () => {
  it('tells keywords, names, calls, types and values apart', () => {
    expect(ts('export const total = sum(items.length, 0x1f) as Total;')).toEqual([
      'export:keyword',
      'const:keyword',
      'sum:function',
      'length:property',
      '0x1f:number',
      'as:keyword',
      'Total:type'
    ]);
    expect(ts('return MAX_SIZE ?? undefined')).toEqual(['return:keyword', 'MAX_SIZE:constant', 'undefined:constant']);
  });

  it('knows a keyword used as a name', () => {
    expect(ts("{ type: 'a', of }")).toEqual(['type:property', "'a':string"]);
    expect(ts('type A = string')).toEqual(['type:keyword', 'A:type', 'string:type']);
    expect(ts('a.delete(b)')).toEqual(['delete:function']);
    expect(ts('ok ? yes : no')).toEqual([]);
  });

  it('tells a regular expression from a division', () => {
    expect(ts('a = /[/"]+/g.test(b)')).toEqual(['/[/"]+/g:string', 'test:function']);
    expect(ts('a / b / c')).toEqual([]);
    expect(ts('(a + b) / 2')).toEqual(['2:number']);
  });

  it('carries a comment and a template over lines, and code inside the template', () => {
    expect(coloured(typescriptLanguage, 'a /* one\n two */ 1')).toEqual([
      ['/* one:comment'],
      [' two */:comment', '1:number']
    ]);
    expect(coloured(typescriptLanguage, '`a ${b({ c: `d` })} e\nf` + 1')).toEqual([
      ['`:string', 'a :string', 'b:function', 'c:property', '`:string', 'd`:string', ' e:string'],
      ['f`:string', '1:number']
    ]);
    // The slash that opens a comment does not close it.
    expect(coloured(typescriptLanguage, '/*/ a\n*/ 1')[1]).toEqual(['*/:comment', '1:number']);
  });

  it('colours tags, the closing one after an expression too', () => {
    expect(ts('return <Box width="1">{a}</Box>')).toEqual([
      'return:keyword',
      'Box:tag',
      'width:property',
      '"1":string',
      'Box:tag'
    ]);
    expect(ts('a < b')).toEqual([]);
  });

  it('gets to the end of anything', () => {
    for (const text of ["'open", '"a\\', '`${', '/', '\\', '}}}', '\u{1f642}', '0x', '..', '</', '/*/']) {
      expect(() => ts(text)).not.toThrow();
    }
  });
});

describe('json', () => {
  it('tells keys from values, and marks what is not JSON', () => {
    expect(coloured(jsonLanguage, '{ "a": [1.5e3, true, "b"], x // why').flat()).toEqual([
      '"a":property',
      '1.5e3:number',
      'true:constant',
      '"b":string',
      'x:invalid',
      '// why:comment'
    ]);
    expect(coloured(jsonLanguage, '"open\n1')).toEqual([['"open:invalid'], ['1:number']]);
    expect(coloured(jsonLanguage, '/* a\nb */ null')).toEqual([['/* a:comment'], ['b */:comment', 'null:constant']]);
  });
});

describe('CodeHighlighter', () => {
  /** Counts the lines it is given, and says which of them it opened a comment on. */
  function counting(): { language: CodeLanguage<string>; seen: string[] } {
    const seen: string[] = [];
    return {
      seen,
      language: {
        name: 'counting',
        start: '',
        tokenize: (line, state) => {
          seen.push(line);
          return line === 'open' ? 'in' : line === 'close' ? '' : state;
        }
      }
    };
  }

  it('colours again only what an edit changed', () => {
    const document = new CodeDocument(Array.from({ length: 1000 }, (_, i) => `line ${i}`).join('\n'));
    const { language, seen } = counting();
    const highlighter = new CodeHighlighter(document, language);
    highlighter.advance(1000);
    expect(seen).toHaveLength(1000);
    expect(highlighter.done).toBe(true);
    seen.length = 0;
    document.replace(document.offsetOfLine(500), document.offsetOfLine(500), 'x');
    expect(highlighter.done).toBe(false);
    highlighter.advance(1000);
    // The state after it is what it was, so every line below keeps its colours.
    expect(seen).toEqual(['xline 500']);
    seen.length = 0;
    document.replace(document.offsetOfLine(900), document.offsetOfLine(901), 'open\n');
    highlighter.advance(1000);
    expect(seen).toHaveLength(100);
  });

  it('stops where it is told, and goes on from there', () => {
    const document = new CodeDocument('a\n'.repeat(999));
    const { language, seen } = counting();
    const highlighter = new CodeHighlighter(document, language);
    expect(highlighter.advance(1000, undefined, 10)).toBe(false);
    expect(seen).toHaveLength(10);
    expect(highlighter.advance(1000, () => true)).toBe(false);
    expect(seen.length).toBeLessThan(40);
    expect(highlighter.advance(1000)).toBe(true);
    expect(seen).toHaveLength(1000);
  });

  it('draws a line too long to colour as plain text', () => {
    const document = new CodeDocument(`1${' '.repeat(6000)}\n1`);
    const highlighter = new CodeHighlighter(document, typescriptLanguage);
    highlighter.advance(2);
    expect(highlighter.runsOf(document.line(0))).toHaveLength(0);
    expect(highlighter.runsOf(document.line(1))).toHaveLength(3);
  });

  it('holds a language to the line, left to right', () => {
    const document = new CodeDocument('abcdef');
    const highlighter = new CodeHighlighter(document, {
      name: 'careless',
      start: null,
      tokenize: (_, state, token) => {
        token(2, 4, 'string');
        token(0, 3, 'keyword');
        token(3, 99, 'number');
        return state;
      }
    });
    expect([...highlighter.runsOf(document.line(0))]).toEqual([
      2,
      4,
      CODE_TOKEN_KINDS.indexOf('string'),
      4,
      6,
      CODE_TOKEN_KINDS.indexOf('number')
    ]);
  });

  it('asks a language that throws once, and says so once', () => {
    const failed = vi.fn();
    const document = new CodeDocument('a\nb\nc');
    const tokenize = vi.fn(() => {
      throw new Error('no');
    });
    const highlighter = new CodeHighlighter(document, { name: 'broken', start: null, tokenize }, failed);
    highlighter.advance(3);
    highlighter.runsOf(document.line(1));
    expect(tokenize).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(highlighter.done).toBe(true);
  });
});
