import { describe, expect, it } from 'vitest';

import type { Hyphenator } from '../layout/Hyphenation';
import de from './de';
import enGb from './en-gb';
import enUs from './en-us';
import es from './es';
import fr from './fr';
import { hyphenator } from './hyphenator';
import it_ from './it';
import nl from './nl';
import pt from './pt';

function broken(hyphenate: Hyphenator, word: string): string {
  const points = [0, ...hyphenate(word), word.length];
  return points
    .slice(1)
    .map((end, i) => word.slice(points[i], end))
    .join('-');
}

describe('hyphenator', () => {
  it("breaks where the highest digit is odd, as Liang's own example does", () => {
    const hyphenate = hyphenator({
      patterns: 'hy3ph he2n hena4 hen5at 1na n2at 1tio 2io o2n',
      right: 3
    });
    expect(broken(hyphenate, 'hyphenation')).toBe('hy-phen-ation');
  });

  it('keeps the letters asked for on either side, and takes an exception as it is', () => {
    const patterns = 'a1b1c1d1e1f';
    expect(broken(hyphenator({ patterns }), 'abcdef')).toBe('ab-c-d-ef');
    expect(broken(hyphenator({ patterns, left: 1, right: 3 }), 'abcdef')).toBe('a-b-c-def');
    expect(broken(hyphenator({ patterns, exceptions: 'abc-def' }), 'abcdef')).toBe('abc-def');
    expect(broken(hyphenator({ patterns, exceptions: 'abcdef' }), 'abcdef')).toBe('abcdef');
  });

  it('answers a word again as it did, and with the whole word where a letter changes length in lower case', () => {
    const hyphenate = hyphenator({ patterns: 'a1b' });
    expect(hyphenate('aabb')).toEqual([2]);
    expect(hyphenate('AABB')).toEqual([2]);
    expect(hyphenate('aabbİ')).toEqual([]);
  });

  it('keeps answering past the words it remembers', () => {
    const hyphenate = hyphenator({ patterns: 'a1b', exceptions: 'zz-zz' });
    for (let i = 0; i < 9000; i++) {
      hyphenate(`aabb${i.toString(36)}`);
    }
    expect(hyphenate('aabb')).toEqual([2]);
    expect(hyphenate('zzzz')).toEqual([2]);
  });
});

describe('the languages', () => {
  it.each([
    ['American English', enUs, 'extraordinary', 'ex-tra-or-di-nary'],
    ['American English', enUs, 'associate', 'as-so-ciate'],
    ['British English', enGb, 'extraordinary', 'ex-traordin-ary'],
    ['German', de, 'Donaudampfschifffahrt', 'Do-nau-dampf-schiff-fahrt'],
    ['Spanish', es, 'extraordinario', 'ex-tra-or-di-na-rio'],
    ['French', fr, 'extraordinaire', 'ex-tra-or-di-naire'],
    ['Italian', it_, 'straordinario', 'straor-di-na-rio'],
    ['Dutch', nl, 'buitengewoon', 'bui-ten-ge-woon'],
    ['Portuguese', pt, 'extraordinário', 'ex-tra-or-di-ná-rio']
  ])('%s breaks a word of its own', (_name, hyphenate, word, expected) => {
    expect(broken(hyphenate, word)).toBe(expected);
  });

  it('English leaves a name whole', () => {
    expect(enUs('Washington')).toEqual([]);
    expect(enUs('washington').length).toBeGreaterThan(0);
  });
});
