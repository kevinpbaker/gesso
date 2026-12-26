import { describe, expect, it } from 'vitest';

import { matching, wordBefore, wordCompletions, wordsOf, type CodeCompletionRequest } from './completion';
import { typescriptLanguage } from './language';

const labels = (all: readonly { readonly label: string }[]): string[] => all.map(({ label }) => label);
const of = (...all: string[]) => all.map(label => ({ label }));

describe('completing a word', () => {
  it('puts the best match first: from the start, in the same case, then letters in order', () => {
    const names = ['reform', 'FormField', 'isForm', 'format', 'x', 'formatMoney', 'fee_or_more'];
    expect(labels(matching(of(...names), 'form'))).toEqual([
      'format',
      'formatMoney',
      'FormField',
      'isForm',
      'fee_or_more',
      'reform'
    ]);
    expect(labels(matching(of('total', 'formatMoney', 'offMain'), 'fM'))).toEqual(['formatMoney', 'offMain']);
  });

  it('keeps the order it was given while nothing is typed, and holds a hundred', () => {
    expect(labels(matching(of('b', 'a'), ''))).toEqual(['b', 'a']);
    expect(matching(of(...Array.from({ length: 500 }, (_, i) => `name${i}`)), 'name')).toHaveLength(100);
  });

  it('has nothing to say when all that is left is the word itself, unless that writes something else', () => {
    expect(matching(of('total'), 'total')).toEqual([]);
    expect(matching([{ label: 'log', insert: 'console.log()' }], 'log')).toHaveLength(1);
  });

  it('knows the word before a caret, and that a number is not one', () => {
    expect(['a.fo', 'x = $el', 'né', 'a ', '12', 'a1', '日本'].map(wordBefore)).toEqual([
      'fo',
      '$el',
      'né',
      '',
      '',
      'a1',
      '日本'
    ]);
  });

  it('gathers words, those of one letter left out', () => {
    const found = new Set<string>();
    wordsOf("const a = max2(b_c, 'été');", found);
    expect([...found]).toEqual(['const', 'max2', 'b_c', 'été']);
  });

  it('offers the file’s words and then the language’s', () => {
    const ask = (request: Partial<CodeCompletionRequest>) =>
      wordCompletions({
        word: 'a',
        asked: false,
        language: typescriptLanguage,
        words: () => ['total', 'const'],
        ...request
      } as CodeCompletionRequest) as { label: string; kind?: string }[] | null;
    const all = ask({})!;
    expect(all[0]).toEqual({ label: 'total' });
    expect(all.filter(({ label }) => label === 'const')).toEqual([{ label: 'const', kind: 'keyword' }]);
    // After a dot, the words of the file are guesses nobody asked for.
    expect(ask({ word: '' })).toBeNull();
    expect(ask({ word: '', asked: true })).not.toBeNull();
    expect(ask({ language: null })).toEqual([{ label: 'total' }, { label: 'const' }]);
  });
});
