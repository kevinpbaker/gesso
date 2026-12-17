import { describe, expect, it } from 'vitest';

import { clusterBoundaries, segmentParagraph } from './LineBreaks';
import { forgetHardLines, layoutParagraph, proportionalFontMetrics } from './ParagraphLayout';
import type { FontMetrics, ParagraphLayout, TextMeasureRequest, TextRunMeasurer, TextWrap } from './TextMeasurer';

/**
 * What a hard line keeps between layouts: its words' widths, and how it
 * was broken with the widths that break it so.
 *
 * Both are only ever a shortcut, so the whole of the contract is that a
 * paragraph laid out after any others is the paragraph a measurer that
 * has seen nothing gives, and that its lines are where a breaker that
 * keeps nothing puts them. `brokenPlainly` is that breaker, the
 * algorithm as it was when every word was measured at every width.
 */

/** Every glyph 0.6 em, so that sums are exact more often than not and widths land on a line's own. */
class Plain implements TextRunMeasurer {
  asked: string[] = [];
  scale = 1;

  measureRunWidth(text: string, request: TextMeasureRequest): number {
    this.asked.push(text);
    return this.widthOf(text, request) * this.scale;
  }

  fontMetrics(request: TextMeasureRequest): FontMetrics {
    return proportionalFontMetrics(request.fontSize);
  }

  protected widthOf(text: string, request: TextMeasureRequest): number {
    return [...text].length * request.fontSize * 0.6;
  }
}

/**
 * A font whose glyphs differ and which kerns every pair, a letter and a
 * space among them, so a line is never the sum of its words and no two
 * stretches add up alike. Every field that changes a width does here.
 */
class Kerned extends Plain {
  protected override widthOf(text: string, request: TextMeasureRequest): number {
    const em = request.fontSize * (request.fontWeight === 'bold' ? 1.1 : 1) * (request.fontFamily === 'wide' ? 1.3 : 1);
    let width = 0;
    let previous = 0;
    for (const character of text) {
      const code = character.codePointAt(0)!;
      const kern = previous === 0 ? 0 : ((previous * 31 + code * 17) % 13) - 6;
      width += em * (0.3 + (code % 11) * 0.053 + kern * 0.0071) + (request.letterSpacing ?? 0);
      width += code === 0x20 ? (request.wordSpacing ?? 0) : 0;
      previous = code;
    }
    return width * (request.lang === 'ja' ? 1.01 : 1) * (request.fontStyle === 'italic' ? 0.97 : 1);
  }
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = [
  ...['a', 'word', 'paragraph', 'AVATAR', 'To.', 'well-known', '2024-07', 'path/to/file', 'dis­cre­tion'],
  ...['no break', 'unbreakablylongwordthatfitsnowhere', '(quoted)', '“so”', '—', 'été', 'ﬁne'],
  ...['日本語の文章', '한국어', 'まで。', '　', 'สวัสดีครับ', '😀', '👩‍👩‍👧', '🇳🇱', 'שלום עולם', 'مرحبا', 'zero​width']
];
const JOINS = [' ', ' ', ' ', ' ', ' ', '  ', '\t', '', '\n', '\n\n', ' \n ', '　'];
const WRAPS: (TextWrap | undefined)[] = [undefined, 'word', 'word', 'char', 'none', 'break-word', 'anywhere'];

const VARIED = [
  ...(['fontSize', 'fontFamily', 'fontWeight', 'fontStyle', 'letterSpacing', 'wordSpacing'] as const),
  ...(['lang', 'wrap', 'wrap', 'spans'] as const)
];

type Random = () => number;
const pick = <T>(random: Random, from: readonly T[]): T => from[Math.floor(random() * from.length)];

function randomText(random: Random): string {
  let text = random() < 0.15 ? pick(random, [' ', '   ', '\t', '\n', '　']) : '';
  const pieces = Math.floor(random() * (random() < 0.3 ? 4 : 24));
  for (let i = 0; i < pieces; i++) {
    text += pick(random, PIECES) + pick(random, JOINS);
  }
  return text;
}

function randomSpans(random: Random, length: number): TextMeasureRequest['spans'] {
  const spans = [];
  let at = Math.floor(random() * 6);
  while (at < length && spans.length < 5) {
    const end = Math.min(length, at + 1 + Math.floor(random() * 20));
    spans.push({
      start: at,
      end,
      fontWeight: pick(random, [undefined, 'bold']),
      fontSize: pick(random, [undefined, undefined, 14]),
      letterSpacing: pick(random, [undefined, 1.5]),
      hidden: random() < 0.15 ? true : undefined
    });
    at = end + Math.floor(random() * 10);
  }
  return spans;
}

/** A request for a text in some font and wrap, without its width. */
function randomRequest(random: Random, text: string): TextMeasureRequest {
  return {
    text,
    fontSize: pick(random, [10, 10, 13]),
    fontFamily: pick(random, [undefined, 'wide']),
    fontWeight: pick(random, [undefined, 'bold']),
    fontStyle: pick(random, [undefined, undefined, 'italic']),
    letterSpacing: pick(random, [undefined, undefined, 0.7, -0.4]),
    wordSpacing: pick(random, [undefined, undefined, 3]),
    lang: pick(random, [undefined, undefined, 'ja']),
    wrap: pick(random, WRAPS),
    maxLines: pick(random, [undefined, undefined, 1, 2, 3]),
    overflow: pick(random, [undefined, 'ellipsis']),
    spans: random() < 0.2 ? randomSpans(random, text.length) : undefined
  } as TextMeasureRequest;
}

const EPSILON = 1 / 64;

/**
 * A width to ask at: any, near the last, or where a line of the last
 * layout stops fitting, to the last bit either side, which is where a
 * breaking stops holding.
 */
function nextWidth(random: Random, last: number, laid: ParagraphLayout | undefined): number {
  const way = random();
  if (way < 0.3 || laid === undefined) {
    return Math.floor(random() * 400);
  }
  if (way < 0.6) {
    return Math.max(0, last + (random() - 0.5) * 12);
  }
  const line = pick(random, laid.lines);
  const edge = pick(random, [line.width, laid.maxContentWidth, laid.minContentWidth]) - pick(random, [0, EPSILON]);
  return Math.max(0, edge + pick(random, [0, 0, 1, -1]) * edge * Number.EPSILON);
}

/** The lines of one hard line in one font, every word measured at this width: what breaking was before it kept any. */
function brokenPlainly(text: string, available: number, request: TextMeasureRequest, runs: TextRunMeasurer): string[] {
  const wrap = request.wrap ?? 'word';
  const width = (from: number, to: number): number =>
    from === to ? 0 : runs.measureRunWidth(text.slice(from, to), request);
  const blanks = (from: number, to: number): number => {
    let sum = 0;
    for (let i = from; i < to; i++) {
      sum += runs.measureRunWidth(text[i] === '　' ? '　' : ' ', request);
    }
    return sum;
  };
  const segments = segmentParagraph(text, wrap);
  if (wrap === 'none' || available === Infinity) {
    return [text];
  }
  if (segments.length === 0) {
    return [''];
  }
  if (width(0, text.length) <= available + EPSILON) {
    return [text.slice(0, segments[segments.length - 1].end)];
  }
  const lines: string[] = [];
  let start = 0;
  let end = 0;
  let sum = 0;
  segments.forEach((segment, i) => {
    const own = width(segment.start, segment.end);
    const grown = sum + blanks(end, segment.start) + own;
    if (i > 0 && grown <= available + EPSILON) {
      end = segment.end;
      sum = grown;
      return;
    }
    if (i > 0) {
      lines.push(text.slice(start, end));
      start = segment.start;
    }
    const lead = i > 0 ? 0 : grown - own;
    sum = i > 0 ? own : grown;
    end = segment.end;
    if ((wrap !== 'break-word' && wrap !== 'anywhere') || sum <= available + EPSILON) {
      return;
    }
    const clusters = clusterBoundaries(text.slice(segment.start, segment.end)).map(at => segment.start + at);
    let from = 0;
    for (let room = available - lead; ; room = available) {
      let to = from + 1;
      while (to < clusters.length - 1 && width(clusters[from], clusters[to + 1]) <= room + EPSILON) {
        to++;
      }
      if (to === clusters.length - 1) {
        sum = (from === 0 ? lead : 0) + width(clusters[from], clusters[to]);
        return;
      }
      lines.push(text.slice(start, clusters[to]));
      start = clusters[to];
      from = to;
    }
  });
  lines.push(text.slice(start, end));
  return lines;
}

describe.each([
  ['a font of one width', Plain],
  ['a font that kerns every pair', Kerned]
])('paragraphs laid out in any order, in %s', (_name, Measurer) => {
  it('are each what a measurer that has seen nothing gives, broken where a breaker that keeps nothing breaks', () => {
    const random = seeded(0x9a7a);
    let compared = 0;
    for (let round = 0; round < 60; round++) {
      const runs = new Measurer();
      // Two texts, each in a style and in others that differ from it by
      // one field, so that what is kept for one is there to be mistaken
      // for another's.
      const requests: TextMeasureRequest[] = [];
      for (let i = 0; i < 2; i++) {
        const base = randomRequest(random, randomText(random));
        requests.push(base);
        for (let n = 0; n < 4; n++) {
          const field = pick(random, VARIED);
          requests.push({ ...base, [field]: randomRequest(random, base.text)[field] });
        }
      }
      const last = requests.map(() => ({ width: 100, laid: undefined as ParagraphLayout | undefined }));
      for (let step = 0; step < 120; step++) {
        const which = Math.floor(random() * requests.length);
        const maxWidth = nextWidth(random, last[which].width, last[which].laid);
        // The same text clamped and not, exact and not, shares what is kept.
        const request: TextMeasureRequest = {
          ...requests[which],
          maxWidth: random() < 0.05 ? undefined : maxWidth,
          exactWidth: random() < 0.5 ? true : undefined,
          ...(random() < 0.3 ? { maxLines: 2, overflow: pick(random, ['ellipsis', undefined]) } : {})
        };
        const laid = layoutParagraph(request, runs);
        const fresh = layoutParagraph(request, new Measurer());
        expect(laid, JSON.stringify(request)).toEqual(fresh);
        last[which] = { width: maxWidth, laid };
        if (request.spans !== undefined || request.maxLines !== undefined) {
          continue;
        }
        if (request.overflow !== undefined && request.overflow !== 'clip') {
          continue;
        }
        const asked = request.maxWidth ?? Infinity;
        const available = request.exactWidth === true ? asked : Math.max(asked, laid.minContentWidth);
        const plainly = request.text.split('\n').flatMap(line => brokenPlainly(line, available, request, runs));
        expect(
          laid.lines.map(line => line.text),
          JSON.stringify(request)
        ).toEqual(plainly);
        for (const line of laid.lines) {
          expect(request.text.slice(line.start, line.end)).toBe(line.text);
          expect(line.width).toBe(line.text === '' ? 0 : runs.measureRunWidth(line.text, request));
        }
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(400);
  });
});

describe('what a paragraph asks the measurer for', () => {
  const text = 'The quick brown fox jumps over the lazy dog and runs on to the next hill before noon';
  const request = (maxWidth: number, more: Partial<TextMeasureRequest> = {}): TextMeasureRequest => ({
    text,
    fontSize: 10,
    maxWidth,
    ...more
  });
  const asked = (runs: Plain, at: TextMeasureRequest): { laid: ParagraphLayout; asked: string[] } => {
    runs.asked = [];
    return { laid: layoutParagraph(at, runs), asked: runs.asked };
  };

  it('is its lines alone at a width that breaks it another way: no word is measured again', () => {
    const runs = new Plain();
    layoutParagraph(request(200), runs);
    // Text at one width holds no widths for a resize that may never come.
    expect(asked(runs, request(160)).asked).toContain('quick');
    const { laid, asked: widths } = asked(runs, request(130));
    expect(laid.lines.length).toBeGreaterThan(3);
    expect(widths).toEqual(laid.lines.map(line => line.text));
  });

  it('is nothing at a width that breaks it alike, and the lines are the ones it had', () => {
    const runs = new Plain();
    const first = layoutParagraph(request(200), runs);
    const { laid, asked: widths } = asked(runs, request(201));
    expect(widths).toEqual([]);
    expect(laid.width).toBe(201);
    laid.lines.forEach((line, i) => expect(line).toBe(first.lines[i]));
    // Nor is there anything to ask at any width it fits.
    layoutParagraph(request(2000), runs);
    expect(asked(runs, request(3000)).asked).toEqual([]);
    // Nor where nothing wraps.
    layoutParagraph(request(Infinity), runs);
    expect(asked(runs, request(Infinity)).asked).toEqual([]);
  });

  it('is nothing up to the very widths where a line stops or starts to fit', () => {
    const runs = new Plain();
    // Eleven glyphs of 6 px, then nineteen were the next word let on.
    const at = (maxWidth: number): TextMeasureRequest => ({ text: 'one two abc defghij', fontSize: 10, maxWidth });
    expect(layoutParagraph(at(80), runs).lines.map(line => line.text)).toEqual(['one two abc', 'defghij']);
    expect(asked(runs, at(66)).asked).toEqual([]);
    expect(asked(runs, at(66 - EPSILON)).asked).toEqual([]);
    expect(asked(runs, at(114 - 2 * EPSILON)).asked).toEqual([]);
    expect(asked(runs, at(66 - 2 * EPSILON)).laid.lines[0].text).toBe('one two');
    expect(asked(runs, at(114 - EPSILON)).laid.lines).toHaveLength(1);
  });

  it('is nothing while the edge goes back and forth over the last few ways it broke', () => {
    const runs = new Plain();
    const widths = [100, 130, 200, 300];
    widths.forEach(width => layoutParagraph(request(width), runs));
    for (const width of [...widths, ...widths].reverse()) {
      expect(asked(runs, request(width)).asked, `${width}`).toEqual([]);
    }
    // No more than that is kept: the oldest goes, and only the oldest.
    layoutParagraph(request(400), runs);
    expect(asked(runs, request(130)).asked).toEqual([]);
    expect(asked(runs, request(100)).asked).not.toEqual([]);
  });

  it('is nothing at the same width again for a word broken inside, which holds at that width alone', () => {
    const runs = new Plain();
    const narrow = request(50, { text: 'an unbreakablylongword here', wrap: 'break-word', exactWidth: true });
    expect(layoutParagraph(narrow, runs).lines.length).toBeGreaterThan(3);
    expect(asked(runs, narrow).asked).toEqual([]);
  });

  it('is each word once, the whole and its line, for a text that fits', () => {
    const runs = new Plain();
    expect(asked(runs, { text: 'Save all', fontSize: 10, maxWidth: 200 }).asked).toEqual([
      'Save all',
      'Save',
      'all',
      'Save all'
    ]);
  });

  it('is everything again once what it measured is forgotten, as when a web font arrives', () => {
    const runs = new Plain();
    for (const width of [100, 130, 200]) {
      layoutParagraph(request(width), runs);
    }
    runs.scale = 1.25;
    forgetHardLines(runs);
    for (const width of [100, 130, 131, 200]) {
      const arrived = new Plain();
      arrived.scale = 1.25;
      expect(layoutParagraph(request(width), runs)).toEqual(layoutParagraph(request(width), arrived));
    }
  });
});
