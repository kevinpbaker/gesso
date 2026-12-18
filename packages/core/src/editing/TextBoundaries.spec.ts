import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The two `Intl.Segmenter`s are made at their first use, not as the
 * module loads: the first one starts the engine's language data, which
 * was most of the time a render worker took to evaluate its code. These
 * specs load the module afresh under a segmenter they watch.
 */

const intl = Intl as unknown as { Segmenter?: unknown };
const original = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
const Real = Intl.Segmenter;
type RealArgs = ConstructorParameters<typeof Intl.Segmenter>;

afterEach(() => {
  if (original === undefined) {
    delete intl.Segmenter;
  } else {
    Object.defineProperty(Intl, 'Segmenter', original);
  }
  vi.resetModules();
});

/** Replaces `Intl.Segmenter` with one that records each construction, then loads the module afresh. */
async function loadWatched(make: (args: unknown[]) => object = args => new Real(...(args as RealArgs))) {
  const made: unknown[][] = [];
  Object.defineProperty(Intl, 'Segmenter', {
    configurable: true,
    writable: true,
    value: function Segmenter(...args: unknown[]) {
      made.push(args);
      return make(args);
    }
  });
  vi.resetModules();
  const module = await import('./TextBoundaries');
  return { module, made };
}

describe('the segmenters', () => {
  it('are not made as the module loads', async () => {
    const { made } = await loadWatched();
    expect(made).toEqual([]);
  });

  it('are made once each, at the first use of each, for the default locale', async () => {
    const { module, made } = await loadWatched();
    module.lineEndAt('ab\ncd', 0);
    module.lineStartAt('ab\ncd', 4);
    expect(made).toEqual([]);
    module.graphemeBoundaries('ab');
    module.nextGraphemeEnd('ab', 0);
    module.previousGraphemeStart('ab', 2);
    expect(made).toEqual([[undefined, { granularity: 'grapheme' }]]);
    module.nextWordEnd('ab cd', 0);
    module.previousWordStart('ab cd', 5);
    module.wordRangeAt('ab cd', 1);
    module.wordBoundaries('ab cd');
    expect(made).toEqual([
      [undefined, { granularity: 'grapheme' }],
      [undefined, { granularity: 'word' }]
    ]);
  });

  it('are tried once where the engine cannot make one, and the fallback answers', async () => {
    const { module, made } = await loadWatched(() => {
      throw new RangeError('no segmenter');
    });
    for (let i = 0; i < 3; i++) {
      expect(module.graphemeBoundaries('a😀b')).toEqual([0, 1, 3, 4]);
      expect(module.wordBoundaries('ab cd')).toEqual([]);
      expect(module.nextWordEnd('ab cd', 2)).toBe(5);
    }
    expect(made).toEqual([
      [undefined, { granularity: 'grapheme' }],
      [undefined, { granularity: 'word' }]
    ]);
  });

  it('fall back where Intl has no Segmenter', async () => {
    delete intl.Segmenter;
    vi.resetModules();
    const module = await import('./TextBoundaries');
    expect(module.graphemeBoundaries('a😀é')).toEqual([0, 1, 3, 4, 5]);
    expect(module.wordBoundaries('ab cd')).toEqual([]);
    expect(module.wordRangeAt('foo_bar baz', 2)).toEqual({ start: 0, end: 7 });
    expect(module.previousWordStart('ab cd', 5)).toBe(3);
  });
});

describe('TextBoundaries over random texts in many scripts', () => {
  /**
   * Each answer against one worked out from segmenters made up front,
   * as the module made them before: catches a function asking the wrong
   * segmenter, which plain Latin text does not show.
   */
  it('answers as segmenters made up front do', async () => {
    const {
      graphemeBoundaries,
      wordBoundaries,
      nextGraphemeEnd,
      previousGraphemeStart,
      wordRangeAt,
      nextWordEnd,
      previousWordStart
    } = await import('./TextBoundaries');
    const graphemes = new Real(undefined, { granularity: 'grapheme' });
    const words = new Real(undefined, { granularity: 'word' });
    const wrong: string[] = [];
    for (let seed = 0; seed < TEXTS; seed++) {
      const text = randomText(seed);
      const g = [...graphemes.segment(text)];
      const w = [...words.segment(text)];
      const ends = (segments: Intl.SegmentData[]) => [0, ...segments.map(s => s.index + s.segment.length)];
      const check = (what: string, actual: unknown, expected: unknown): void => {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          wrong.push(`${what} of ${JSON.stringify(text)}: ${JSON.stringify(actual)}, not ${JSON.stringify(expected)}`);
        }
      };
      check('graphemeBoundaries', graphemeBoundaries(text), ends(g));
      check('wordBoundaries', wordBoundaries(text), ends(w));
      for (let i = 0; i < text.length; i++) {
        const grapheme = graphemes.segment(text).containing(i)!;
        check(`nextGraphemeEnd at ${i}`, nextGraphemeEnd(text, i), grapheme.index + grapheme.segment.length);
        check(
          `previousGraphemeStart at ${i + 1}`,
          previousGraphemeStart(text, i + 1),
          graphemes.segment(text).containing(i)!.index
        );
        const word = words.segment(text).containing(i)!;
        check(
          `wordRangeAt ${i}`,
          wordRangeAt(text, i),
          text[i] === '\n' ? { start: i, end: i } : { start: word.index, end: word.index + word.segment.length }
        );
      }
      for (let i = 0; i <= text.length; i++) {
        check(`nextWordEnd from ${i}`, nextWordEnd(text, i), expectedNextWordEnd(text, i, w));
        check(`previousWordStart from ${i}`, previousWordStart(text, i), expectedPreviousWordStart(text, i, w));
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

/** Enough to meet every piece below in many neighbours; about half a second. */
const TEXTS = 600;

/**
 * Latin with combining marks, CJK, Hangul, Thai, Lao, Khmer and Myanmar
 * (which the word segmenter splits by dictionary), Arabic, Hebrew,
 * Devanagari, emoji with skin tones, ZWJ sequences, flags and keycaps,
 * newlines (with `\r\n` one grapheme), spaces, punctuation and lone
 * surrogates.
 */
const PIECES = [
  'hello',
  'world',
  'naïve',
  'été',
  'ạ̈',
  'foo_bar',
  '42',
  '3.14',
  "don't",
  'U.S.A.',
  '日本語の文章です',
  '中文分词测试',
  '한국어 문장',
  'カタカナ',
  'สวัสดีครับ',
  'ภาษาไทยไม่มีช่องว่าง',
  'ພາສາລາວ',
  'ភាសាខ្មែរ',
  'မြန်မာ',
  'مرحبا بالعالم',
  'שלום עולם',
  'नमस्ते दुनिया',
  'Привет',
  '👋🏽',
  '👨‍👩‍👧',
  '🇫🇷🇯🇵',
  '🏳️‍🌈',
  '1️⃣',
  '👍🏿x',
  ' ',
  '  ',
  '\t',
  '\n',
  '\r\n',
  ',',
  '.',
  '!?',
  '—',
  '(',
  '"',
  '/',
  ' ',
  '​',
  '\ud800',
  '\udc00'
];

function randomText(seed: number): string {
  let state = seed;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let text = '';
  const count = Math.floor(random() * 12);
  for (let i = 0; i < count; i++) {
    text += PIECES[Math.floor(random() * PIECES.length)];
  }
  return text;
}

/**
 * The end of the first word-like segment that ends after `index`,
 * unless a newline comes first: then just past it when the move starts
 * on it, else on it. A newline that ends `\r\n` is inside its grapheme,
 * which a move steps over whole.
 */
function expectedNextWordEnd(text: string, index: number, words: Intl.SegmentData[]): number {
  if (index >= text.length) {
    return text.length;
  }
  if (text[index] === '\n') {
    return index + 1;
  }
  const word = words.find(s => s.isWordLike === true && s.index + s.segment.length > index);
  const before = word === undefined ? text.length : Math.max(index, word.index);
  for (let at = index; at < before; at++) {
    if (text[at] === '\n' && !(at > index && text[at - 1] === '\r')) {
      return at;
    }
  }
  return word === undefined ? text.length : word.index + word.segment.length;
}

/** The start of the last word-like segment that starts before `index`, unless a newline comes after it. */
function expectedPreviousWordStart(text: string, index: number, words: Intl.SegmentData[]): number {
  if (index <= 0) {
    return 0;
  }
  if (text[index - 1] === '\n') {
    return index - 1;
  }
  const word = words.findLast(s => s.isWordLike === true && s.index < index);
  const after = word === undefined ? 0 : Math.min(index, word.index + word.segment.length);
  for (let at = index - 1; at >= after; at--) {
    if (text[at] === '\n') {
      return at + 1;
    }
  }
  return word === undefined ? 0 : word.index;
}
